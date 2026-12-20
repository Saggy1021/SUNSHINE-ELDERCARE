/**
 * Membership Renewal Management & Automated 7-Day Reminder Service
 *
 * Responsibilities:
 * 1. Identify upcoming membership expirations (within 30 days) + expired + renewed records.
 * 2. Compute Asia/Kolkata (IST) calendar-day remaining counts without timezone drift.
 * 3. Derive accurate renewal statuses (never treating a pending request as Renewed).
 * 4. Dispatch automatic 7-day reminders via the existing EmailService (SMTP) with atomic
 *    idempotency (`autoCycleKey`) per subscription expiry cycle & recipient role.
 * 5. Support repeatable manual reminders from Admin Portal with full logging & recipient isolation.
 */

import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { emailService, SendEmailResult } from "@/lib/services/email";
import { getEmailConfig } from "@/lib/services/email/config";
import { templateService } from "@/lib/services/email/template-service";
import { EXCLUDED_MEMBER_EMAILS } from "@/lib/constants/members";
import { formatCalendarDate, parseCalendarDateKey } from "@/lib/utils/calendar-date";
import { formatFullMembershipName, formatVariantType } from "@/lib/utils/format-membership";
import { formatFullNameWithSalutation } from "@/lib/utils/salutation";
import { logger } from "@/lib/logger";
import {
  filterRenewalRows,
  type RenewalDashboardData,
  type RenewalDashboardRow,
  type RenewalDashboardStatus,
  type RenewalDashboardSummary,
  type RenewalFilterType,
  type RenewalReminderHistoryEntry,
  type SubmittedRenewalRequestItem,
} from "./renewal-management-filters";

export {
  filterRenewalRows,
  type RenewalDashboardData,
  type RenewalDashboardRow,
  type RenewalDashboardStatus,
  type RenewalDashboardSummary,
  type RenewalFilterType,
  type RenewalReminderHistoryEntry,
  type SubmittedRenewalRequestItem,
};

export type EmailSenderFn = (request: {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
}) => Promise<SendEmailResult>;

const ACTIVE_SUB_STATUSES = new Set(["ACTIVE", "EXPIRING"]);
const PENDING_REQUEST_STATUSES = new Set(["SUBMITTED", "APPROVED", "PENDING_PAYMENT"]);
const IGNORED_SUB_STATUSES = new Set(["CANCELLED", "SUSPENDED"]);

const SUBSCRIPTION_PRIORITY: Record<string, number> = {
  ACTIVE: 1,
  EXPIRING: 2,
  SCHEDULED: 3,
  EXPIRED: 4,
  PENDING: 5,
  SUSPENDED: 6,
  CANCELLED: 7,
};

const RENEWAL_STATUS_LABELS: Record<RenewalDashboardStatus, string> = {
  EXPIRING_SOON: "Expiring Soon",
  REMINDER_SENT: "Reminder Sent",
  RENEWAL_REQUESTED: "Renewal Requested",
  RENEWED: "Renewed",
  EXPIRED: "Expired",
  ACTIVE: "Active",
};

/**
 * Returns today's canonical YYYY-MM-DD date in Sunshine Eldercare's business timezone (Asia/Kolkata).
 */
export function getISTTodayDateKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Converts a subscription timestamp or date-only string into its canonical YYYY-MM-DD
 * calendar key in Asia/Kolkata (matching `/admin/members` display dates 1:1).
 */
