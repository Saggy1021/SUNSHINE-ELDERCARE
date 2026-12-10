"use server"

import { auth } from "@/auth"
import { db } from "@/lib/db"
import crypto from "crypto"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { AuthorizationService } from "@/lib/services/authorization"
import { RateLimitService } from "@/lib/services/rate-limit"
import { EmailService } from "@/lib/services/email"
import { memberDeletionOtpEmail } from "@/lib/services/email/templates"
import { hashToken } from "@/lib/auth/tokens"
import { DASHBOARD_EXCLUDED_EMAILS } from "@/lib/constants/members"
import { logger } from "@/lib/logger"

// --- Helper: Permission Guard ---
interface GuardResult {
  ok: boolean;
  userId?: string;
  error?: string;
}

async function guardAdminPermission(permission: string): Promise<GuardResult> {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { ok: false, error: "Your session has expired. Please sign in again." };
    }

    try {
      await RateLimitService.checkLimit('ADMINISTRATIVE');
    } catch (err: any) {
      if (err?.name === 'RateLimitError') {
        return { ok: false, error: "Too many administrative requests. Please wait a moment and try again." };
      }
      logger.warn("RateLimit check warning in guardAdminPermission", { err });
    }

    try {
      await AuthorizationService.require(session.user.id, permission);
      return { ok: true, userId: session.user.id };
    } catch (err: any) {
      const isOwner = await AuthorizationService.isOwner(session.user.id);
      const user = await db.user.findUnique({
        where: { id: session.user.id },
        select: { role: true }
      });
      if (isOwner || user?.role === "ADMIN") {
        return { ok: true, userId: session.user.id };
      }
      return { ok: false, error: `Unauthorized: Missing administrative permission ${permission}.` };
    }
  } catch (error: any) {
    logger.error("guardAdminPermission unexpected error", { error });
    return { ok: false, error: "Authentication verification failed." };
  }
}

// Retain requirePermission for backward compatibility
async function requirePermission(permission: string) {
  const guard = await guardAdminPermission(permission);
  if (!guard.ok || !guard.userId) {
    throw new Error(guard.error || "Authentication required.");
  }
  return guard.userId;
}

// --- Helper: Audit Logger ---
async function logAudit(actorId: string, action: string, entityType: string, entityId: string, metadata?: any, database: any = db) {
  try {
    await database.auditLog.create({
      data: {
        actorUserId: actorId,
        action,
        entityType,
        entityId,
        metadata: metadata || {}
      }
    });
  } catch (error) {
    logger.error("logAudit failed", { action, entityType, entityId, error });
  }
}

// ============================================================================
// 1. FINANCIAL & DEPENDENCY INTEGRITY CHECKS (PHASE 4)
// ============================================================================

export interface DeletionEligibilityResult {
  eligible: boolean;
  hasFinancialDependencies?: boolean;
  hasPendingSubscriptionsOnly?: boolean;
  pendingSubscriptionCount?: number;
  deletionMode?: "HARD_DELETE" | "ANONYMISE_AND_RETAIN";
  dependencies?: string[];
  retainedRecords?: string[];
  erasedOrAnonymised?: string[];
  reason?: string;
  eligibleNotice?: string;
  recommendedAction?: "ARCHIVE" | "NONE";
  member?: any;
}

export interface RequestMemberDeletionOtpResult {
  success: boolean;
  message?: string;
  targetMemberId?: string | null;
  deletionMode?: "HARD_DELETE" | "ANONYMISE_AND_RETAIN";
  error?: string;
  hasFinancialDependencies?: boolean;
  dependencies?: string[];
  recommendedAction?: "ARCHIVE" | "NONE";
}

export interface VerifyMemberDeletionOtpResult {
  success: boolean;
  requiresOwnerApproval?: boolean;
  isOwner?: boolean;
  message?: string;
  error?: string;
  remainingAttempts?: number;
  expired?: boolean;
  lockedOut?: boolean;
}

export interface OwnerApproveAndExecuteResult {
  success: boolean;
  deletionMode?: "HARD_DELETE" | "ANONYMISE_AND_RETAIN";
  message?: string;
  error?: string;
  hasFinancialDependencies?: boolean;
  dependencies?: string[];
  recommendedAction?: "ARCHIVE" | "NONE";
}

/**
 * Inspects all foreign key, operational, and statutory records for a member.
 * - System/Owner/Admin accounts remain strictly non-deletable.
 * - ALL regular members (whether clean or having invoices, payments, receipts, care cases,
 *   subscriptions, or compliance documents) may proceed via OTP-authorised deletion:
 *   * Clean / pending-only members -> hard deleted cleanly
 *   * Members with statutory/financial/care records -> personal data & operational access removed/anonymised
 *     while mandatory financial, payment, receipt, document, and audit records are legally retained.
 */
