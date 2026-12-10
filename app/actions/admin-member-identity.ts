"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { AuthorizationService } from "@/lib/services/authorization";
import { RateLimitService } from "@/lib/services/rate-limit";
import { MemberIdentityService } from "@/lib/services/member-identity";
import { isSerialExcludedMember } from "@/lib/constants/members";

async function requireMemberManagePermission() {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }
  const isOwner = session.user.email === "info.sunshineeldercare@gmail.com";
  try {
    await RateLimitService.checkLimit("ADMINISTRATIVE", `user:${session.user.id}`);
  } catch (err: any) {
    if (err?.name === "RateLimitError") {
      throw new Error("Too many administrative requests. Please wait a moment and try again.");
    }
  }
  if (!isOwner) {
    await AuthorizationService.require(session.user.id, "MEMBER_MANAGE", session.user.email);
  }
  return session.user.id;
}

export interface CheckMemberIdentityAvailabilityResult {
  available: boolean;
  normalizedMemberId: string;
  resolvedSerialNumber: number | null;
  error?: string;
  conflictType?: "INVALID_FORMAT" | "MEMBER_ID" | "SERIAL_NUMBER" | "EXCLUDED";
  conflictingMember?: {
    userId: string;
    name: string | null;
    memberId: string | null;
    serialNumber: number | null;
  };
}

export async function checkMemberIdentityAvailabilityCore(
  params: {
    targetUserId: string;
    memberId: string;
    serialNumber?: number | null;
  },
  database: any = db
): Promise<CheckMemberIdentityAvailabilityResult> {
  const normalizedMemberId = MemberIdentityService.normalizeMemberId(params.memberId);

  if (!normalizedMemberId || !MemberIdentityService.isValidAdminMemberId(normalizedMemberId)) {
    return {
      available: false,
      normalizedMemberId,
      resolvedSerialNumber: null,
      conflictType: "INVALID_FORMAT",
      error: "Enter a valid Member ID (4 to 32 alphanumeric characters, e.g. SECS1027GIBA).",
    };
  }

  const targetUser = await database.user.findUnique({
    where: { id: params.targetUserId },
    select: {
      id: true,
      name: true,
      email: true,
      memberProfile: {
        select: {
          id: true,
          memberId: true,
          serialNumber: true,
        },
      },
    },
  });

  if (!targetUser) {
    return {
      available: false,
      normalizedMemberId,
      resolvedSerialNumber: null,
      conflictType: "INVALID_FORMAT",
      error: "Member account not found.",
    };
  }

  const excluded = isSerialExcludedMember(targetUser);
  if (excluded) {
    return {
      available: false,
      normalizedMemberId,
      resolvedSerialNumber: null,
      conflictType: "EXCLUDED",
      error: "Excluded test and internal accounts cannot be reassigned a genuine Member ID or Serial No.",
    };
  }

  let resolvedSerial: number | null;
  if (params.serialNumber !== undefined) {
    if (
      params.serialNumber !== null &&
      (!Number.isInteger(params.serialNumber) || params.serialNumber < 1)
    ) {
      return {
        available: false,
        normalizedMemberId,
        resolvedSerialNumber: null,
        conflictType: "INVALID_FORMAT",
        error: "Serial No. must be a positive whole number (1 or higher).",
      };
    }
    resolvedSerial = params.serialNumber;
  } else {
    const extracted = MemberIdentityService.extractSerialFromMemberId(normalizedMemberId);
    resolvedSerial =
      extracted !== null ? extracted : (targetUser.memberProfile?.serialNumber ?? null);
  }

  // Fetch all profiles to verify exact + slash/case-normalized MID uniqueness and Serial No. uniqueness
  const allProfiles = await database.memberProfile.findMany({
    select: {
      id: true,
      userId: true,
      memberId: true,
      serialNumber: true,
      user: {
        select: {
          name: true,
          email: true,
          status: true,
        },
      },
    },
  });

  for (const p of allProfiles) {
    if (p.userId === targetUser.id) continue;

    if (p.memberId && MemberIdentityService.normalizeMemberId(p.memberId) === normalizedMemberId) {
      return {
        available: false,
        normalizedMemberId,
        resolvedSerialNumber: resolvedSerial,
        conflictType: "MEMBER_ID",
        error: "This Member ID already exists. Please choose another ID.",
        conflictingMember: {
          userId: p.userId,
          name: p.user?.name || null,
          memberId: p.memberId,
          serialNumber: p.serialNumber ?? MemberIdentityService.extractSerialFromMemberId(p.memberId),
        },
      };
    }

    const otherExcluded = p.user ? isSerialExcludedMember(p.user) : false;
    const otherInactive = p.user?.status === "ARCHIVED" || p.user?.status === "DELETED";
    const otherSerial =
      typeof p.serialNumber === "number" && p.serialNumber >= 1
        ? p.serialNumber
        : (!otherExcluded && !otherInactive
            ? MemberIdentityService.extractSerialFromMemberId(p.memberId)
            : null);

    if (resolvedSerial !== null && otherSerial === resolvedSerial) {
      return {
        available: false,
        normalizedMemberId,
        resolvedSerialNumber: resolvedSerial,
        conflictType: "SERIAL_NUMBER",
        error: `Serial No. ${resolvedSerial} is already assigned to another member (${p.memberId || p.user?.name || p.userId}).`,
        conflictingMember: {
          userId: p.userId,
          name: p.user?.name || null,
          memberId: p.memberId,
          serialNumber: otherSerial,
        },
      };
    }
  }

  return {
    available: true,
    normalizedMemberId,
    resolvedSerialNumber: resolvedSerial,
  };
}