export function getSubscriptionCalendarDateKey(input: string | Date | null | undefined): string | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed) || /^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
      return parseCalendarDateKey(trimmed);
    }
    const parsed = new Date(trimmed);
    if (isNaN(parsed.getTime())) return parseCalendarDateKey(trimmed);
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(parsed);
  }
  if (!(input instanceof Date) || isNaN(input.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(input);
}

/**
 * Computes signed whole calendar days from `todayKey` to `endDateKey`:
 * - > 0: expires in N days (e.g., 7 = 7 days remaining)
 * - 0: expires today
 * - < 0: expired |N| days ago
 */
export function calculateCalendarDaysRemaining(
  endDateInput: string | Date | null | undefined,
  todayKey: string = getISTTodayDateKey()
): number | null {
  const endKey = getSubscriptionCalendarDateKey(endDateInput);
  if (!endKey || !todayKey) return null;

  const [ey, em, ed] = endKey.split("-").map(Number);
  const [ty, tm, td] = todayKey.split("-").map(Number);
  if (!ey || !em || !ed || !ty || !tm || !td) return null;

  const endUtcMs = Date.UTC(ey, em - 1, ed);
  const todayUtcMs = Date.UTC(ty, tm - 1, td);
  return Math.round((endUtcMs - todayUtcMs) / 86_400_000);
}

function isValidEmail(email?: string | null): email is string {
  if (!email) return false;
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

/**
 * Selects the canonical membership subscription for a member across all enrollment channels
 * (public website checkout, admin-created member, admin-approved registration).
 * Prioritizes ACTIVE/EXPIRING/SCHEDULED/EXPIRED over stale onboarding PENDING drafts,
 * while still retaining PENDING/APPROVED records that have valid dates when no active record exists.
 */
export function selectAuthoritativeSubscription(subscriptions: any[]): any | null {
  if (!subscriptions || subscriptions.length === 0) return null;

  const sorted = [...subscriptions].sort((a, b) => {
    const pA = SUBSCRIPTION_PRIORITY[String(a.status || "").toUpperCase()] ?? 99;
    const pB = SUBSCRIPTION_PRIORITY[String(b.status || "").toUpperCase()] ?? 99;
    if (pA !== pB) return pA - pB;

    const endA = a.endDate ? new Date(a.endDate).getTime() : 0;
    const endB = b.endDate ? new Date(b.endDate).getTime() : 0;
    if (endA !== endB) return endB - endA;

    const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return createdB - createdA;
  });

  const nonDraft = sorted.find((s) => String(s.status || "").toUpperCase() !== "PENDING");
  if (nonDraft) return nonDraft;

  // Include a PENDING/APPROVED enrollment if it has canonical membership dates or plan assigned
  const eligiblePending = sorted.find(
    (s) => Boolean(s.startDate || s.endDate || s.carePlanId || s.planId || s.customPlanId)
  );
  return eligiblePending || null;
}

/**
 * Resolves Membership Type ("Single" | "Couple") reliably from subscription variant and spouse details.
 */
export function resolveMembershipType(sub: any, profile: any): "Single" | "Couple" {
  const variantUpper = String(sub?.variantType || "").trim().toUpperCase();
  if (variantUpper === "COUPLE") return "Couple";
  if (variantUpper === "SINGLE") return "Single";
  if (profile?.spouseFirstName && String(profile.spouseFirstName).trim().length > 0) {
    return "Couple";
  }
  return "Single";
}

/**
 * Resolves formatted Member Name and Spouse Name for the Renewals table.
 */
export function resolveMemberAndSpouseNames(user: any, profile: any, membershipType: "Single" | "Couple"): {
  memberName: string;
  spouseName: string;
} {
  const memberName = profile
    ? formatFullNameWithSalutation({
      salutation: profile.salutation,
      firstName: profile.firstName,
      lastName: profile.lastName,
      fallbackName: user?.name,
    })
    : formatFullNameWithSalutation({
      fallbackName: user?.name || "Member",
    });

  const hasSpouse = Boolean(
    profile?.spouseFirstName?.trim() || profile?.spouseLastName?.trim()
  );

  const spouseName =
    hasSpouse || membershipType === "Couple"
      ? hasSpouse
        ? formatFullNameWithSalutation({
          salutation: profile?.spouseSalutation,
          firstName: profile?.spouseFirstName,
          lastName: profile?.spouseLastName,
        })
        : "N/A"
      : "N/A";

  return { memberName: memberName || "Member", spouseName: spouseName || "N/A" };
}

/**
 * Determines renewal status strictly following Sunshine Eldercare rules:
 * - A submitted/approved/pending-payment RenewalRequest MUST NEVER mark status as Renewed.
 * - Renewed requires either a COMPLETED renewal request for the cycle or a subsequent SCHEDULED/ACTIVE renewal subscription.
 */
export function evaluateMemberRenewalState(params: {
  primarySub: any;
  allSubs: any[];
  renewalRequests: any[];
  reminderLogs: any[];
  todayKey: string;
}): {
  daysRemaining: number | null;
  renewalStatus: RenewalDashboardStatus;
  renewalStatusLabel: string;
  reminderStatus: "NOT_SENT" | "AUTO_SENT" | "MANUAL_SENT" | "FAILED" | "MISSING_EMAIL";
  reminderStatusLabel: string;
  activeRenewalRequest: any | null;
  lastReminderSentAt: string | null;
  reminderSentCount: number;
  hasCompletedRenewal: boolean;
  isCanceledOrIneligible: boolean;
} {
  const { primarySub, allSubs, renewalRequests, reminderLogs, todayKey } = params;
  const subStatus = String(primarySub?.status || "").toUpperCase();
  const daysRemaining = calculateCalendarDaysRemaining(primarySub?.endDate, todayKey);
  const endDateKey = getSubscriptionCalendarDateKey(primarySub?.endDate);

  // Pending renewal requests (never treated as Renewed!)
  const sortedRequests = [...(renewalRequests || [])].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const pendingRequest =
    sortedRequests.find((r) => {
      if (!PENDING_REQUEST_STATUSES.has(String(r.status || "").toUpperCase())) return false;
      if (r.currentSubscriptionId) {
        return r.currentSubscriptionId === primarySub.id;
      }
      // Unlinked request created after this subscription started
      const reqCreated = new Date(r.createdAt).getTime();
      const subStart = primarySub.startDate ? new Date(primarySub.startDate).getTime() : 0;
      return reqCreated >= subStart;
    }) || null;

  const hasScheduledSuccessor = (allSubs || []).some((other) => {
    if (other.id === primarySub.id) return false;
    const st = String(other.status || "").toUpperCase();
    if (st !== "SCHEDULED" && st !== "ACTIVE") return false;
    const otherEnd = other.endDate ? new Date(other.endDate).getTime() : 0;
    const curEnd = primarySub.endDate ? new Date(primarySub.endDate).getTime() : 0;
    return otherEnd > curEnd;
  });

  const hasCompletedRequest = sortedRequests.some((r) => {
    if (String(r.status || "").toUpperCase() !== "COMPLETED") return false;
    if (r.currentSubscriptionId === primarySub.id) return true;
    // Direct cycle created by a completed renewal
    if (primarySub.startDate && r.requestedStartDate) {
      const sKey = getSubscriptionCalendarDateKey(primarySub.startDate);
      const rKey = getSubscriptionCalendarDateKey(r.requestedStartDate);
      if (sKey && rKey && sKey === rKey) return true;
    }
    if (primarySub.endDate && r.calculatedEndDate) {
      const seKey = getSubscriptionCalendarDateKey(primarySub.endDate);
      const reKey = getSubscriptionCalendarDateKey(r.calculatedEndDate);
      if (seKey && reKey && seKey === reKey) return true;
    }
    return false;
  });

  const hasCompletedRenewal = hasScheduledSuccessor || hasCompletedRequest;

  const cycleLogs = (reminderLogs || []).filter(
    (l) => l.subscriptionId === primarySub.id && (!endDateKey || l.cycleEndDate === endDateKey)
  );
  const sortedCycleLogs = [...cycleLogs].sort(
    (a, b) =>
      new Date(b.sentAt || b.createdAt).getTime() -
      new Date(a.sentAt || a.createdAt).getTime()
  );
  const sentLogs = sortedCycleLogs.filter((l) => l.status === "SENT");
  const lastSentLog = sentLogs[0];
  const latestCycleLog = sortedCycleLogs[0];

  const isCanceledOrIneligible = IGNORED_SUB_STATUSES.has(subStatus);

  let renewalStatus: RenewalDashboardStatus;
  if (hasCompletedRenewal) {
    renewalStatus = "RENEWED";
  } else if (subStatus === "EXPIRED" || (daysRemaining !== null && daysRemaining < 0)) {
    renewalStatus = "EXPIRED";
  } else if (pendingRequest) {
    renewalStatus = "RENEWAL_REQUESTED";
  } else if (sentLogs.length > 0) {
    renewalStatus = "REMINDER_SENT";
  } else if (daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 30) {
    renewalStatus = "EXPIRING_SOON";
  } else {
    renewalStatus = "ACTIVE";
  }

  let reminderStatus: "NOT_SENT" | "AUTO_SENT" | "MANUAL_SENT" | "FAILED" | "MISSING_EMAIL" = "NOT_SENT";
  let reminderStatusLabel = "Not Sent";
  if (lastSentLog) {
    if (lastSentLog.triggerType === "AUTO_7_DAY") {
      reminderStatus = "AUTO_SENT";
      reminderStatusLabel = "Auto Reminder Sent";
    } else {
      reminderStatus = "MANUAL_SENT";
      reminderStatusLabel = "Manual Reminder Sent";
    }
  } else if (latestCycleLog) {
    if (latestCycleLog.status === "FAILED") {
      reminderStatus = "FAILED";
      reminderStatusLabel = "Delivery Failed";
    } else if (latestCycleLog.status === "SKIPPED_MISSING_EMAIL") {
      reminderStatus = "MISSING_EMAIL";
      reminderStatusLabel = "Missing Email";
    }
  }

  return {
    daysRemaining,
    renewalStatus,
    renewalStatusLabel: RENEWAL_STATUS_LABELS[renewalStatus],
    reminderStatus,
    reminderStatusLabel,
    activeRenewalRequest: pendingRequest,
    lastReminderSentAt: lastSentLog
      ? new Date(lastSentLog.sentAt || lastSentLog.createdAt).toISOString()
      : null,
    reminderSentCount: sentLogs.length,
    hasCompletedRenewal,
    isCanceledOrIneligible,
  };
}

function getSubscriptionPlanName(sub: any): string {
  return (
    sub?.carePlan?.name ||
    sub?.customPlan?.name ||
    sub?.plan?.name ||
    "Care Plan"
  );
}

/**
 * Fetches full Membership Renewal Management dashboard data from PostgreSQL.
 */
export async function getRenewalManagementDashboardData(options?: {
  now?: Date;
  dbClient?: any;
}): Promise<RenewalDashboardData> {
  const database = options?.dbClient || db;
  const now = options?.now || new Date();
  const todayKey = getISTTodayDateKey(now);

  let users: any[];
  let allRequests: any[];

  if (typeof database.$queryRaw === "function") {
    try {
      const [rawUsers, rawRequests] = await Promise.all([
        database.$queryRaw(Prisma.sql`
          SELECT
            u.id,
            u.name,
            u.email,
            u.status,
            CASE
              WHEN mp.id IS NOT NULL THEN json_build_object(
                'id', mp.id,
                'userId', mp."userId",
                'memberId', mp."memberId",
                'serialNumber', mp."serialNumber",
                'salutation', mp.salutation,
                'firstName', mp."firstName",
                'lastName', mp."lastName",
                'email', mp.email,
                'enrollmentDate', mp."enrollmentDate",
                'dateOfEnrollment', mp."dateOfEnrollment",
                'spouseSalutation', mp."spouseSalutation",
                'spouseFirstName', mp."spouseFirstName",
                'spouseLastName', mp."spouseLastName",
                'sponsor', CASE
                  WHEN sp.id IS NOT NULL THEN json_build_object(
                    'id', sp.id,
                    'salutation', sp.salutation,
                    'firstName', sp."firstName",
                    'lastName', sp."lastName",
                    'fullName', sp."fullName",
                    'email', sp.email
                  )
                  ELSE NULL
                END
              )
              ELSE NULL
            END AS "memberProfile",
            COALESCE(
              (
                SELECT json_agg(sub_row) FROM (
                  SELECT
                    s.id,
                    s."userId",
                    s."planId",
                    s."carePlanId",
                    s."customPlanId",
                    s."variantType",
                    s."durationMonths",
                    s."startDate",
                    s."endDate",
                    s."originalEndDate",
                    s.status,
                    s."createdAt",
                    s."updatedAt",
                    CASE WHEN cp.id IS NOT NULL THEN json_build_object('name', cp.name, 'slug', cp.slug) ELSE NULL END AS "carePlan",
                    CASE WHEN pl.id IS NOT NULL THEN json_build_object('name', pl.name) ELSE NULL END AS "plan",
                    CASE WHEN cpa.id IS NOT NULL THEN json_build_object('name', cpa.name) ELSE NULL END AS "customPlan",
                    COALESCE(
                      (
                        SELECT json_agg(log_row) FROM (
                          SELECT
                            rl.id,
                            rl."subscriptionId",
                            rl."cycleEndDate",
                            rl."triggerType",
                            rl."recipientRole",
                            rl."recipientEmail",
                            rl.status,
                            rl."providerName",
                            rl."providerMessageId",
                            rl."providerResponse",
                            rl.error,
                            rl."sentAt",
                            rl."createdAt"
                          FROM "RenewalReminderLog" rl
                          WHERE rl."subscriptionId" = s.id
                          ORDER BY rl."createdAt" DESC
                          LIMIT 25
                        ) log_row
                      ),
                      '[]'::json
                    ) AS "renewalReminderLogs"
                  FROM "Subscription" s
                  LEFT JOIN "CarePlan" cp ON s."carePlanId" = cp.id
                  LEFT JOIN "Plan" pl ON s."planId" = pl.id
                  LEFT JOIN "CustomPlanAgreement" cpa ON s."customPlanId" = cpa.id
                  WHERE s."userId" = u.id
                  ORDER BY s."createdAt" DESC
                ) sub_row
              ),
              '[]'::json
            ) AS "subscriptions",
            COALESCE(
              (
                SELECT json_agg(rr_row) FROM (
                  SELECT
                    rr.id,
                    rr."userId",
                    rr."currentSubscriptionId",
                    rr."planName",
                    rr."variantType",
                    rr."durationMonths",
                    rr."documentedTotal",
                    rr."requestedStartDate",
                    rr."calculatedEndDate",
                    rr.status,
                    rr."requestType",
                    rr."createdAt"
                  FROM "RenewalRequest" rr
                  WHERE rr."userId" = u.id
                  ORDER BY rr."createdAt" DESC
                ) rr_row
              ),
              '[]'::json
            ) AS "renewalRequests"
          FROM "User" u
          LEFT JOIN "MemberProfile" mp ON mp."userId" = u.id
          LEFT JOIN "Sponsor" sp ON sp."memberProfileId" = mp.id
          WHERE u.status NOT IN ('ARCHIVED', 'DELETED')
            AND u.email NOT IN (${Prisma.join(EXCLUDED_MEMBER_EMAILS)})
            AND (
              mp.id IS NOT NULL
              OR EXISTS (SELECT 1 FROM "Subscription" s2 WHERE s2."userId" = u.id)
            )
        `),
        database.$queryRaw(Prisma.sql`
          SELECT
            rr.id,
            rr."userId",
            rr."planName",
            rr."variantType",
            rr."durationMonths",
            rr."documentedTotal",
            rr."requestedStartDate",
            rr."createdAt",
            rr.status,
            rr."requestType",
            json_build_object(
              'id', u.id,
              'name', u.name,
              'email', u.email,
              'memberProfile', CASE
                WHEN mp.id IS NOT NULL THEN json_build_object(
                  'memberId', mp."memberId",
                  'salutation', mp.salutation,
                  'firstName', mp."firstName",
                  'lastName', mp."lastName"
                )
                ELSE NULL
              END
            ) AS "user"
          FROM "RenewalRequest" rr
          JOIN "User" u ON rr."userId" = u.id
          LEFT JOIN "MemberProfile" mp ON mp."userId" = u.id
          ORDER BY rr."createdAt" DESC
          LIMIT 200
        `),
      ]);
      users = Array.isArray(rawUsers) ? rawUsers : [];
      allRequests = Array.isArray(rawRequests) ? rawRequests : [];
    } catch (err: any) {
      logger.warn("[getRenewalManagementDashboardData] $queryRaw failed, falling back to Prisma queries:", { error: err?.message || String(err) });
      [users, allRequests] = await Promise.all([
        database.user.findMany({
          where: {
            status: { notIn: ["ARCHIVED", "DELETED"] },
            email: { notIn: EXCLUDED_MEMBER_EMAILS },
            OR: [
              { memberProfile: { isNot: null } },
              { subscriptions: { some: {} } },
            ],
          },
          include: {
            memberProfile: { include: { sponsor: true } },
            subscriptions: {
              include: {
                carePlan: { select: { name: true, slug: true } },
                plan: { select: { name: true } },
                customPlan: { select: { name: true } },
                renewalReminderLogs: { orderBy: { createdAt: "desc" }, take: 25 },
              },
              orderBy: { createdAt: "desc" },
            },
            renewalRequests: { orderBy: { createdAt: "desc" } },
          },
        }),
        database.renewalRequest.findMany({
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                memberProfile: {
                  select: { memberId: true, salutation: true, firstName: true, lastName: true },
                },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 200,
        }),
      ]);
    }
  } else {
    [users, allRequests] = await Promise.all([
      database.user.findMany({
        where: {
          status: { notIn: ["ARCHIVED", "DELETED"] },
          email: { notIn: EXCLUDED_MEMBER_EMAILS },
          OR: [
            { memberProfile: { isNot: null } },
            { subscriptions: { some: {} } },
          ],
        },
        include: {
          memberProfile: {
            include: {
              sponsor: true,
            },
          },
          subscriptions: {
            include: {
              carePlan: { select: { name: true, slug: true } },
              plan: { select: { name: true } },
              customPlan: { select: { name: true } },
              renewalReminderLogs: {
                orderBy: { createdAt: "desc" },
                take: 25,
              },
            },
            orderBy: { createdAt: "desc" },
          },
          renewalRequests: {
            orderBy: { createdAt: "desc" },
          },
        },
      }),
      database.renewalRequest.findMany({
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              memberProfile: {
                select: {
                  memberId: true,
                  salutation: true,
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    ]);
  }

  const rows: RenewalDashboardRow[] = [];

  for (const user of users) {
    const profile = user.memberProfile;
    const primarySub = selectAuthoritativeSubscription(user.subscriptions || []);
    if (!primarySub) continue;

    const membershipType = resolveMembershipType(primarySub, profile);
    const { memberName, spouseName } = resolveMemberAndSpouseNames(user, profile, membershipType);

    const startDateKey = getSubscriptionCalendarDateKey(
      primarySub.startDate || profile?.enrollmentDate || profile?.dateOfEnrollment
    );
    const endDateKey = getSubscriptionCalendarDateKey(primarySub.endDate);
    const planName = getSubscriptionPlanName(primarySub);
    const membershipDisplay = formatFullMembershipName(
      planName,
      primarySub.variantType || membershipType.toUpperCase(),
      primarySub.durationMonths
    );

    const state = evaluateMemberRenewalState({
      primarySub,
      allSubs: user.subscriptions || [],
      renewalRequests: user.renewalRequests || [],
      reminderLogs: primarySub.renewalReminderLogs || [],
      todayKey,
    });

    const memberEmail = (user.email || profile?.email || "").trim() || null;
    const sponsorEmail = (profile?.sponsor?.email || "").trim() || null;
    const sponsorName = profile?.sponsor
      ? formatFullNameWithSalutation({
        salutation: profile.sponsor.salutation,
        firstName: profile.sponsor.firstName,
        lastName: profile.sponsor.lastName,
        fallbackName: profile.sponsor.fullName,
      })
      : null;

    rows.push({
      subscriptionId: primarySub.id,
      userId: user.id,
      memberId: profile?.memberId || null,
      memberName,
      spouseName,
      memberEmail,
      sponsorName,
      sponsorEmail,
      serviceStartDate: startDateKey,
      serviceStartDateDisplay: formatCalendarDate(startDateKey, "short"),
      membershipEndDate: endDateKey,
      membershipEndDateDisplay: formatCalendarDate(endDateKey, "short"),
      planName,
      membershipDisplay,
      membershipType,
      variantType: primarySub.variantType || membershipType.toUpperCase(),
      durationMonths: primarySub.durationMonths || null,
      subscriptionStatus: primarySub.status,
      daysRemaining: state.daysRemaining,
      renewalStatus: state.renewalStatus,
      renewalStatusLabel: state.renewalStatusLabel,
      reminderStatus: state.reminderStatus,
      reminderStatusLabel: state.reminderStatusLabel,
      lastReminderSentAt: state.lastReminderSentAt,
      reminderSentCount: state.reminderSentCount,
      reminderHistory: (primarySub.renewalReminderLogs || []).map((log: any) => ({
        id: log.id,
        triggerType: log.triggerType,
        recipientRole: log.recipientRole,
        recipientEmail: log.recipientEmail || null,
        status: log.status,
        providerName: log.providerName || null,
        providerMessageId: log.providerMessageId || null,
        providerResponse: log.providerResponse || null,
        error: log.error || null,
        sentAt: log.sentAt ? new Date(log.sentAt).toISOString() : null,
        createdAt: new Date(log.createdAt).toISOString(),
      })),
      activeRenewalRequest: state.activeRenewalRequest
        ? {
          id: state.activeRenewalRequest.id,
          status: state.activeRenewalRequest.status,
          requestType: state.activeRenewalRequest.requestType,
          planName: state.activeRenewalRequest.planName,
          variantType: state.activeRenewalRequest.variantType,
          durationMonths: state.activeRenewalRequest.durationMonths,
          documentedTotal: String(state.activeRenewalRequest.documentedTotal),
          requestedStartDate: new Date(state.activeRenewalRequest.requestedStartDate).toISOString(),
          createdAt: new Date(state.activeRenewalRequest.createdAt).toISOString(),
        }
        : null,
    });
  }

  // Chronological urgency sort: soonest expiring first, then recently expired, then others
  rows.sort((a, b) => {
    const dA = a.daysRemaining ?? 99999;
    const dB = b.daysRemaining ?? 99999;
    return dA - dB;
  });

  const submittedRequests: SubmittedRenewalRequestItem[] = (allRequests || []).map((req: any) => {
    const mp = req.user?.memberProfile;
    const formattedName = mp
      ? formatFullNameWithSalutation({
        salutation: mp.salutation,
        firstName: mp.firstName,
        lastName: mp.lastName,
        fallbackName: req.user?.name,
      })
      : formatFullNameWithSalutation({ fallbackName: req.user?.name || "Unknown" });

    return {
      id: req.id,
      userId: req.userId,
      memberId: mp?.memberId || null,
      memberName: formattedName,
      memberEmail: req.user?.email || "",
      planName: req.planName,
      variantType: req.variantType,
      durationMonths: req.durationMonths,
      membershipDisplay: formatFullMembershipName(req.planName, req.variantType, req.durationMonths),
      documentedTotal: String(req.documentedTotal),
      requestedStartDate: new Date(req.requestedStartDate).toISOString(),
      requestedStartDateDisplay: formatCalendarDate(req.requestedStartDate, "short"),
      createdAt: new Date(req.createdAt).toISOString(),
      createdAtDisplay: formatCalendarDate(req.createdAt, "short"),
      status: req.status,
      requestType: req.requestType,
    };
  });

  const summary: RenewalDashboardSummary = {
    totalMembershipsCount: filterRenewalRows(rows, "ALL").length,
    upcoming30Count: filterRenewalRows(rows, "UPCOMING").length,
    expiring7Count: filterRenewalRows(rows, "EXPIRING_7").length,
    expiring15Count: filterRenewalRows(rows, "EXPIRING_15").length,
    reminderSentCount: filterRenewalRows(rows, "REMINDER_SENT").length,
    renewalRequestedCount: filterRenewalRows(rows, "RENEWAL_REQUESTED").length,
    expiredCount: filterRenewalRows(rows, "EXPIRED").length,
    renewedCount: filterRenewalRows(rows, "RENEWED").length,
    pendingApplicationsCount: submittedRequests.filter((r) => r.status === "SUBMITTED").length,
    todayIST: todayKey,
  };

  return { rows, submittedRequests, summary };
}

export interface DispatchReminderResult {
  subscriptionId: string;
  memberId: string | null;
  memberName: string;
  cycleEndDate: string;
  triggerType: "AUTO_7_DAY" | "MANUAL";
  skippedDuplicate: boolean;
  memberResult: {
    email: string | null;
    status: string;
    messageId?: string;
    error?: string;
  };
  sponsorResult: {
    email: string | null;
    status: string;
    messageId?: string;
    error?: string;
  };
}

/**
 * Dispatches renewal reminder emails (Member + Sponsor independently) using the shared
 * email template (`MEMBERSHIP_EXPIRY_REMINDER`).
 *
 * - Enforces atomic per-cycle idempotency (`autoCycleKey`) for AUTO_7_DAY runs.
 * - Never blocks MANUAL reminders just because AUTO_7_DAY already ran.
 * - Isolates failures across Member vs Sponsor recipients cleanly.
 */
export async function sendRenewalReminderForSubscription(params: {
  subscriptionId: string;
  triggerType: "AUTO_7_DAY" | "MANUAL";
  triggeredById?: string | null;
  now?: Date;
  dbClient?: any;
  emailSender?: EmailSenderFn;
}): Promise<DispatchReminderResult> {
  const database = params.dbClient || db;
  const sender: EmailSenderFn = params.emailSender || ((req) => emailService.send(req));
  const now = params.now || new Date();
  const todayKey = getISTTodayDateKey(now);
  const config = getEmailConfig();

  const sub = await database.subscription.findUnique({
    where: { id: params.subscriptionId },
    include: {
      carePlan: { select: { name: true } },
      plan: { select: { name: true } },
      customPlan: { select: { name: true } },
      user: {
        include: {
          memberProfile: {
            include: { sponsor: true },
          },
          subscriptions: true,
          renewalRequests: true,
        },
      },
      renewalReminderLogs: true,
    },
  });

  if (!sub || !sub.user) {
    throw new Error("Subscription record not found.");
  }

  const subStatus = String(sub.status || "").toUpperCase();
  if (IGNORED_SUB_STATUSES.has(subStatus)) {
    throw new Error(`Subscription is ${subStatus} and ineligible for renewal reminders.`);
  }

  const profile = sub.user.memberProfile;
  const membershipType = resolveMembershipType(sub, profile);
  const { memberName, spouseName } = resolveMemberAndSpouseNames(sub.user, profile, membershipType);
  const cycleEndDate = getSubscriptionCalendarDateKey(sub.endDate) || todayKey;
  const daysRemaining = calculateCalendarDaysRemaining(sub.endDate, todayKey) ?? 0;

  if (params.triggerType === "AUTO_7_DAY") {
    const state = evaluateMemberRenewalState({
      primarySub: sub,
      allSubs: sub.user.subscriptions || [sub],
      renewalRequests: sub.user.renewalRequests || [],
      reminderLogs: sub.renewalReminderLogs || [],
      todayKey,
    });
    if (!ACTIVE_SUB_STATUSES.has(subStatus) || state.hasCompletedRenewal || daysRemaining !== 7) {
      throw new Error("Subscription is not eligible for automated 7-day reminder.");
    }
  }

  const memberEmailRaw = (sub.user.email || profile?.email || "").trim();
  const sponsorEmailRaw = (profile?.sponsor?.email || "").trim();
  const memberEmail = isValidEmail(memberEmailRaw) ? memberEmailRaw : null;
  const sponsorEmail = isValidEmail(sponsorEmailRaw) ? sponsorEmailRaw : null;

  const sponsorName = profile?.sponsor
    ? formatFullNameWithSalutation({
      salutation: profile.sponsor.salutation,
      firstName: profile.sponsor.firstName,
      lastName: profile.sponsor.lastName,
      fallbackName: profile.sponsor.fullName,
    })
    : undefined;

  const planName = getSubscriptionPlanName(sub);
  const expiryDateDisplay = formatCalendarDate(cycleEndDate, "short");
  const renewUrl = `${config.appBaseUrl}/dashboard/renew`;

  const sendRole = async (role: "MEMBER" | "SPONSOR", recipientEmail: string | null, recipientName?: string) => {
    const autoCycleKey =
      params.triggerType === "AUTO_7_DAY"
        ? `AUTO_7_DAY:${sub.id}:${cycleEndDate}:${role}`
        : null;

    // 1. Atomic idempotency check for AUTO_7_DAY
    if (autoCycleKey) {
      const existing = await database.renewalReminderLog.findUnique({
        where: { autoCycleKey },
      });
      if (existing) {
        logger.info("Automated 7-day renewal reminder already processed for cycle", {
          subscriptionId: sub.id,
          cycleEndDate,
          recipientRole: role,
          existingStatus: existing.status,
        });
        return {
          skippedDuplicate: true,
          email: existing.recipientEmail || recipientEmail,
          status: existing.status,
          messageId: existing.providerMessageId || undefined,
          error: existing.error || undefined,
        };
      }
    }

    // 2. Missing email handling
    if (!recipientEmail) {
      let logRow: any;
      try {
        logRow = await database.renewalReminderLog.create({
          data: {
            subscriptionId: sub.id,
            userId: sub.userId,
            triggerType: params.triggerType,
            recipientRole: role,
            recipientEmail: null,
            cycleEndDate,
            autoCycleKey,
            status: "SKIPPED_MISSING_EMAIL",
            providerName: config.provider,
            error: `No registered email address on file for ${role.toLowerCase()}.`,
            triggeredById: params.triggeredById || null,
          },
        });
      } catch (err: any) {
        if (err?.code === "P2002" && autoCycleKey) {
          return { skippedDuplicate: true, email: null, status: "SKIPPED_MISSING_EMAIL" };
        }
        throw err;
      }

      logger.warn("Renewal reminder skipped due to missing email", {
        subscriptionId: sub.id,
        memberId: profile?.memberId || null,
        recipientRole: role,
        triggerType: params.triggerType,
      });

      return {
        skippedDuplicate: false,
        email: null,
        status: logRow.status,
        error: logRow.error || undefined,
      };
    }

    // 3. Create PENDING log row before dispatching email (acquires atomic lock for AUTO_7_DAY)
    let logRecord: any;
    try {
      logRecord = await database.renewalReminderLog.create({
        data: {
          subscriptionId: sub.id,
          userId: sub.userId,
          triggerType: params.triggerType,
          recipientRole: role,
          recipientEmail,
          cycleEndDate,
          autoCycleKey,
          status: "PENDING",
          providerName: config.provider,
          triggeredById: params.triggeredById || null,
        },
      });
    } catch (err: any) {
      if (err?.code === "P2002" && autoCycleKey) {
        return {
          skippedDuplicate: true,
          email: recipientEmail,
          status: "DUPLICATE_PREVENTED",
        };
      }
      throw err;
    }

    // 4. Render email via shared template and dispatch
    try {
      const template = await templateService.getTemplateContent("MEMBERSHIP_EXPIRY_REMINDER", {
        recipientName: recipientName || memberName,
        recipientRole: role,
        memberName,
        spouseName,
        memberId: profile?.memberId || null,
        planName: `${planName} (${formatVariantType(sub.variantType) || membershipType})`,
        membershipType,
        expiryDate: expiryDateDisplay,
        daysRemaining,
        renewUrl,
      });

      const sendRes = await sender({
        to: recipientEmail,
        subject: template.subject,
        html: template.html,
        text: template.text,
      });

      const sentTimestamp = sendRes.success ? new Date() : null;
      await database.renewalReminderLog.update({
        where: { id: logRecord.id },
        data: {
          status: sendRes.success ? "SENT" : "FAILED",
          providerName: config.provider,
          providerMessageId: sendRes.messageId || null,
          providerResponse: JSON.stringify({
            success: sendRes.success,
            providerConfigured: sendRes.providerConfigured,
            messageId: sendRes.messageId || null,
            subject: template.subject,
          }),
          error: sendRes.success ? null : sendRes.error || "Email provider failed to send.",
          sentAt: sentTimestamp,
        },
      });

      if (sendRes.success) {
        logger.info("Renewal reminder sent", {
          subscriptionId: sub.id,
          memberId: profile?.memberId || null,
          triggerType: params.triggerType,
          recipientRole: role,
          recipientEmail,
          messageId: sendRes.messageId,
        });
      } else {
        logger.error("Renewal reminder delivery failed", {
          subscriptionId: sub.id,
          memberId: profile?.memberId || null,
          triggerType: params.triggerType,
          recipientRole: role,
          recipientEmail,
          error: sendRes.error,
        });
      }

      return {
        skippedDuplicate: false,
        email: recipientEmail,
        status: sendRes.success ? "SENT" : "FAILED",
        messageId: sendRes.messageId,
        error: sendRes.error,
      };
    } catch (sendErr: any) {
      await database.renewalReminderLog.update({
        where: { id: logRecord.id },
        data: {
          status: "FAILED",
          error: sendErr?.message || "Unexpected email dispatch error",
        },
      });
      logger.error("Renewal reminder exception", {
        subscriptionId: sub.id,
        recipientRole: role,
        recipientEmail,
        error: sendErr?.message,
      });
      return {
        skippedDuplicate: false,
        email: recipientEmail,
        status: "FAILED",
        error: sendErr?.message || "Unexpected email dispatch error",
      };
    }
  };

  // Send independently to Member and Sponsor.
  // If both share the exact same email address, deliver once and link Sponsor outcome cleanly to avoid duplicate inbox spam.
  const memberRes = await sendRole("MEMBER", memberEmail, memberName);

  const shareSameEmail =
    Boolean(memberEmail && sponsorEmail && memberEmail.toLowerCase() === sponsorEmail.toLowerCase());

  let sponsorRes: {
    skippedDuplicate: boolean;
    email: string | null;
    status: string;
    messageId?: string;
    error?: string;
  };

  if (shareSameEmail && sponsorEmail) {
    const autoCycleKey =
      params.triggerType === "AUTO_7_DAY"
        ? `AUTO_7_DAY:${sub.id}:${cycleEndDate}:SPONSOR`
        : null;

    if (memberRes.skippedDuplicate) {
      sponsorRes = {
        skippedDuplicate: true,
        email: sponsorEmail,
        status: memberRes.status,
        messageId: memberRes.messageId,
        error: memberRes.error,
      };
    } else {
      try {
        await database.renewalReminderLog.create({
          data: {
            subscriptionId: sub.id,
            userId: sub.userId,
            triggerType: params.triggerType,
            recipientRole: "SPONSOR",
            recipientEmail: sponsorEmail,
            cycleEndDate,
            autoCycleKey,
            status: memberRes.status === "SENT" ? "SENT" : "FAILED",
            providerName: config.provider,
            providerMessageId: memberRes.messageId || null,
            providerResponse: JSON.stringify({
              consolidatedWithMember: true,
              messageId: memberRes.messageId || null,
            }),
            error: memberRes.error || null,
            triggeredById: params.triggeredById || null,
            sentAt: memberRes.status === "SENT" ? new Date() : null,
          },
        });
      } catch (err: any) {
        if (!(err?.code === "P2002" && autoCycleKey)) throw err;
      }
      sponsorRes = {
        skippedDuplicate: false,
        email: sponsorEmail,
        status: memberRes.status,
        messageId: memberRes.messageId,
        error: memberRes.error,
      };
    }
  } else {
    sponsorRes = await sendRole("SPONSOR", sponsorEmail, sponsorName);
  }

  return {
    subscriptionId: sub.id,
    memberId: profile?.memberId || null,
    memberName,
    cycleEndDate,
    triggerType: params.triggerType,
    skippedDuplicate: Boolean(memberRes.skippedDuplicate && sponsorRes.skippedDuplicate),
    memberResult: {
      email: memberRes.email,
      status: memberRes.status,
      messageId: memberRes.messageId,
      error: memberRes.error,
    },
    sponsorResult: {
      email: sponsorRes.email,
      status: sponsorRes.status,
      messageId: sponsorRes.messageId,
      error: sponsorRes.error,
    },
  };
}

export interface DailyRenewalJobSummary {
  ranAt: string;
  todayIST: string;
  checkedSubscriptions: number;
  matchedSevenDayCount: number;
  sentCount: number;
  duplicateSkippedCount: number;
  failedCount: number;
  missingEmailCount: number;
  results: DispatchReminderResult[];
}

/**
 * Daily automated 7-day expiry check executed via Vercel Cron (/api/cron/renewal-reminders).
 */
export async function runDailyRenewalReminderJob(options?: {
  now?: Date;
  dbClient?: any;
  emailSender?: EmailSenderFn;
}): Promise<DailyRenewalJobSummary> {
  const database = options?.dbClient || db;
  const now = options?.now || new Date();
  const todayKey = getISTTodayDateKey(now);

  const candidates = await database.subscription.findMany({
    where: {
      status: { in: ["ACTIVE", "EXPIRING"] },
      endDate: { not: null },
      user: {
        status: { notIn: ["ARCHIVED", "DELETED", "INACTIVE", "SUSPENDED"] },
        email: { notIn: EXCLUDED_MEMBER_EMAILS },
      },
    },
    include: {
      user: {
        include: {
          memberProfile: {
            include: { sponsor: true },
          },
          subscriptions: true,
          renewalRequests: true,
        },
      },
      renewalReminderLogs: true,
    },
  });

  const results: DispatchReminderResult[] = [];
  let matchedSevenDayCount = 0;
  let sentCount = 0;
  let duplicateSkippedCount = 0;
  let failedCount = 0;
  let missingEmailCount = 0;

  for (const sub of candidates) {
    const daysRemaining = calculateCalendarDaysRemaining(sub.endDate, todayKey);
    if (daysRemaining !== 7) continue;

    const state = evaluateMemberRenewalState({
      primarySub: sub,
      allSubs: sub.user?.subscriptions || [sub],
      renewalRequests: sub.user?.renewalRequests || [],
      reminderLogs: sub.renewalReminderLogs || [],
      todayKey,
    });

    // Never send reminders for already renewed or cancelled/ineligible memberships
    if (state.hasCompletedRenewal || state.isCanceledOrIneligible) continue;

    matchedSevenDayCount++;

    try {
      const res = await sendRenewalReminderForSubscription({
        subscriptionId: sub.id,
        triggerType: "AUTO_7_DAY",
        now,
        dbClient: database,
        emailSender: options?.emailSender,
      });
      results.push(res);

      if (res.skippedDuplicate) {
        duplicateSkippedCount++;
      } else {
        for (const r of [res.memberResult, res.sponsorResult]) {
          if (r.status === "SENT") sentCount++;
          else if (r.status === "FAILED") failedCount++;
          else if (r.status === "SKIPPED_MISSING_EMAIL") missingEmailCount++;
        }
      }
    } catch (err: any) {
      failedCount++;
      logger.error("Daily renewal reminder failed for subscription", {
        subscriptionId: sub.id,
        error: err?.message,
      });
    }
  }

  logger.info("Daily renewal reminder job completed", {
    todayIST: todayKey,
    checkedSubscriptions: candidates.length,
    matchedSevenDayCount,
    sentCount,
    duplicateSkippedCount,
    failedCount,
    missingEmailCount,
  });

  return {
    ranAt: now.toISOString(),
    todayIST: todayKey,
    checkedSubscriptions: candidates.length,
    matchedSevenDayCount,
    sentCount,
    duplicateSkippedCount,
    failedCount,
    missingEmailCount,
    results,
  };
}