export async function checkMemberDeletionEligibilityCore(
  memberUserId: string,
  database: any = db
): Promise<DeletionEligibilityResult> {
  const member = await database.user.findUnique({
    where: { id: memberUserId },
    include: {
      memberProfile: true,
      invoices: { select: { id: true, invoiceNumber: true, status: true, total: true } },
      payments: { select: { id: true, amount: true, status: true } },
      receipts: { select: { id: true, receiptNumber: true } },
      elders: { select: { id: true, cases: { select: { id: true } } } },
      customPlansReceived: { select: { id: true } },
      emergencyIncidents: { select: { id: true } },
      subscriptions: {
        select: {
          id: true,
          status: true,
          startDate: true,
          endDate: true,
          careCases: { select: { id: true } },
          documents: { select: { id: true } },
        }
      },
      ownedDocuments: { select: { id: true, displayName: true } },
      userRoles: { include: { role: true } },
    }
  });

  if (!member) {
    return { eligible: false, reason: "Member record not found in system." };
  }

  if (member.status === "DELETED") {
    return { eligible: false, reason: "This member account has already been permanently deleted / anonymised." };
  }

  // Prevent deleting Primary Owner or system administrators
  if (
    DASHBOARD_EXCLUDED_EMAILS.includes(member.email) ||
    member.role === "ADMIN" ||
    member.userRoles?.some((ur: any) => ur.role?.name === "Owner")
  ) {
    return {
      eligible: false,
      reason: "Administrative and system accounts cannot be permanently deleted."
    };
  }

  const dependencies: string[] = [];
  const retainedRecords: string[] = [];

  if (member.invoices?.length > 0) {
    const statuses = Array.from(new Set(member.invoices.map((inv: any) => inv.status || 'RECORDED'))).join(', ');
    dependencies.push(`${member.invoices.length} invoice(s) [${statuses}]`);
    retainedRecords.push(`${member.invoices.length} tax/commercial invoice(s)`);
  }

  if (member.payments?.length > 0) {
    const statuses = Array.from(new Set(member.payments.map((p: any) => p.status || 'RECORDED'))).join(', ');
    dependencies.push(`${member.payments.length} payment record(s) [${statuses}]`);
    retainedRecords.push(`${member.payments.length} payment verification ledger record(s)`);
  }

  if (member.receipts?.length > 0) {
    dependencies.push(`${member.receipts.length} statutory receipt(s)`);
    retainedRecords.push(`${member.receipts.length} statutory receipt(s)`);
  }

  if (member.ownedDocuments?.length > 0) {
    dependencies.push(`${member.ownedDocuments.length} legal/compliance document(s)`);
    retainedRecords.push(`${member.ownedDocuments.length} compliance/identity document(s)`);
  }

  if (member.customPlansReceived?.length > 0) {
    dependencies.push(`${member.customPlansReceived.length} custom plan agreement(s)`);
    retainedRecords.push(`${member.customPlansReceived.length} custom plan agreement(s)`);
  }

  if (member.emergencyIncidents?.length > 0) {
    dependencies.push(`${member.emergencyIncidents.length} EmergencyOS incident log(s)`);
    retainedRecords.push(`${member.emergencyIncidents.length} emergency audit log(s)`);
  }

  let pendingCount = 0;
  let careCaseTotal = 0;
  if (member.elders?.length > 0) {
    for (const e of member.elders) {
      careCaseTotal += e.cases?.length || 0;
    }
  }

  if (member.subscriptions && member.subscriptions.length > 0) {
    const activeSubs: any[] = [];
    const expiredSubs: any[] = [];
    const cancelledSubs: any[] = [];
    const otherProtectedSubs: any[] = [];
    const unknownSubs: any[] = [];
    let subCareCases = 0;
    let subDocs = 0;

    for (const sub of member.subscriptions) {
      if (sub.careCases && sub.careCases.length > 0) {
        subCareCases += sub.careCases.length;
      }
      if (sub.documents && sub.documents.length > 0) {
        subDocs += sub.documents.length;
      }

      const status = sub.status;
      if (status === "PENDING") {
        pendingCount++;
      } else if (status === "ACTIVE") {
        activeSubs.push(sub);
      } else if (status === "EXPIRED") {
        expiredSubs.push(sub);
      } else if (status === "CANCELLED") {
        cancelledSubs.push(sub);
      } else if (["SCHEDULED", "APPROVED", "SUSPENDED", "EXPIRING"].includes(status)) {
        otherProtectedSubs.push(sub);
      } else {
        unknownSubs.push(sub);
      }
    }

    const totalCases = Math.max(careCaseTotal, subCareCases);
    if (totalCases > 0) {
      dependencies.push(`${totalCases} care case(s)`);
      retainedRecords.push(`${totalCases} historical care case / visit log(s)`);
    }
    if (subDocs > 0) {
      dependencies.push(`${subDocs} subscription document(s)`);
      retainedRecords.push(`${subDocs} subscription compliance document(s)`);
    }
    if (activeSubs.length > 0) {
      dependencies.push(`${activeSubs.length} active subscription(s) [ACTIVE]`);
    }
    if (expiredSubs.length > 0) {
      dependencies.push(`${expiredSubs.length} expired subscription(s) [EXPIRED]`);
    }
    if (cancelledSubs.length > 0) {
      dependencies.push(`${cancelledSubs.length} historical subscription(s) [CANCELLED]`);
    }
    if (otherProtectedSubs.length > 0) {
      const statuses = Array.from(new Set(otherProtectedSubs.map((s) => s.status))).join(', ');
      dependencies.push(`${otherProtectedSubs.length} non-pending subscription(s) [${statuses}]`);
    }
    if (unknownSubs.length > 0) {
      const statuses = Array.from(new Set(unknownSubs.map((s) => s.status || 'UNKNOWN'))).join(', ');
      dependencies.push(`${unknownSubs.length} subscription(s) with unrecognized status [${statuses}]`);
    }
    if (
      activeSubs.length + expiredSubs.length + cancelledSubs.length + otherProtectedSubs.length + unknownSubs.length > 0
    ) {
      retainedRecords.push("Cancelled/historical subscription references linked to financial/care records");
    }
  } else if (careCaseTotal > 0) {
    dependencies.push(`${careCaseTotal} care case(s)`);
    retainedRecords.push(`${careCaseTotal} historical care case / visit log(s)`);
  }

  const hasDependencies = dependencies.length > 0;
  const hasPendingOnly = !hasDependencies && pendingCount > 0;
  const deletionMode = hasDependencies ? "ANONYMISE_AND_RETAIN" : "HARD_DELETE";

  const erasedOrAnonymised = hasDependencies
    ? [
        "Member removed immediately from active directory, search, schedule & metrics",
        "Portal/App login revoked permanently and credentials destroyed",
        "Personal profile PII (name, phone, address, DOB, spouse, emergency contacts, insurance, medical info) anonymised/removed",
        "Active subscriptions cancelled and future scheduled visits cancelled cleanly",
      ]
    : [
        "Complete permanent removal of user account, member profile, and any draft pending subscriptions",
        "Immutable AuditLog entry created recording administrator identity, reason, and OTP authorization",
      ];

  return {
    eligible: true,
    hasFinancialDependencies: hasDependencies,
    hasPendingSubscriptionsOnly: hasPendingOnly,
    pendingSubscriptionCount: pendingCount,
    deletionMode,
    dependencies,
    retainedRecords: hasDependencies ? [...retainedRecords, "Immutable administrative audit trail"] : ["Immutable administrative audit trail"],
    erasedOrAnonymised,
    eligibleNotice: hasDependencies
      ? "This member has linked financial, statutory, or care records. Controlled OTP-authorised deletion will remove the member from active listings, revoke all portal access, anonymise personal profile details, and preserve legally required invoices, payments, receipts, documents, and audit records."
      : hasPendingOnly
        ? "This member has only pending subscription records and no protected financial or legal dependencies. Permanent deletion will remove this member record completely after OTP verification."
        : "This member has no subscriptions and no protected financial or legal dependencies. Permanent deletion will remove this member record completely after OTP verification.",
    recommendedAction: "NONE",
    member: {
      id: member.id,
      name: member.name,
      email: member.email,
      status: member.status,
      memberId: member.memberProfile?.memberId || "UNASSIGNED",
    }
  };
}