export async function checkMemberIdentityAvailability(params: {
  targetUserId: string;
  memberId: string;
  serialNumber?: number | null;
}) {
  await requireMemberManagePermission();
  return checkMemberIdentityAvailabilityCore(params, db);
}

export interface ReassignMemberIdentityInput {
  targetUserId: string;
  newMemberId: string;
  newSerialNumber?: number | null;
  reason?: string | null;
}

export interface ReassignMemberIdentityResult {
  success: boolean;
  error?: string;
  userId?: string;
  previousMemberId?: string | null;
  newMemberId?: string;
  previousSerialNumber?: number | null;
  newSerialNumber?: number | null;
  referencesUpdated?: {
    emergencyIncidents: number;
    memberComplaints: number;
    monthlyCareHoursItems: number;
  };
}

export async function adminReassignMemberIdentityCore(
  input: ReassignMemberIdentityInput,
  actorUserId: string,
  database: any = db
): Promise<ReassignMemberIdentityResult> {
  if (!input.targetUserId) {
    return { success: false, error: "Target member ID is required." };
  }

  const canonicalMid = MemberIdentityService.normalizeMemberId(input.newMemberId);
  if (!canonicalMid || !MemberIdentityService.isValidAdminMemberId(canonicalMid)) {
    return {
      success: false,
      error: "Enter a valid Member ID (4 to 32 alphanumeric characters, e.g. SECS1027GIBA).",
    };
  }

  if (
    input.newSerialNumber !== undefined &&
    input.newSerialNumber !== null &&
    (!Number.isInteger(input.newSerialNumber) || input.newSerialNumber < 1)
  ) {
    return {
      success: false,
      error: "Serial No. must be a positive whole number (1 or higher).",
    };
  }

  try {
    return await database.$transaction(
      async (tx: any) => {
        if (typeof tx.$executeRawUnsafe === "function") {
          await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(94827101)`);
        }

        const targetUser = await tx.user.findUnique({
          where: { id: input.targetUserId },
          select: {
            id: true,
            name: true,
            email: true,
            status: true,
            memberProfile: {
              select: {
                id: true,
                memberId: true,
                serialNumber: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        });

        if (!targetUser) {
          return { success: false, error: "Member not found." };
        }

        if (isSerialExcludedMember(targetUser)) {
          return {
            success: false,
            error: "Excluded test and internal accounts cannot be reassigned a genuine Member ID or Serial No.",
          };
        }

        const existingProfile = targetUser.memberProfile;
        const previousMemberId = existingProfile?.memberId || null;
        const previousSerialNumber =
          existingProfile?.serialNumber ??
          MemberIdentityService.extractSerialFromMemberId(previousMemberId);

        const resolvedSerial =
          input.newSerialNumber !== undefined
            ? input.newSerialNumber
            : (MemberIdentityService.extractSerialFromMemberId(canonicalMid) ?? previousSerialNumber);

        // Enforce uniqueness inside the locked transaction across all MemberProfiles
        const allProfiles = await tx.memberProfile.findMany({
          select: {
            id: true,
            userId: true,
            memberId: true,
            serialNumber: true,
            user: {
              select: {
                name: true,
                email: true,
                status: true,
              },
            },
          },
        });

        let highestGenuineCode = 1001;
        for (const p of allProfiles) {
          if (p.userId === targetUser.id) continue;

          if (p.memberId && MemberIdentityService.normalizeMemberId(p.memberId) === canonicalMid) {
            return {
              success: false,
              error: "This Member ID already exists. Please choose another ID.",
            };
          }

          const otherExcluded = p.user ? isSerialExcludedMember(p.user) : false;
          const otherInactive = p.user?.status === "ARCHIVED" || p.user?.status === "DELETED";
          const otherSerial =
            typeof p.serialNumber === "number" && p.serialNumber >= 1
              ? p.serialNumber
              : (!otherExcluded && !otherInactive
                  ? MemberIdentityService.extractSerialFromMemberId(p.memberId)
                  : null);

          if (resolvedSerial !== null && otherSerial === resolvedSerial) {
            return {
              success: false,
              error: `Serial No. ${resolvedSerial} is already assigned to another member (${p.memberId || p.user?.name || p.userId}). Please choose an available number.`,
            };
          }

          if (!otherExcluded && !otherInactive && otherSerial && otherSerial >= 1) {
            const code = 1000 + otherSerial;
            if (code > highestGenuineCode) highestGenuineCode = code;
          }
        }

        if (resolvedSerial && 1000 + resolvedSerial > highestGenuineCode) {
          highestGenuineCode = 1000 + resolvedSerial;
        }

        // 1. Update or create MemberProfile in-place (never deleting or recreating user account)
        let profileId: string;
        if (existingProfile) {
          profileId = existingProfile.id;
          await tx.memberProfile.update({
            where: { id: profileId },
            data: {
              memberId: canonicalMid,
              serialNumber: resolvedSerial,
            },
          });
        } else {
          const nameParts = (targetUser.name || "Member").trim().split(/\s+/);
          const created = await tx.memberProfile.create({
            data: {
              userId: targetUser.id,
              memberId: canonicalMid,
              serialNumber: resolvedSerial,
              firstName: nameParts[0] || "Member",
              lastName: nameParts.slice(1).join(" ") || "",
              email: targetUser.email || null,
            },
          });
          profileId = created.id;
        }

        // 2. Sync denormalized MID references across application records
        const midMatchWhere = {
          OR: [
            { userId: targetUser.id },
            ...(previousMemberId ? [{ memberId: previousMemberId }] : []),
          ],
        };

        let emergencyIncidents = 0;
        if (tx.emergencyIncident?.updateMany) {
          const eiRes = await tx.emergencyIncident.updateMany({
            where: midMatchWhere,
            data: { memberId: canonicalMid },
          });
          emergencyIncidents = eiRes?.count || 0;
        }

        let memberComplaints = 0;
        if (tx.memberComplaint?.updateMany) {
          const mcRes = await tx.memberComplaint.updateMany({
            where: midMatchWhere,
            data: { memberId: canonicalMid },
          });
          memberComplaints = mcRes?.count || 0;
        }

        let monthlyCareHoursItems = 0;
        if (tx.monthlyCareHoursStatementItem?.findMany && tx.monthlyCareHoursStatementItem?.update) {
          const statementItems = await tx.monthlyCareHoursStatementItem.findMany({
            where: midMatchWhere,
            select: { id: true, reportId: true, memberId: true },
          });
          for (const item of statementItems || []) {
            if (item.memberId === canonicalMid) continue;
            const duplicateInReport = await tx.monthlyCareHoursStatementItem.findFirst?.({
              where: { reportId: item.reportId, memberId: canonicalMid },
              select: { id: true },
            });
            if (!duplicateInReport) {
              await tx.monthlyCareHoursStatementItem.update({
                where: { id: item.id },
                data: { memberId: canonicalMid },
              });
              monthlyCareHoursItems += 1;
            }
          }
        }

        // Purge stale mid-activation tokens tied to profile so half-finished activations restart cleanly with new MID
        if (tx.verificationToken?.deleteMany) {
          await tx.verificationToken.deleteMany({
            where: {
              identifier: {
                in: [`member_act_${profileId}`, `member_act_token_${profileId}`],
              },
            },
          });
        }

        // 3. Keep MemberSequence at or above highest genuine member serial so new online registrations never collide
        if (tx.memberSequence?.findUnique && tx.memberSequence?.upsert) {
          const existingSeq = await tx.memberSequence.findUnique({
            where: { id: "MEMBER_SEQ" },
          });
          const nextFloor = Math.max(existingSeq?.current ?? 1001, highestGenuineCode);
          await tx.memberSequence.upsert({
            where: { id: "MEMBER_SEQ" },
            update: { current: nextFloor },
            create: { id: "MEMBER_SEQ", current: nextFloor },
          });
        }

        // 4. Write audit log for identity & serial reassignment
        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "MEMBER_IDENTITY_REASSIGNED",
            entityType: "USER",
            entityId: targetUser.id,
            metadata: {
              memberName: targetUser.name || targetUser.email,
              previousMemberId,
              newMemberId: canonicalMid,
              previousSerialNumber,
              newSerialNumber: resolvedSerial,
              reason: input.reason?.trim() || null,
              referencesUpdated: {
                emergencyIncidents,
                memberComplaints,
                monthlyCareHoursItems,
              },
              timestamp: new Date().toISOString(),
            },
          },
        });

        return {
          success: true,
          userId: targetUser.id,
          previousMemberId,
          newMemberId: canonicalMid,
          previousSerialNumber,
          newSerialNumber: resolvedSerial,
          referencesUpdated: {
            emergencyIncidents,
            memberComplaints,
            monthlyCareHoursItems,
          },
        };
      },
      { timeout: 10000 }
    );
  } catch (error: any) {
    if (error?.code === "P2002") {
      return {
        success: false,
        error: "This Member ID or Serial No. already exists. Please choose another value.",
      };
    }
    return {
      success: false,
      error: error?.message || "Failed to update Member ID and Serial No.",
    };
  }
}

export async function adminReassignMemberIdentity(input: ReassignMemberIdentityInput) {
  const actorUserId = await requireMemberManagePermission();
  const result = await adminReassignMemberIdentityCore(input, actorUserId, db);
  if (result.success && result.userId) {
    revalidatePath("/admin/members");
    revalidatePath(`/admin/members/${result.userId}`);
    revalidatePath(`/admin/members/${result.userId}/edit`);
    revalidatePath("/admin/renewals");
    revalidatePath("/admin/payments");
    revalidatePath("/admin/emergencyos");
    revalidatePath("/admin/communications");
    revalidatePath("/admin/care/excess-hours");
  }
  return result;
}