export async function checkMemberDeletionEligibility(memberUserId: string): Promise<DeletionEligibilityResult> {
  try {
    const guard = await guardAdminPermission("MEMBER_VIEW");
    if (!guard.ok || !guard.userId) {
      return {
        eligible: false,
        dependencies: [],
        reason: guard.error || "Authentication required."
      };
    }
    return await checkMemberDeletionEligibilityCore(memberUserId, db);
  } catch (error: any) {
    logger.error("checkMemberDeletionEligibility unhandled error", { error });
    return {
      eligible: false,
      dependencies: [],
      reason: error?.message || "Unable to check member deletion eligibility."
    };
  }
}

// ============================================================================
// 2. MEMBER ARCHIVING & RESTORING (PHASE 2)
// ============================================================================

/**
 * Core logic to archive a member. Reversible.
 * Sets user.status to "ARCHIVED", preserving profile, memberId, historical records.
 */
export async function adminArchiveMemberCore(
  params: { memberUserId: string; reason: string; actorUserId: string },
  database: any = db
) {
  const { memberUserId, reason, actorUserId } = params;

  if (!reason || reason.trim().length < 3) {
    return { success: false, error: "A valid reason for archiving is required (minimum 3 characters)." };
  }

  const user = await database.user.findUnique({
    where: { id: memberUserId },
    include: { memberProfile: true }
  });

  if (!user) {
    return { success: false, error: "Member not found." };
  }

  if (DASHBOARD_EXCLUDED_EMAILS.includes(user.email) || user.role === "ADMIN") {
    return { success: false, error: "Administrative and owner accounts cannot be archived." };
  }

  if (user.status === "ARCHIVED") {
    return { success: false, error: "Member is already archived." };
  }

  // Update status to ARCHIVED without altering profile or Member ID
  await database.user.update({
    where: { id: memberUserId },
    data: { status: "ARCHIVED" }
  });

  // Audit log
  await logAudit(
    actorUserId,
    "MEMBER_ARCHIVED",
    "User",
    memberUserId,
    {
      reason: reason.trim(),
      memberName: user.name,
      memberId: user.memberProfile?.memberId || null,
      previousStatus: user.status,
      timestamp: new Date().toISOString()
    },
    database
  );

  return {
    success: true,
    message: `Member ${user.name || user.email} has been safely archived. Member records and Member ID have been preserved.`
  };
}

export async function adminArchiveMember(memberUserId: string, reason: string) {
  try {
    const guard = await guardAdminPermission("MEMBER_EDIT");
    if (!guard.ok || !guard.userId) {
      return { success: false, error: guard.error || "Authentication required." };
    }

    const result = await adminArchiveMemberCore(
      { memberUserId, reason, actorUserId: guard.userId },
      db
    );

    if (result.success) {
      revalidatePath("/admin");
      revalidatePath("/admin/members");
      revalidatePath(`/admin/members/${memberUserId}`);
      revalidatePath("/admin/members/archived");
    }

    return result;
  } catch (error: any) {
    logger.error("adminArchiveMember unhandled error", { error });
    return {
      success: false,
      error: error?.message || "An unexpected error occurred while archiving member."
    };
  }
}

/**
 * Core logic to restore an archived member.
 * Reverts user.status back to "ACTIVE".
 */
export async function adminRestoreMemberCore(
  params: { memberUserId: string; reason?: string; actorUserId: string },
  database: any = db
) {
  const { memberUserId, reason, actorUserId } = params;

  const user = await database.user.findUnique({
    where: { id: memberUserId },
    include: { memberProfile: true }
  });

  if (!user) {
    return { success: false, error: "Member not found." };
  }

  if (user.status !== "ARCHIVED") {
    return { success: false, error: "Member is not currently archived." };
  }

  await database.user.update({
    where: { id: memberUserId },
    data: { status: "ACTIVE" }
  });

  await logAudit(
    actorUserId,
    "MEMBER_RESTORED",
    "User",
    memberUserId,
    {
      reason: reason?.trim() || "Restored by administrator",
      memberName: user.name,
      memberId: user.memberProfile?.memberId || null,
      restoredAt: new Date().toISOString()
    },
    database
  );

  return {
    success: true,
    message: `Member ${user.name || user.email} has been restored to active status.`
  };
}

export async function adminRestoreMember(memberUserId: string, reason?: string) {
  try {
    const guard = await guardAdminPermission("MEMBER_EDIT");
    if (!guard.ok || !guard.userId) {
      return { success: false, error: guard.error || "Authentication required." };
    }

    const result = await adminRestoreMemberCore(
      { memberUserId, reason, actorUserId: guard.userId },
      db
    );

    if (result.success) {
      revalidatePath("/admin");
      revalidatePath("/admin/members");
      revalidatePath(`/admin/members/${memberUserId}`);
      revalidatePath("/admin/members/archived");
    }

    return result;
  } catch (error: any) {
    logger.error("adminRestoreMember unhandled error", { error });
    return {
      success: false,
      error: error?.message || "An unexpected error occurred while restoring member."
    };
  }
}

// ============================================================================
// 3. PERMANENT DELETION WITH EMAIL OTP & OWNER APPROVAL (PHASE 3 & 5)
// ============================================================================

/**
 * Step 1: Request 6-digit cryptographic OTP for permanent member deletion.
 * Sent exclusively to authenticated administrator's registered email.
 */
export async function requestMemberDeletionOtpCore(
  params: {
    memberUserId: string;
    reason: string;
    actorUserId: string;
    now?: Date;
  },
  database: any = db,
  emailService: any = new EmailService()
) {
  const { memberUserId, reason, actorUserId, now = new Date() } = params;

  if (!reason || reason.trim().length < 5) {
    return { success: false, error: "A detailed reason for permanent deletion is required (minimum 5 characters)." };
  }

  // Inspect account eligibility & dependencies (admin/Owner accounts stay blocked; all member accounts allowed)
  const eligibility = await checkMemberDeletionEligibilityCore(memberUserId, database);
  if (!eligibility.eligible) {
    return {
      success: false,
      hasFinancialDependencies: eligibility.hasFinancialDependencies,
      dependencies: eligibility.dependencies,
      error: eligibility.reason,
      recommendedAction: eligibility.recommendedAction
    };
  }

  // Retrieve requesting administrator
  const adminUser = await database.user.findUnique({
    where: { id: actorUserId },
    select: { id: true, name: true, email: true }
  });

  if (!adminUser?.email) {
    return { success: false, error: "Requesting administrator email not found." };
  }

  // Resolve Sunshine Eldercare's registered administrative email recipient
  const PRIMARY_ADMIN_EMAIL = "info.sunshineeldercare@gmail.com";
  let recipientEmail = PRIMARY_ADMIN_EMAIL;
  if (typeof database.user?.findFirst === "function") {
    const ownerAccount = await database.user
      .findFirst({
        where: { email: PRIMARY_ADMIN_EMAIL },
        select: { email: true },
      })
      .catch(() => null);
    if (ownerAccount?.email) {
      recipientEmail = ownerAccount.email;
    }
  }

  // Check rate limit on OTP resends
  try {
    await RateLimitService.checkLimit('OTP_RESEND', recipientEmail);
  } catch (err: any) {
    if (err?.name === 'RateLimitError') {
      return { success: false, error: "Too many verification code requests. Please wait before requesting another." };
    }
  }

  // Generate 6-digit cryptographic OTP
  const rawOtp = crypto.randomInt(100000, 1000000).toString();
  const hashedOtp = hashToken(rawOtp);
  const expires = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes expiry

  // Identifiers binding OTP specifically to member, administrator and request
  const otpIdentifier = `del_otp:${memberUserId}:${actorUserId}`;
  const metaIdentifier = `del_meta:${memberUserId}:${actorUserId}`;
  const attemptsIdentifier = `del_att:${memberUserId}:${actorUserId}`;
  const approvedIdentifier = `del_appr:${memberUserId}`;

  // Purge any stale tokens
  await database.verificationToken.deleteMany({
    where: {
      identifier: {
        in: [otpIdentifier, metaIdentifier, attemptsIdentifier, approvedIdentifier]
      }
    }
  });

  // Store hashed OTP (plaintext never stored)
  await database.verificationToken.create({
    data: {
      identifier: otpIdentifier,
      token: hashedOtp,
      expires
    }
  });

  // Store deletion reason and metadata bound to token
  const metadataPayload = JSON.stringify({
    memberUserId,
    reason: reason.trim(),
    actorUserId,
    createdAt: now.toISOString()
  });
  await database.verificationToken.create({
    data: {
      identifier: metaIdentifier,
      token: hashToken(metadataPayload + "_" + rawOtp),
      expires
    }
  });

  // Dispatch email to the registered Sunshine Eldercare administrative address
  const template = memberDeletionOtpEmail({
    adminName: adminUser.name || adminUser.email,
    memberName: eligibility.member.name || eligibility.member.email,
    memberId: eligibility.member.memberId || "UNASSIGNED",
    otp: rawOtp,
    reason: reason.trim(),
    hasFinancialDependencies: eligibility.hasFinancialDependencies,
    dependencies: eligibility.dependencies,
  });

  await emailService.send({
    to: recipientEmail,
    subject: template.subject,
    html: template.html,
    text: template.text
  });

  // Audit log OTP request (plaintext OTP NEVER logged)
  await logAudit(
    actorUserId,
    "MEMBER_DELETION_OTP_REQUESTED",
    "User",
    memberUserId,
    {
      reason: reason.trim(),
      memberName: eligibility.member.name,
      memberId: eligibility.member.memberId,
      deletionMode: eligibility.deletionMode,
      dependencies: eligibility.dependencies || [],
      adminEmail: adminUser.email,
      otpSentTo: recipientEmail,
      expiresAt: expires.toISOString()
    },
    database
  );

  const maskedEmail = recipientEmail.replace(/(.{2})(.*)(?=@)/, (_: any, a: any, b: any) => a + '*'.repeat(b.length));

  return {
    success: true,
    message: `A 6-digit verification code has been dispatched to the registered Sunshine Eldercare administrative email (${maskedEmail}). It expires in 5 minutes.`,
    targetMemberId: eligibility.member.memberId,
    deletionMode: eligibility.deletionMode,
    hasFinancialDependencies: eligibility.hasFinancialDependencies,
    dependencies: eligibility.dependencies,
  };
}

export async function requestMemberDeletionOtp(
  memberUserId: string,
  reason: string
): Promise<RequestMemberDeletionOtpResult> {
  try {
    const guard = await guardAdminPermission("MEMBER_DELETE");
    if (!guard.ok || !guard.userId) {
      return {
        success: false,
        error: guard.error || "Authentication required.",
        hasFinancialDependencies: false,
        dependencies: []
      };
    }

    return await requestMemberDeletionOtpCore(
      { memberUserId, reason, actorUserId: guard.userId },
      db
    );
  } catch (error: any) {
    logger.error("requestMemberDeletionOtp unhandled error", { error });
    return {
      success: false,
      error: error?.message || "An unexpected error occurred while requesting verification code.",
      hasFinancialDependencies: false,
      dependencies: []
    };
  }
}

/**
 * Step 2: Verify OTP and exact Member ID match.
 * Enforces:
 * - 5-minute expiry
 * - 5-attempt lockout
 * - Single-use consumption
 * - Exact Member ID confirmation
 */
export async function verifyMemberDeletionOtpCore(
  params: {
    memberUserId: string;
    otp: string;
    confirmedMemberId: string;
    actorUserId: string;
    now?: Date;
  },
  database: any = db,
  authorizationService: any = AuthorizationService
) {
  try {
    const { memberUserId, otp, confirmedMemberId, actorUserId, now = new Date() } = params;

    if (!otp || !/^\d{6}$/.test(otp.trim())) {
      return { success: false, error: "Please enter a valid 6-digit verification code." };
    }
    if (!confirmedMemberId || !confirmedMemberId.trim()) {
      return { success: false, error: "You must enter the exact Member ID to confirm permanent deletion." };
    }

    const otpIdentifier = `del_otp:${memberUserId}:${actorUserId}`;
    const metaIdentifier = `del_meta:${memberUserId}:${actorUserId}`;
    const attemptsIdentifier = `del_att:${memberUserId}:${actorUserId}`;
    const approvedIdentifier = `del_appr:${memberUserId}`;

    // Check 5-attempt lockout
    const attemptRecord = await database.verificationToken.findFirst({
      where: { identifier: attemptsIdentifier }
    });

    let currentAttempts = attemptRecord ? parseInt(attemptRecord.token, 10) || 0 : 0;
    if (currentAttempts >= 5) {
      // Invalidate OTP on lockout
      await database.verificationToken.deleteMany({
        where: { identifier: { in: [otpIdentifier, metaIdentifier, attemptsIdentifier] } }
      });
      await logAudit(actorUserId, "MEMBER_DELETION_OTP_LOCKOUT", "User", memberUserId, { currentAttempts }, database);
      return {
        success: false,
        lockedOut: true,
        error: "Maximum verification attempts exceeded (5 attempts). For security, this deletion request has been cancelled. Please request a new code."
      };
    }

    // Lookup OTP token
    const existingOtp = await database.verificationToken.findFirst({
      where: { identifier: otpIdentifier }
    });

    if (!existingOtp) {
      return { success: false, error: "No active verification code found or code has already been used. Please request a new code." };
    }

    // Check expiration
    if (new Date(existingOtp.expires) < now) {
      await database.verificationToken.deleteMany({
        where: { identifier: { in: [otpIdentifier, metaIdentifier, attemptsIdentifier] } }
      });
      await logAudit(actorUserId, "MEMBER_DELETION_OTP_EXPIRED", "User", memberUserId, {}, database);
      return { success: false, expired: true, error: "Verification code has expired. Please request a new code." };
    }

    // Check OTP cryptographic match
    const hashedInput = hashToken(otp.trim());
    if (hashedInput !== existingOtp.token) {
      currentAttempts += 1;
      await database.verificationToken.deleteMany({ where: { identifier: attemptsIdentifier } });
      await database.verificationToken.create({
        data: {
          identifier: attemptsIdentifier,
          token: currentAttempts.toString(),
          expires: existingOtp.expires
        }
      });

      await logAudit(
        actorUserId,
        "MEMBER_DELETION_OTP_FAILED",
        "User",
        memberUserId,
        { attempt: currentAttempts, remainingAttempts: Math.max(0, 5 - currentAttempts) },
        database
      );

      return {
        success: false,
        remainingAttempts: Math.max(0, 5 - currentAttempts),
        error: `Invalid verification code. ${Math.max(0, 5 - currentAttempts)} attempt(s) remaining.`
      };
    }

    // Verify Member ID match
    const member = await database.user.findUnique({
      where: { id: memberUserId },
      include: { memberProfile: true }
    });

    const actualMemberId = (member?.memberProfile?.memberId || "UNASSIGNED").trim().toUpperCase();
    const suppliedMemberId = confirmedMemberId.trim().toUpperCase().replace(/[\/\s-]/g, "");
    const normalizedActual = actualMemberId.replace(/[\/\s-]/g, "");

    if (suppliedMemberId !== normalizedActual && confirmedMemberId.trim().toUpperCase() !== actualMemberId) {
      return {
        success: false,
        error: `Member ID mismatch. You entered '${confirmedMemberId.trim()}', but the member's Member ID is '${actualMemberId}'.`
      };
    }

    // Single-use: Consume and delete OTP token immediately
    await database.verificationToken.deleteMany({
      where: { identifier: { in: [otpIdentifier, attemptsIdentifier] } }
    });

    // Verify whether the acting administrator is the Primary Owner
    const isOwner = await authorizationService.isOwner(actorUserId);

    // Record OTP verified state bound to the verified admin (15-min window)
    const approvalToken = hashToken(`approved_${memberUserId}_${actorUserId}_${Date.now()}`);
    const approvedActorIdentifier = `del_appr_actor:${memberUserId}:${actorUserId}`;
    await database.verificationToken.deleteMany({
      where: { identifier: { in: [approvedIdentifier, approvedActorIdentifier] } }
    });
    await database.verificationToken.create({
      data: {
        identifier: approvedIdentifier,
        token: approvalToken,
        expires: new Date(now.getTime() + 15 * 60 * 1000)
      }
    });
    await database.verificationToken.create({
      data: {
        identifier: approvedActorIdentifier,
        token: hashToken(`${approvalToken}_${actorUserId}`),
        expires: new Date(now.getTime() + 15 * 60 * 1000)
      }
    });

    await logAudit(
      actorUserId,
      "MEMBER_DELETION_OTP_VERIFIED",
      "User",
      memberUserId,
      {
        memberName: member?.name,
        memberId: actualMemberId,
        isOwner,
        approvalTokenCreated: true
      },
      database
    );

    return {
      success: true,
      requiresOwnerApproval: false,
      isOwner,
      message: "Verification code and Member ID verified. Please confirm permanent deletion to complete."
    };
  } catch (error: any) {
    logger.error("verifyMemberDeletionOtpCore unhandled error", { error });
    return {
      success: false,
      error: error?.message || "An unexpected error occurred during verification. Please try again."
    };
  }
}

export async function verifyMemberDeletionOtp(
  memberUserId: string,
  otp: string,
  confirmedMemberId: string
): Promise<VerifyMemberDeletionOtpResult> {
  try {
    const guard = await guardAdminPermission("MEMBER_DELETE");
    if (!guard.ok || !guard.userId) {
      return { success: false, error: guard.error || "Authentication required." };
    }

    return await verifyMemberDeletionOtpCore(
      { memberUserId, otp, confirmedMemberId, actorUserId: guard.userId },
      db
    );
  } catch (error: any) {
    logger.error("verifyMemberDeletionOtp unhandled error", { error });
    return {
      success: false,
      error: error?.message || "An unexpected error occurred during OTP verification."
    };
  }
}

/**
 * Step 3: OTP-Authorised Execution (Hard Delete or Controlled Anonymisation + Legal Retention)
 * - Clean members (no invoices, payments, receipts, docs, care cases, or non-pending subscriptions): hard deleted.
 * - Members with statutory/financial/operational records: operational access & PII removed/anonymised while
 *   preserving legally mandated invoices, payments, receipts, compliance documents, and audit trail.
 * Requires verified 6-digit OTP approval token + MEMBER_DELETE permission (zero bypass possible).
 */
export async function ownerApproveAndExecuteDeletionCore(
  params: {
    memberUserId: string;
    reason: string;
    actorUserId: string;
    now?: Date;
  },
  database: any = db,
  authorizationService: any = AuthorizationService
): Promise<OwnerApproveAndExecuteResult> {
  const { memberUserId, reason, actorUserId, now = new Date() } = params;

  // Verify acting administrator holds MEMBER_DELETE / Owner authorization
  const isOwner =
    typeof authorizationService?.isOwner === "function"
      ? await authorizationService.isOwner(actorUserId)
      : false;
  if (!isOwner && typeof authorizationService?.require === "function") {
    await authorizationService.require(actorUserId, "MEMBER_DELETE");
  }

  // Verify OTP approval record exists and belongs to verified session/actor
  const approvedIdentifier = `del_appr:${memberUserId}`;
  const approvedActorIdentifier = `del_appr_actor:${memberUserId}:${actorUserId}`;
  const approvalRecord = await database.verificationToken.findFirst({
    where: { identifier: approvedIdentifier }
  });

  if (!approvalRecord || new Date(approvalRecord.expires) < now) {
    return {
      success: false,
      error: "Cannot execute deletion: Verification code was not verified or has expired. A fresh OTP verification is required."
    };
  }

  if (!isOwner && typeof database.verificationToken.findFirst === "function") {
    const actorToken = await database.verificationToken.findFirst({
      where: { identifier: approvedActorIdentifier }
    });
    if (!actorToken || new Date(actorToken.expires) < now) {
      return {
        success: false,
        error: "Cannot execute deletion: Only the OTP-verified administrator or Primary Owner may complete this action."
      };
    }
  }

  // Re-verify account eligibility (Admin/Owner accounts remain strictly blocked)
  const eligibility = await checkMemberDeletionEligibilityCore(memberUserId, database);
  if (!eligibility.eligible) {
    return {
      success: false,
      hasFinancialDependencies: eligibility.hasFinancialDependencies,
      dependencies: eligibility.dependencies,
      error: eligibility.reason,
      recommendedAction: eligibility.recommendedAction
    };
  }

  const member = await database.user.findUnique({
    where: { id: memberUserId },
    include: { memberProfile: true }
  });

  if (!member || member.status === "DELETED") {
    return { success: false, error: "Member record not found or already deleted." };
  }

  const actorUser = await database.user.findUnique({
    where: { id: actorUserId },
    select: { id: true, email: true, name: true }
  });

  const memberName = member.name || member.email || "Unknown";
  const memberId = member.memberProfile?.memberId || "UNASSIGNED";
  const memberEmail = member.email;

  let executedMode = "HARD_DELETE" as "HARD_DELETE" | "ANONYMISE_AND_RETAIN";

  try {
    await database.$transaction(async (tx: any) => {
      // 0. Concurrency guard: atomically consume approval token inside tx
      const delApproval = await tx.verificationToken.deleteMany({
        where: { identifier: approvedIdentifier }
      });
      if (delApproval.count === 0) {
        throw new Error("Deletion request already processed or concurrent execution detected.");
      }

      // Clean up all OTP/approval tokens scoped strictly to this member
      for (const prefix of [
        `del_otp:${memberUserId}:`,
        `del_meta:${memberUserId}:`,
        `del_att:${memberUserId}:`,
        `del_appr_actor:${memberUserId}:`,
      ]) {
        await tx.verificationToken?.deleteMany({ where: { identifier: { startsWith: prefix } } }).catch(() => {});
      }

      const txMember = await tx.user.findUnique({
        where: { id: memberUserId },
        include: {
          memberProfile: true,
          elders: { select: { id: true, cases: { select: { id: true } } } },
          customPlansReceived: { select: { id: true } },
          emergencyIncidents: { select: { id: true } },
          subscriptions: {
            select: {
              id: true,
              status: true,
              careCases: { select: { id: true } },
              documents: { select: { id: true } },
            }
          },
          invoices: { select: { id: true } },
          payments: { select: { id: true } },
          receipts: { select: { id: true } },
          ownedDocuments: { select: { id: true } },
        }
      });

      if (!txMember || txMember.status === "DELETED") {
        throw new Error("Member record not found or already deleted.");
      }

      const hasProtectedDependencies = Boolean(
        (txMember.invoices && txMember.invoices.length > 0) ||
          (txMember.payments && txMember.payments.length > 0) ||
          (txMember.receipts && txMember.receipts.length > 0) ||
          (txMember.ownedDocuments && txMember.ownedDocuments.length > 0) ||
          (txMember.customPlansReceived && txMember.customPlansReceived.length > 0) ||
          (txMember.emergencyIncidents && txMember.emergencyIncidents.length > 0) ||
          txMember.elders?.some((e: any) => e.cases && e.cases.length > 0) ||
          txMember.subscriptions?.some(
            (s: any) =>
              s.status !== "PENDING" ||
              (s.careCases && s.careCases.length > 0) ||
              (s.documents && s.documents.length > 0)
          )
      );

      if (!hasProtectedDependencies) {
        executedMode = "HARD_DELETE";

        // 1. Delete subscription add-ons and pending draft subscriptions
        if (txMember.subscriptions && txMember.subscriptions.length > 0) {
          await tx.subscriptionAddOn?.deleteMany({
            where: { subscription: { userId: memberUserId } }
          }).catch(() => {});
          await tx.subscription?.deleteMany({
            where: { userId: memberUserId, status: "PENDING" }
          });
        }

        // 2. Delete profile and non-financial children
        if (txMember.memberProfile?.id) {
          await tx.sponsor?.deleteMany({ where: { memberProfileId: txMember.memberProfile.id } }).catch(() => {});
          await tx.insuranceDetails?.deleteMany({ where: { memberProfileId: txMember.memberProfile.id } }).catch(() => {});
          await tx.medicalAuthorization?.deleteMany({ where: { memberProfileId: txMember.memberProfile.id } }).catch(() => {});
          await tx.memberProfile.delete({ where: { id: txMember.memberProfile.id } });
        }

        await tx.elder?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});
        await tx.emergencyContact?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});
        await tx.feedback?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});
        await tx.userRole?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});
        await tx.account?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});
        await tx.session?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});

        // 3. Delete user record
        await tx.user.delete({ where: { id: memberUserId } });

        // 4. Record permanent deletion in AuditLog
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "MEMBER_PERMANENTLY_DELETED",
            entityType: "User",
            entityId: memberUserId,
            metadata: {
              deletionMode: "HARD_DELETE",
              deletedMemberName: memberName,
              deletedMemberId: memberId,
              deletedMemberEmail: memberEmail,
              deletionReason: reason?.trim() || "Authorised permanent deletion",
              pendingSubscriptionsDeleted: txMember.subscriptions?.length || 0,
              otpVerified: true,
              approvedBy: actorUser?.email || actorUserId,
              timestamp: now.toISOString()
            }
          }
        });
      } else {
        executedMode = "ANONYMISE_AND_RETAIN";

        // 1. Delete orphan draft PENDING subscriptions with no careCases or documents
        const orphanPendingIds = (txMember.subscriptions || [])
          .filter(
            (s: any) =>
              s.status === "PENDING" &&
              (!s.careCases || s.careCases.length === 0) &&
              (!s.documents || s.documents.length === 0)
          )
          .map((s: any) => s.id);

        if (orphanPendingIds.length > 0) {
          await tx.subscriptionAddOn?.deleteMany({
            where: { subscriptionId: { in: orphanPendingIds } }
          }).catch(() => {});
          await tx.subscription?.deleteMany({
            where: { id: { in: orphanPendingIds } }
          }).catch(() => {});
        }

        // 2. Cancel all retained subscriptions so member ceases active coverage immediately
        await tx.subscription?.updateMany({
          where: {
            userId: memberUserId,
            status: { in: ["ACTIVE", "SCHEDULED", "APPROVED", "EXPIRING", "SUSPENDED", "PENDING"] },
          },
          data: { status: "CANCELLED" },
        }).catch(() => {});

        // 3. Cancel future SCHEDULED care visits while preserving completed historical records
        await tx.careVisit?.updateMany({
          where: {
            careCase: { elder: { userId: memberUserId } },
            status: "SCHEDULED",
            scheduledStart: { gte: now },
          },
          data: {
            status: "CANCELLED",
            cancellationReason: "Member permanently deleted under statutory retention policy",
          },
        }).catch(() => {});

        // 4. Delete non-statutory personal & credential records
        await tx.emergencyContact?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});
        await tx.feedback?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});
        await tx.userRole?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});
        await tx.account?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});
        await tx.session?.deleteMany({ where: { userId: memberUserId } }).catch(() => {});

        if (txMember.memberProfile?.id) {
          await tx.sponsor?.deleteMany({ where: { memberProfileId: txMember.memberProfile.id } }).catch(() => {});
          await tx.insuranceDetails?.deleteMany({ where: { memberProfileId: txMember.memberProfile.id } }).catch(() => {});
          await tx.medicalAuthorization?.deleteMany({ where: { memberProfileId: txMember.memberProfile.id } }).catch(() => {});

          // 5. Anonymise PII on MemberProfile while keeping canonical memberId key & releasing serialNumber
          await tx.memberProfile.update({
            where: { id: txMember.memberProfile.id },
            data: {
              serialNumber: null,
              salutation: null,
              firstName: "Deleted",
              lastName: "Member",
              dateOfBirth: null,
              gender: "REDACTED",
              serviceAddress: "REDACTED (Account Deleted)",
              nearestLandmark: null,
              mobileNumber: "REDACTED",
              alternateNumber: null,
              email: null,
              medicalConditions: null,
              bloodGroup: null,
              idProofType: null,
              idProofNumber: null,
              spouseSalutation: null,
              spouseFirstName: null,
              spouseLastName: null,
              spouseDateOfBirth: null,
              spouseGender: null,
              spouseMobileNumber: null,
              spouseIdProofType: null,
              spouseIdProofNumber: null,
              preferredVisitDay: null,
              preferredVisitTime: null,
              preferredVisitFrequency: null,
              preferredVisitFortnightlyPattern: null,
            },
          });
        }

        // 6. Anonymise Elder PII while keeping elderId FK intact for retained CareCases
        await tx.elder?.updateMany({
          where: { userId: memberUserId },
          data: {
            firstName: "Deleted",
            lastName: "Recipient",
            dateOfBirth: null,
            gender: null,
            address: null,
            city: null,
            landmark: null,
            contactNumber: null,
            medicalNotes: null,
            status: "INACTIVE",
          },
        }).catch(() => {});

        // 7. Anonymise & deactivate User record (status = DELETED excludes from all active/archived views & auth)
        const anonymisedEmail = `deleted+${memberUserId.slice(-10).toLowerCase()}.${now.getTime()}@deleted.sunshineeldercare.invalid`;
        await tx.user.update({
          where: { id: memberUserId },
          data: {
            name: `Deleted Member (${memberId})`,
            email: anonymisedEmail,
            emailVerified: null,
            image: null,
            passwordHash: null,
            status: "DELETED",
            sessionVersion: (txMember.sessionVersion || 0) + 1,
          },
        });

        const totalRetainedCases =
          (txMember.elders || []).reduce((acc: number, e: any) => acc + (e.cases?.length || 0), 0);

        // 8. Record statutory retention & anonymisation deletion in AuditLog
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "MEMBER_PERMANENTLY_DELETED",
            entityType: "User",
            entityId: memberUserId,
            metadata: {
              deletionMode: "ANONYMISE_AND_RETAIN",
              deletedMemberName: memberName,
              deletedMemberId: memberId,
              deletedMemberEmail: memberEmail,
              deletionReason: reason?.trim() || "Authorised deletion with statutory retention",
              retainedRecords: {
                invoicesCount: txMember.invoices?.length || 0,
                paymentsCount: txMember.payments?.length || 0,
                receiptsCount: txMember.receipts?.length || 0,
                documentsCount: txMember.ownedDocuments?.length || 0,
                careCasesCount: totalRetainedCases,
                customPlansCount: txMember.customPlansReceived?.length || 0,
                emergencyIncidentsCount: txMember.emergencyIncidents?.length || 0,
              },
              otpVerified: true,
              approvedBy: actorUser?.email || actorUserId,
              timestamp: now.toISOString(),
            },
          },
        });
      }
    });
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to execute permanent deletion. All changes rolled back."
    };
  }

  return {
    success: true,
    deletionMode: executedMode,
    message:
      executedMode === "ANONYMISE_AND_RETAIN"
        ? `Member ${memberName} (${memberId}) has been removed from active listings and anonymised. Mandatory financial, receipt, document, and audit records have been preserved.`
        : `Member ${memberName} (${memberId}) has been permanently deleted. Full audit record created.`
  };
}

export async function ownerApproveAndExecuteDeletion(
  memberUserId: string,
  reason: string
): Promise<OwnerApproveAndExecuteResult> {
  try {
    const guard = await guardAdminPermission("MEMBER_DELETE");
    if (!guard.ok || !guard.userId) {
      return { success: false, error: guard.error || "Authentication required." };
    }

    const result = await ownerApproveAndExecuteDeletionCore(
      { memberUserId, reason, actorUserId: guard.userId },
      db
    );

    if (result.success) {
      revalidatePath("/admin/members");
      revalidatePath(`/admin/members/${memberUserId}`);
    }

    return result;
  } catch (error: any) {
    logger.error("ownerApproveAndExecuteDeletion unhandled error", { error });
    return {
      success: false,
      error: error?.message || "An unexpected error occurred during permanent deletion."
    };
  }
}

// ============================================================================
// 4. ARCHIVED MEMBERS QUERY
// ============================================================================

export async function getArchivedMembers(query?: string, page: number = 1, limit: number = 50) {
  try {
    const guard = await guardAdminPermission("MEMBER_VIEW");
    if (!guard.ok || !guard.userId) {
      return { members: [], total: 0, page, totalPages: 0 };
    }
    const { getMembersCore } = await import("@/app/actions/admin");
    return await getMembersCore(query, page, limit, db, true, undefined, undefined, true);
  } catch (error: any) {
    logger.error("getArchivedMembers unhandled error", { error });
    return { members: [], total: 0, page, totalPages: 0 };
  }
}
