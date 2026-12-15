import { db as defaultDb } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { selectAuthoritativeSubscription } from "@/lib/services/renewal-management";
import {
  formatDateKey,
  parseISTDateTimeToUTC,
} from "@/components/admin/schedule/schedule-date-utils";
import { parseCalendarDateKey, parseCalendarDateToUTC } from "@/lib/utils/calendar-date";
import { RecurringSchedulerService, getSchedulerDb } from "@/lib/services/recurring-scheduler";
import {
  addCalendarDaysToUTC,
  calculateInclusivePauseDays,
  calculateUniqueApprovedPauseDays,
  doDateIntervalsOverlap,
  fromEpochDay,
  getBusinessTodayKey,
  isReturnApproachingOrDue,
  toEpochDay,
} from "./date-utils";
import {
  notifyOutOfStationApproved,
  notifyOutOfStationRejected,
  notifyOutOfStationSubmitted,
  notifyReturnApproaching,
  notifyReturnConfirmed,
  notifyServicesResumed,
  type OosNotificationDeps,
} from "./notifications";

export const OOS_STATUSES = {
  PENDING_APPROVAL: "PENDING_APPROVAL",
  APPROVED_OUT_OF_STATION: "APPROVED_OUT_OF_STATION",
  RETURN_NOTIFIED: "RETURN_NOTIFIED",
  SERVICES_RESUMED: "SERVICES_RESUMED",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const;

export const ELIGIBLE_SUBSCRIPTION_STATUSES_FOR_OOS = new Set([
  "ACTIVE",
  "EXPIRING",
  "SCHEDULED",
]);

async function allocateOosRequestNumber(tx: any): Promise<string> {
  if (tx.outOfStationSequence?.upsert) {
    const seq = await tx.outOfStationSequence.upsert({
      where: { id: "OOS_SEQ" },
      update: { current: { increment: 1 } },
      create: { id: "OOS_SEQ", current: 1001 },
    });
    return `OOS-${seq.current}`;
  }
  return `OOS-${Date.now()}`;
}

async function allocateEscortNumber(tx: any): Promise<string> {
  if (tx.escortSequence?.upsert) {
    const seq = await tx.escortSequence.upsert({
      where: { id: "ESC_SEQ" },
      update: { current: { increment: 1 } },
      create: { id: "ESC_SEQ", current: 1001 },
    });
    return `ESC-${seq.current}`;
  }
  return `ESC-${Date.now()}`;
}

function getEffectiveMemberEmail(user: {
  email?: string | null;
  memberProfile?: { email?: string | null } | null;
} | null | undefined): string | null {
  const email = (user?.email || user?.memberProfile?.email || "").trim().toLowerCase();
  return email || null;
}

function getDisplayMemberName(user: {
  name?: string | null;
  email?: string | null;
  memberProfile?: {
    salutation?: string | null;
    firstName?: string | null;
    lastName?: string | null;
  } | null;
} | null | undefined): string {
  const mp = user?.memberProfile;
  if (mp?.firstName) {
    return [mp.salutation, mp.firstName, mp.lastName].filter(Boolean).join(" ").trim();
  }
  return user?.name || user?.email || "Member";
}

/**
 * Idempotently recalculates a Subscription's effective expiry (`endDate`) from its
 * permanent `originalEndDate` baseline and the merged union of all approved Out-of-Station
 * pause intervals. Overlapping pauses never double-count days, and repeated calls are 100% idempotent.
 */
export async function recalculateSubscriptionValidityInTx(
  tx: any,
  subscriptionId: string
): Promise<{
  originalEndDate: Date | null;
  revisedEndDate: Date | null;
  totalUniqueDays: number;
}> {
  const subscription = await tx.subscription.findUnique({
    where: { id: subscriptionId },
  });

  if (!subscription || !subscription.endDate) {
    return { originalEndDate: null, revisedEndDate: null, totalUniqueDays: 0 };
  }

  const baselineOriginal =
    (subscription.originalEndDate
      ? parseCalendarDateToUTC(subscription.originalEndDate)
      : null) || parseCalendarDateToUTC(subscription.endDate);

  if (!baselineOriginal) {
    return { originalEndDate: null, revisedEndDate: null, totalUniqueDays: 0 };
  }

  const allOosForSub = await tx.outOfStationRequest.findMany({
    where: {
      subscriptionId,
      status: {
        in: [
          OOS_STATUSES.APPROVED_OUT_OF_STATION,
          OOS_STATUSES.RETURN_NOTIFIED,
          OOS_STATUSES.SERVICES_RESUMED,
        ],
      },
    },
    select: {
      id: true,
      approvedDepartureDate: true,
      approvedReturnDate: true,
      status: true,
    },
  });

  const totalUniqueDays = calculateUniqueApprovedPauseDays(allOosForSub);
  const revisedEndDate = addCalendarDaysToUTC(baselineOriginal, totalUniqueDays);

  await tx.subscription.update({
    where: { id: subscriptionId },
    data: {
      originalEndDate: baselineOriginal,
      endDate: revisedEndDate,
    },
  });

  return {
    originalEndDate: baselineOriginal,
    revisedEndDate,
    totalUniqueDays,
  };
}

/**
 * Cancels conflicting unstarted future SCHEDULED visits falling inside [depKey..retKey].
 * Historical attendance, COMPLETED visits, IN_PROGRESS visits, and past dates are never modified.
 */
async function suspendConflictingVisitsInTx(
  tx: any,
  params: {
    userId: string;
    subscriptionId: string | null;
    requestNumber: string;
    depKey: string;
    retKey: string;
  }
): Promise<number> {
  if (!tx.careVisit?.findMany || !tx.careVisit?.update) {
    return 0;
  }

  const windowStart = parseISTDateTimeToUTC(params.depKey, "00:00");
  const windowEnd = parseISTDateTimeToUTC(params.retKey, "23:59");

  const scheduledVisits = await tx.careVisit.findMany({
    where: {
      status: "SCHEDULED",
      actualStart: null,
      scheduledStart: {
        gte: new Date(windowStart.getTime() - 12 * 3600 * 1000),
        lte: new Date(windowEnd.getTime() + 12 * 3600 * 1000),
      },
      OR: [
        ...(params.subscriptionId
          ? [{ careCase: { subscriptionId: params.subscriptionId } }]
          : []),
        { careCase: { elder: { userId: params.userId } } },
      ],
    },
    select: {
      id: true,
      scheduledStart: true,
    },
  });

  const depDay = toEpochDay(params.depKey);
  const retDay = toEpochDay(params.retKey);

  let suspendedCount = 0;
  for (const visit of scheduledVisits || []) {
    const vKey = formatDateKey(visit.scheduledStart);
    const vDay = toEpochDay(vKey);
    if (vDay >= depDay && vDay <= retDay) {
      await tx.careVisit.update({
        where: { id: visit.id },
        data: {
          status: "CANCELLED",
          cancellationReason: `[Suspended - Out of Station ${params.requestNumber}] Member away (${params.depKey} to ${params.retKey})`,
        },
      });
      suspendedCount += 1;
    }
  }

  return suspendedCount;
}

export interface SubmitOutOfStationInput {
  userId: string;
  departureDate: string;
  returnDate: string;
  pickupOrDestination: string;
  travelReason?: string | null;
  emergencyContactWhileAway?: string | null;
  memberRemarks?: string | null;
}

export async function submitOutOfStationRequestCore(
  input: SubmitOutOfStationInput,
  actorUserId: string,
  deps?: OosNotificationDeps & { skipNotifications?: boolean }
): Promise<{
  success: boolean;
  error?: string;
  request?: any;
}> {
  const database = deps?.dbClient || defaultDb;

  const parsedDates = calculateInclusivePauseDays(input.departureDate, input.returnDate);
  if (!parsedDates.valid) {
    return { success: false, error: parsedDates.error };
  }

  if (!input.pickupOrDestination?.trim()) {
    return { success: false, error: "Pickup or destination location information is required." };
  }

  const depUtc = parseCalendarDateToUTC(parsedDates.departureKey)!;
  const retUtc = parseCalendarDateToUTC(parsedDates.returnKey)!;

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const user = await tx.user.findUnique({
        where: { id: input.userId },
        include: {
          memberProfile: true,
          subscriptions: {
            orderBy: { createdAt: "desc" },
            take: 10,
          },
        },
      });

      if (!user || user.status !== "ACTIVE") {
        return { success: false as const, error: "Active member account not found." };
      }

      const authoritativeSub =
        selectAuthoritativeSubscription(user.subscriptions || []) || user.subscriptions?.[0];

      if (!authoritativeSub || !ELIGIBLE_SUBSCRIPTION_STATUSES_FOR_OOS.has(authoritativeSub.status)) {
        return {
          success: false as const,
          error: "An active or expiring membership is required to submit an Out of Station request.",
        };
      }

      // Guard against duplicate overlapping pending/approved OOS requests
      const existingRequests = await tx.outOfStationRequest.findMany({
        where: {
          userId: user.id,
          status: {
            in: [
              OOS_STATUSES.PENDING_APPROVAL,
              OOS_STATUSES.APPROVED_OUT_OF_STATION,
              OOS_STATUSES.RETURN_NOTIFIED,
            ],
          },
        },
        select: {
          id: true,
          requestNumber: true,
          status: true,
          requestedDepartureDate: true,
          requestedReturnDate: true,
          approvedDepartureDate: true,
          approvedReturnDate: true,
        },
      });

      for (const ex of existingRequests || []) {
        const exStart = ex.approvedDepartureDate || ex.requestedDepartureDate;
        const exEnd = ex.approvedReturnDate || ex.requestedReturnDate;
        if (doDateIntervalsOverlap(depUtc, retUtc, exStart, exEnd)) {
          return {
            success: false as const,
            error: `An overlapping Out of Station request (${ex.requestNumber} - ${ex.status.replace(/_/g, " ")}) already exists for these dates.`,
          };
        }
      }

      const requestNumber = await allocateOosRequestNumber(tx);
      const originalExpirySnapshot =
        authoritativeSub.originalEndDate || authoritativeSub.endDate || null;

      const created = await tx.outOfStationRequest.create({
        data: {
          requestNumber,
          userId: user.id,
          memberProfileId: user.memberProfile?.id || null,
          subscriptionId: authoritativeSub.id,
          requestedDepartureDate: depUtc,
          requestedReturnDate: retUtc,
          requestedPauseDays: parsedDates.days,
          pickupOrDestination: input.pickupOrDestination.trim(),
          travelReason: input.travelReason?.trim() || null,
          emergencyContactWhileAway: input.emergencyContactWhileAway?.trim() || null,
          memberRemarks: input.memberRemarks?.trim() || null,
          originalMembershipExpiry: originalExpirySnapshot,
          status: OOS_STATUSES.PENDING_APPROVAL,
          source: "MEMBER_APP",
          creationMode: "MEMBER_SELF",
          createdById: actorUserId,
          createdByName: getDisplayMemberName(user),
        },
      });

      await tx.outOfStationHistory.create({
        data: {
          outOfStationRequestId: created.id,
          actorUserId,
          actorType: actorUserId === user.id ? "MEMBER" : "ADMIN",
          action: "SUBMITTED",
          previousValue: Prisma.JsonNull,
          newValue: {
            requestedDepartureDate: parsedDates.departureKey,
            requestedReturnDate: parsedDates.returnKey,
            requestedPauseDays: parsedDates.days,
            pickupOrDestination: created.pickupOrDestination,
          },
          reason: input.travelReason?.trim() || "Member submitted Out of Station request",
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OOS_REQUEST_SUBMITTED",
          entityType: "OutOfStationRequest",
          entityId: created.id,
          metadata: {
            requestNumber,
            memberUserId: user.id,
            memberId: user.memberProfile?.memberId || null,
            requestedDepartureDate: parsedDates.departureKey,
            requestedReturnDate: parsedDates.returnKey,
            requestedPauseDays: parsedDates.days,
          },
        },
      });

      return {
        success: true as const,
        request: created,
        memberName: getDisplayMemberName(user),
        memberId: user.memberProfile?.memberId || null,
        memberEmail: getEffectiveMemberEmail(user),
      };
    });

    if (!txRes.success) {
      return { success: false, error: txRes.error };
    }

    if (!deps?.skipNotifications) {
      notifyOutOfStationSubmitted(
        {
          requestId: txRes.request.id,
          requestNumber: txRes.request.requestNumber,
          memberName: txRes.memberName,
          memberId: txRes.memberId,
          memberEmail: txRes.memberEmail,
          departureDate: parsedDates.departureKey,
          returnDate: parsedDates.returnKey,
          pauseDays: parsedDates.days,
          pickupOrDestination: txRes.request.pickupOrDestination,
        },
        deps
      ).catch(() => {});
    }

    return { success: true, request: txRes.request };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to submit Out of Station request." };
  }
}

export async function adminModifyOutOfStationDatesCore(
  params: {
    requestId: string;
    departureDate: string;
    returnDate: string;
    adminRemarks?: string | null;
    reason?: string | null;
  },
  actorUserId: string,
  deps?: OosNotificationDeps
): Promise<{ success: boolean; error?: string; request?: any; revisedExpiryDate?: Date | null }> {
  const database = deps?.dbClient || defaultDb;

  const parsed = calculateInclusivePauseDays(params.departureDate, params.returnDate);
  if (!parsed.valid) {
    return { success: false, error: parsed.error };
  }

  const depUtc = parseCalendarDateToUTC(parsed.departureKey)!;
  const retUtc = parseCalendarDateToUTC(parsed.returnKey)!;

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const req = await tx.outOfStationRequest.findUnique({
        where: { id: params.requestId },
      });

      if (!req) {
        return { success: false as const, error: "Out of Station request not found." };
      }

      if (req.status === OOS_STATUSES.REJECTED || req.status === OOS_STATUSES.CANCELLED) {
        return {
          success: false as const,
          error: `Cannot modify dates for a ${req.status.toLowerCase()} request.`,
        };
      }

      const prevSnapshot = {
        requestedDepartureDate: parseCalendarDateKey(req.requestedDepartureDate),
        requestedReturnDate: parseCalendarDateKey(req.requestedReturnDate),
        approvedDepartureDate: parseCalendarDateKey(req.approvedDepartureDate),
        approvedReturnDate: parseCalendarDateKey(req.approvedReturnDate),
        approvedPauseDays: req.approvedPauseDays,
        revisedMembershipExpiry: parseCalendarDateKey(req.revisedMembershipExpiry),
      };

      const isAlreadyApprovedOrBeyond =
        req.status === OOS_STATUSES.APPROVED_OUT_OF_STATION ||
        req.status === OOS_STATUSES.RETURN_NOTIFIED ||
        req.status === OOS_STATUSES.SERVICES_RESUMED;

      const updateData: any = {
        adminRemarks: params.adminRemarks !== undefined ? params.adminRemarks?.trim() || null : req.adminRemarks,
      };

      if (req.status === OOS_STATUSES.PENDING_APPROVAL) {
        updateData.requestedDepartureDate = depUtc;
        updateData.requestedReturnDate = retUtc;
        updateData.requestedPauseDays = parsed.days;
        updateData.approvedDepartureDate = depUtc;
        updateData.approvedReturnDate = retUtc;
        updateData.approvedPauseDays = parsed.days;
      } else {
        updateData.approvedDepartureDate = depUtc;
        updateData.approvedReturnDate = retUtc;
        updateData.approvedPauseDays = parsed.days;
        updateData.extensionDaysApplied = parsed.days;
      }

      await tx.outOfStationRequest.update({
        where: { id: req.id },
        data: updateData,
      });

      let revisedExpiryDate: Date | null = req.revisedMembershipExpiry;
      if (isAlreadyApprovedOrBeyond && req.subscriptionId) {
        const calc = await recalculateSubscriptionValidityInTx(tx, req.subscriptionId);
        revisedExpiryDate = calc.revisedEndDate;
        await tx.outOfStationRequest.update({
          where: { id: req.id },
          data: {
            originalMembershipExpiry: calc.originalEndDate,
            revisedMembershipExpiry: calc.revisedEndDate,
          },
        });

        if (req.status === OOS_STATUSES.APPROVED_OUT_OF_STATION || req.status === OOS_STATUSES.RETURN_NOTIFIED) {
          await suspendConflictingVisitsInTx(tx, {
            userId: req.userId,
            subscriptionId: req.subscriptionId,
            requestNumber: req.requestNumber,
            depKey: parsed.departureKey,
            retKey: parsed.returnKey,
          });
        }
      }

      const finalReq = await tx.outOfStationRequest.findUnique({ where: { id: req.id } });

      await tx.outOfStationHistory.create({
        data: {
          outOfStationRequestId: req.id,
          actorUserId,
          actorType: "ADMIN",
          action: isAlreadyApprovedOrBeyond ? "VALIDITY_RECALCULATED" : "DATES_MODIFIED",
          previousValue: prevSnapshot,
          newValue: {
            departureDate: parsed.departureKey,
            returnDate: parsed.returnKey,
            pauseDays: parsed.days,
            revisedMembershipExpiry: parseCalendarDateKey(revisedExpiryDate),
          },
          reason: params.reason?.trim() || params.adminRemarks?.trim() || "Admin adjusted Out of Station dates",
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OOS_DATES_MODIFIED",
          entityType: "OutOfStationRequest",
          entityId: req.id,
          metadata: {
            requestNumber: req.requestNumber,
            previous: prevSnapshot,
            updated: {
              departureDate: parsed.departureKey,
              returnDate: parsed.returnKey,
              pauseDays: parsed.days,
              revisedMembershipExpiry: parseCalendarDateKey(revisedExpiryDate),
            },
            reason: params.reason?.trim() || null,
          },
        },
      });

      return { success: true as const, request: finalReq, revisedExpiryDate };
    });

    if (!txRes.success) return { success: false, error: txRes.error };

    // If active suspension changed, reconcile outside tx cleanly
    if (
      txRes.request?.status === OOS_STATUSES.APPROVED_OUT_OF_STATION ||
      txRes.request?.status === OOS_STATUSES.RETURN_NOTIFIED
    ) {
      if (txRes.request.memberProfileId && (database === defaultDb || getSchedulerDb() !== defaultDb)) {
        await RecurringSchedulerService.syncRecurringVisitsOnPreferenceChange({
          memberProfileId: txRes.request.memberProfileId,
          actorUserId,
        }).catch(() => {});
      }
    }

    return txRes;
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to modify Out of Station dates." };
  }
}

async function executeOutOfStationApprovalInTx(
  tx: any,
  req: any,
  params: {
    approvedDepartureDate?: string | null;
    approvedReturnDate?: string | null;
    adminRemarks?: string | null;
  },
  actorUserId: string
) {
  if (
    req.status === OOS_STATUSES.REJECTED ||
    req.status === OOS_STATUSES.CANCELLED ||
    req.status === OOS_STATUSES.SERVICES_RESUMED
  ) {
    return {
      success: false as const,
      error: `Cannot approve request in status ${req.status}.`,
    };
  }

  const targetDepInput =
    params.approvedDepartureDate ||
    req.approvedDepartureDate ||
    req.requestedDepartureDate;
  const targetRetInput =
    params.approvedReturnDate ||
    req.approvedReturnDate ||
    req.requestedReturnDate;

  const parsed = calculateInclusivePauseDays(targetDepInput, targetRetInput);
  if (!parsed.valid) {
    return { success: false as const, error: parsed.error };
  }

  const depUtc = parseCalendarDateToUTC(parsed.departureKey)!;
  const retUtc = parseCalendarDateToUTC(parsed.returnKey)!;

  // Idempotency guard: if already approved with identical dates, do not double-extend or emit duplicate history
  const existingDepKey = parseCalendarDateKey(req.approvedDepartureDate);
  const existingRetKey = parseCalendarDateKey(req.approvedReturnDate);
  if (
    req.status === OOS_STATUSES.APPROVED_OUT_OF_STATION &&
    existingDepKey === parsed.departureKey &&
    existingRetKey === parsed.returnKey
  ) {
    const recalc = req.subscriptionId
      ? await recalculateSubscriptionValidityInTx(tx, req.subscriptionId)
      : { originalEndDate: req.originalMembershipExpiry, revisedEndDate: req.revisedMembershipExpiry };

    return {
      success: true as const,
      alreadyApproved: true,
      suspendedVisitsCount: 0,
      request: req,
      originalExpiryDate: recalc.originalEndDate,
      revisedExpiryDate: recalc.revisedEndDate,
      memberName: getDisplayMemberName(req.user),
      memberId: req.user?.memberProfile?.memberId || null,
      memberEmail: getEffectiveMemberEmail(req.user),
      approvalVersionKey: `${parsed.departureKey}:${parsed.returnKey}`,
    };
  }

  const prevStatus = req.status;
  await tx.outOfStationRequest.update({
    where: { id: req.id },
    data: {
      status: OOS_STATUSES.APPROVED_OUT_OF_STATION,
      approvedDepartureDate: depUtc,
      approvedReturnDate: retUtc,
      approvedPauseDays: parsed.days,
      extensionDaysApplied: parsed.days,
      adminRemarks:
        params.adminRemarks !== undefined
          ? params.adminRemarks?.trim() || null
          : req.adminRemarks,
      approvedById: actorUserId,
      approvedAt: req.approvedAt || new Date(),
    },
  });

  // Idempotent membership validity recalculation
  let originalExpiryDate: Date | null = req.subscription?.originalEndDate || req.subscription?.endDate || null;
  let revisedExpiryDate: Date | null = req.subscription?.endDate || null;

  if (req.subscriptionId) {
    const calc = await recalculateSubscriptionValidityInTx(tx, req.subscriptionId);
    originalExpiryDate = calc.originalEndDate;
    revisedExpiryDate = calc.revisedEndDate;

    await tx.outOfStationRequest.update({
      where: { id: req.id },
      data: {
        originalMembershipExpiry: originalExpiryDate,
        revisedMembershipExpiry: revisedExpiryDate,
      },
    });
  }

  // Suspend conflicting future SCHEDULED CareVisits without altering historical attendance/invoices/payments
  const suspendedVisitsCount = await suspendConflictingVisitsInTx(tx, {
    userId: req.userId,
    subscriptionId: req.subscriptionId || null,
    requestNumber: req.requestNumber,
    depKey: parsed.departureKey,
    retKey: parsed.returnKey,
  });

  const updatedReq = await tx.outOfStationRequest.findUnique({ where: { id: req.id } });

  await tx.outOfStationHistory.create({
    data: {
      outOfStationRequestId: req.id,
      actorUserId,
      actorType: "ADMIN",
      action: prevStatus === OOS_STATUSES.APPROVED_OUT_OF_STATION ? "VALIDITY_RECALCULATED" : "APPROVED",
      previousValue: {
        status: prevStatus,
        approvedDepartureDate: existingDepKey,
        approvedReturnDate: existingRetKey,
        originalMembershipExpiry: parseCalendarDateKey(originalExpiryDate),
      },
      newValue: {
        status: OOS_STATUSES.APPROVED_OUT_OF_STATION,
        approvedDepartureDate: parsed.departureKey,
        approvedReturnDate: parsed.returnKey,
        approvedPauseDays: parsed.days,
        revisedMembershipExpiry: parseCalendarDateKey(revisedExpiryDate),
        suspendedVisitsCount,
      },
      reason: params.adminRemarks?.trim() || "Approved by admin",
    },
  });

  await tx.auditLog.create({
    data: {
      actorUserId,
      action: "OOS_REQUEST_APPROVED",
      entityType: "OutOfStationRequest",
      entityId: req.id,
      metadata: {
        requestNumber: req.requestNumber,
        memberUserId: req.userId,
        memberId: req.user?.memberProfile?.memberId || null,
        approvedDepartureDate: parsed.departureKey,
        approvedReturnDate: parsed.returnKey,
        approvedPauseDays: parsed.days,
        originalMembershipExpiry: parseCalendarDateKey(originalExpiryDate),
        revisedMembershipExpiry: parseCalendarDateKey(revisedExpiryDate),
        suspendedVisitsCount,
      },
    },
  });

  return {
    success: true as const,
    alreadyApproved: false,
    suspendedVisitsCount,
    request: updatedReq,
    originalExpiryDate,
    revisedExpiryDate,
    memberName: getDisplayMemberName(req.user),
    memberId: req.user?.memberProfile?.memberId || null,
    memberEmail: getEffectiveMemberEmail(req.user),
    approvalVersionKey: `${parsed.departureKey}:${parsed.returnKey}`,
  };
}

export async function adminApproveOutOfStationRequestCore(
  params: {
    requestId: string;
    approvedDepartureDate?: string | null;
    approvedReturnDate?: string | null;
    adminRemarks?: string | null;
  },
  actorUserId: string,
  deps?: OosNotificationDeps & { skipNotifications?: boolean }
): Promise<{
  success: boolean;
  error?: string;
  alreadyApproved?: boolean;
  suspendedVisitsCount?: number;
  request?: any;
  originalExpiryDate?: Date | null;
  revisedExpiryDate?: Date | null;
}> {
  const database = deps?.dbClient || defaultDb;

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const req = await tx.outOfStationRequest.findUnique({
        where: { id: params.requestId },
        include: {
          user: {
            include: { memberProfile: true },
          },
          subscription: true,
        },
      });

      if (!req) {
        return { success: false as const, error: "Out of Station request not found." };
      }

      return executeOutOfStationApprovalInTx(tx, req, params, actorUserId);
    });

    if (!txRes.success) {
      return { success: false, error: txRes.error };
    }

    if (!deps?.skipNotifications && !txRes.alreadyApproved) {
      notifyOutOfStationApproved(
        {
          requestId: txRes.request.id,
          requestNumber: txRes.request.requestNumber,
          memberName: txRes.memberName,
          memberId: txRes.memberId,
          memberEmail: txRes.memberEmail,
          approvedDepartureDate: txRes.request.approvedDepartureDate,
          approvedReturnDate: txRes.request.approvedReturnDate,
          approvedPauseDays: txRes.request.approvedPauseDays,
          originalExpiryDate: txRes.originalExpiryDate,
          revisedExpiryDate: txRes.revisedExpiryDate,
          approvalVersionKey: txRes.approvalVersionKey,
        },
        deps
      ).catch(() => {});
    }

    return {
      success: true,
      alreadyApproved: txRes.alreadyApproved,
      suspendedVisitsCount: txRes.suspendedVisitsCount,
      request: txRes.request,
      originalExpiryDate: txRes.originalExpiryDate,
      revisedExpiryDate: txRes.revisedExpiryDate,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to approve Out of Station request." };
  }
}

export async function adminRejectOutOfStationRequestCore(
  params: {
    requestId: string;
    rejectionReason: string;
    adminRemarks?: string | null;
  },
  actorUserId: string,
  deps?: OosNotificationDeps & { skipNotifications?: boolean }
): Promise<{ success: boolean; error?: string; request?: any }> {
  const database = deps?.dbClient || defaultDb;

  if (!params.rejectionReason?.trim()) {
    return { success: false, error: "Rejection reason is mandatory." };
  }

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const req = await tx.outOfStationRequest.findUnique({
        where: { id: params.requestId },
        include: { user: { include: { memberProfile: true } } },
      });

      if (!req) {
        return { success: false as const, error: "Out of Station request not found." };
      }

      if (req.status !== OOS_STATUSES.PENDING_APPROVAL) {
        return {
          success: false as const,
          error: `Only pending requests can be rejected (current status: ${req.status}).`,
        };
      }

      const updated = await tx.outOfStationRequest.update({
        where: { id: req.id },
        data: {
          status: OOS_STATUSES.REJECTED,
          rejectionReason: params.rejectionReason.trim(),
          adminRemarks: params.adminRemarks?.trim() || req.adminRemarks,
          rejectedById: actorUserId,
          rejectedAt: new Date(),
        },
      });

      await tx.outOfStationHistory.create({
        data: {
          outOfStationRequestId: req.id,
          actorUserId,
          actorType: "ADMIN",
          action: "REJECTED",
          previousValue: { status: req.status },
          newValue: { status: OOS_STATUSES.REJECTED, rejectionReason: params.rejectionReason.trim() },
          reason: params.rejectionReason.trim(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OOS_REQUEST_REJECTED",
          entityType: "OutOfStationRequest",
          entityId: req.id,
          metadata: {
            requestNumber: req.requestNumber,
            memberUserId: req.userId,
            rejectionReason: params.rejectionReason.trim(),
          },
        },
      });

      return {
        success: true as const,
        request: updated,
        memberName: getDisplayMemberName(req.user),
        memberEmail: getEffectiveMemberEmail(req.user),
      };
    });

    if (!txRes.success) return { success: false, error: txRes.error };

    if (!deps?.skipNotifications) {
      notifyOutOfStationRejected(
        {
          requestId: txRes.request.id,
          requestNumber: txRes.request.requestNumber,
          memberName: txRes.memberName,
          memberEmail: txRes.memberEmail,
          rejectionReason: params.rejectionReason.trim(),
        },
        deps
      ).catch(() => {});
    }

    return { success: true, request: txRes.request };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to reject request." };
  }
}

export async function adminCancelOutOfStationRequestCore(
  params: {
    requestId: string;
    cancellationReason?: string | null;
  },
  actorUserId: string,
  deps?: OosNotificationDeps
): Promise<{ success: boolean; error?: string; request?: any; revisedExpiryDate?: Date | null }> {
  const database = deps?.dbClient || defaultDb;

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const req = await tx.outOfStationRequest.findUnique({
        where: { id: params.requestId },
      });

      if (!req) {
        return { success: false as const, error: "Out of Station request not found." };
      }

      if (req.status === OOS_STATUSES.CANCELLED || req.status === OOS_STATUSES.REJECTED) {
        return { success: false as const, error: `Request is already ${req.status}.` };
      }

      const prevStatus = req.status;
      const reason = params.cancellationReason?.trim() || "Cancelled by administrator";

      await tx.outOfStationRequest.update({
        where: { id: req.id },
        data: {
          status: OOS_STATUSES.CANCELLED,
          cancellationReason: reason,
          cancelledById: actorUserId,
          cancelledAt: new Date(),
        },
      });

      let revisedExpiryDate: Date | null = req.revisedMembershipExpiry;
      if (req.subscriptionId) {
        const calc = await recalculateSubscriptionValidityInTx(tx, req.subscriptionId);
        revisedExpiryDate = calc.revisedEndDate;
      }

      const updated = await tx.outOfStationRequest.findUnique({ where: { id: req.id } });

      await tx.outOfStationHistory.create({
        data: {
          outOfStationRequestId: req.id,
          actorUserId,
          actorType: "ADMIN",
          action: "CANCELLED",
          previousValue: {
            status: prevStatus,
            revisedMembershipExpiry: parseCalendarDateKey(req.revisedMembershipExpiry),
          },
          newValue: {
            status: OOS_STATUSES.CANCELLED,
            revisedMembershipExpiry: parseCalendarDateKey(revisedExpiryDate),
          },
          reason,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OOS_REQUEST_CANCELLED",
          entityType: "OutOfStationRequest",
          entityId: req.id,
          metadata: {
            requestNumber: req.requestNumber,
            previousStatus: prevStatus,
            revisedMembershipExpiry: parseCalendarDateKey(revisedExpiryDate),
            reason,
          },
        },
      });

      return { success: true as const, request: updated, revisedExpiryDate, prevStatus };
    });

    if (!txRes.success) return { success: false, error: txRes.error };

    // Reactivate routine visits if cancelling an active suspension
    if (
      (txRes.prevStatus === OOS_STATUSES.APPROVED_OUT_OF_STATION ||
        txRes.prevStatus === OOS_STATUSES.RETURN_NOTIFIED) &&
      txRes.request?.memberProfileId &&
      (database === defaultDb || getSchedulerDb() !== defaultDb)
    ) {
      await RecurringSchedulerService.syncRecurringVisitsOnPreferenceChange({
        memberProfileId: txRes.request.memberProfileId,
        actorUserId,
      }).catch(() => {});
    }

    return {
      success: true,
      request: txRes.request,
      revisedExpiryDate: txRes.revisedExpiryDate,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to cancel request." };
  }
}

export interface ConfirmReturnWithOptionalEscortInput {
  requestId: string;
  userId: string;
  actualReturnDate: string;
  requestImmediateResumption?: boolean;
  returnInstructions?: string | null;
  escort?: {
    arrivalDate?: string;
    arrivalTime: string;
    pickupLocation: string;
    travelDetails?: string | null;
    destinationAddress?: string | null;
    accompanyingPersons?: number;
    luggageAssistance?: boolean;
    mobilityAssistance?: boolean;
    specialInstructions?: string | null;
    emergencyContactNumber?: string | null;
  } | null;
}

export async function memberConfirmReturnCore(
  input: ConfirmReturnWithOptionalEscortInput,
  actorUserId: string,
  deps?: OosNotificationDeps & { skipNotifications?: boolean }
): Promise<{ success: boolean; error?: string; request?: any; escortRequest?: any }> {
  const database = deps?.dbClient || defaultDb;

  const returnKey = parseCalendarDateKey(input.actualReturnDate);
  if (!returnKey) {
    return { success: false, error: "Please enter a valid actual return date." };
  }
  const actualReturnUtc = parseCalendarDateToUTC(returnKey)!;

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const req = await tx.outOfStationRequest.findUnique({
        where: { id: input.requestId },
        include: {
          user: {
            include: { memberProfile: true },
          },
        },
      });

      if (!req || req.userId !== input.userId) {
        return { success: false as const, error: "Out of Station request not found." };
      }

      if (
        req.status !== OOS_STATUSES.APPROVED_OUT_OF_STATION &&
        req.status !== OOS_STATUSES.RETURN_NOTIFIED
      ) {
        return {
          success: false as const,
          error: `Return notification is only valid for active Out of Station requests (current status: ${req.status}).`,
        };
      }

      const updated = await tx.outOfStationRequest.update({
        where: { id: req.id },
        data: {
          status: OOS_STATUSES.RETURN_NOTIFIED,
          actualReturnDate: actualReturnUtc,
          returnNotifiedAt: new Date(),
          returnInstructions: input.returnInstructions?.trim() || null,
          requestedEscortOnReturn: Boolean(input.escort),
        },
      });

      let escortCreated: any = null;
      if (input.escort) {
        if (!input.escort.pickupLocation?.trim() || !input.escort.arrivalTime?.trim()) {
          throw new Error("Pickup location and arrival time are required for Home Escort requests.");
        }
        const escortArrivalKey =
          parseCalendarDateKey(input.escort.arrivalDate || returnKey) || returnKey;
        const escortArrivalUtc = parseCalendarDateToUTC(escortArrivalKey)!;
        const escortNumber = await allocateEscortNumber(tx);
        const destAddress =
          input.escort.destinationAddress?.trim() ||
          req.user?.memberProfile?.serviceAddress ||
          "Registered Residence Address";
        const emergencyContact =
          input.escort.emergencyContactNumber?.trim() ||
          req.emergencyContactWhileAway ||
          req.user?.memberProfile?.mobileNumber ||
          "";

        if (!emergencyContact) {
          throw new Error("Emergency contact number is required for Home Escort requests.");
        }

        escortCreated = await tx.escortRequest.create({
          data: {
            escortNumber,
            outOfStationRequestId: req.id,
            userId: req.userId,
            memberProfileId: req.memberProfileId,
            subscriptionId: req.subscriptionId,
            arrivalDate: escortArrivalUtc,
            arrivalTime: input.escort.arrivalTime.trim(),
            pickupLocation: input.escort.pickupLocation.trim(),
            travelDetails: input.escort.travelDetails?.trim() || null,
            destinationAddress: destAddress,
            accompanyingPersons: Number(input.escort.accompanyingPersons) || 0,
            luggageAssistance: Boolean(input.escort.luggageAssistance),
            mobilityAssistance: Boolean(input.escort.mobilityAssistance),
            specialInstructions: input.escort.specialInstructions?.trim() || null,
            emergencyContactNumber: emergencyContact,
            status: "PENDING_APPROVAL",
            chargeStatus: "NOT_QUOTED",
          },
        });
      }

      await tx.outOfStationHistory.create({
        data: {
          outOfStationRequestId: req.id,
          actorUserId,
          actorType: "MEMBER",
          action: "RETURN_NOTIFIED",
          previousValue: { status: req.status },
          newValue: {
            status: OOS_STATUSES.RETURN_NOTIFIED,
            actualReturnDate: returnKey,
            requestedEscortOnReturn: Boolean(input.escort),
            escortNumber: escortCreated?.escortNumber || null,
          },
          reason: input.returnInstructions?.trim() || "Member confirmed return",
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OOS_RETURN_NOTIFIED",
          entityType: "OutOfStationRequest",
          entityId: req.id,
          metadata: {
            requestNumber: req.requestNumber,
            actualReturnDate: returnKey,
            escortNumber: escortCreated?.escortNumber || null,
          },
        },
      });

      return {
        success: true as const,
        request: updated,
        escortRequest: escortCreated,
        memberName: getDisplayMemberName(req.user),
        memberId: req.user?.memberProfile?.memberId || null,
        memberEmail: getEffectiveMemberEmail(req.user),
      };
    });

    if (!txRes.success) return { success: false, error: txRes.error };

    if (!deps?.skipNotifications) {
      notifyReturnConfirmed(
        {
          requestId: txRes.request.id,
          requestNumber: txRes.request.requestNumber,
          memberName: txRes.memberName,
          memberId: txRes.memberId,
          memberEmail: txRes.memberEmail,
          actualReturnDate: returnKey,
          requestedEscort: Boolean(txRes.escortRequest),
          returnInstructions: input.returnInstructions,
        },
        deps
      ).catch(() => {});
    }

    return {
      success: true,
      request: txRes.request,
      escortRequest: txRes.escortRequest,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to confirm return." };
  }
}

export async function adminApproveServiceResumptionCore(
  params: {
    requestId: string;
    actualReturnDate?: string | null;
    adjustedPauseReturnDate?: string | null;
    adminRemarks?: string | null;
  },
  actorUserId: string,
  deps?: OosNotificationDeps & { skipNotifications?: boolean }
): Promise<{
  success: boolean;
  error?: string;
  request?: any;
  revisedExpiryDate?: Date | null;
  reactivatedVisitsCount?: number;
}> {
  const database = deps?.dbClient || defaultDb;

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const req = await tx.outOfStationRequest.findUnique({
        where: { id: params.requestId },
        include: {
          user: { include: { memberProfile: true } },
        },
      });

      if (!req) {
        return { success: false as const, error: "Out of Station request not found." };
      }

      if (
        req.status !== OOS_STATUSES.APPROVED_OUT_OF_STATION &&
        req.status !== OOS_STATUSES.RETURN_NOTIFIED
      ) {
        return {
          success: false as const,
          error: `Request cannot be resumed from status ${req.status}.`,
        };
      }

      const prevSnapshot = {
        status: req.status,
        approvedReturnDate: parseCalendarDateKey(req.approvedReturnDate),
        approvedPauseDays: req.approvedPauseDays,
        revisedMembershipExpiry: parseCalendarDateKey(req.revisedMembershipExpiry),
      };

      const resolvedActualReturnKey =
        parseCalendarDateKey(params.actualReturnDate || req.actualReturnDate || req.approvedReturnDate) ||
        getBusinessTodayKey();
      const resolvedActualReturnUtc = parseCalendarDateToUTC(resolvedActualReturnKey)!;

      let finalApprovedRetUtc = req.approvedReturnDate;
      let finalApprovedDays = req.approvedPauseDays;

      if (params.adjustedPauseReturnDate) {
        const depSource = req.approvedDepartureDate || req.requestedDepartureDate;
        const parsedAdj = calculateInclusivePauseDays(depSource, params.adjustedPauseReturnDate);
        if (!parsedAdj.valid) {
          return { success: false as const, error: parsedAdj.error };
        }
        finalApprovedRetUtc = parseCalendarDateToUTC(parsedAdj.returnKey)!;
        finalApprovedDays = parsedAdj.days;
      }

      await tx.outOfStationRequest.update({
        where: { id: req.id },
        data: {
          status: OOS_STATUSES.SERVICES_RESUMED,
          actualReturnDate: resolvedActualReturnUtc,
          approvedReturnDate: finalApprovedRetUtc,
          approvedPauseDays: finalApprovedDays,
          extensionDaysApplied: finalApprovedDays ?? req.extensionDaysApplied,
          adminRemarks:
            params.adminRemarks !== undefined
              ? params.adminRemarks?.trim() || null
              : req.adminRemarks,
          resumedById: actorUserId,
          resumedAt: new Date(),
        },
      });

      let revisedExpiryDate: Date | null = req.revisedMembershipExpiry;
      let originalExpiryDate: Date | null = req.originalMembershipExpiry;

      if (req.subscriptionId) {
        const calc = await recalculateSubscriptionValidityInTx(tx, req.subscriptionId);
        originalExpiryDate = calc.originalEndDate;
        revisedExpiryDate = calc.revisedEndDate;
        await tx.outOfStationRequest.update({
          where: { id: req.id },
          data: {
            originalMembershipExpiry: originalExpiryDate,
            revisedMembershipExpiry: revisedExpiryDate,
          },
        });
      }

      const updatedReq = await tx.outOfStationRequest.findUnique({ where: { id: req.id } });

      await tx.outOfStationHistory.create({
        data: {
          outOfStationRequestId: req.id,
          actorUserId,
          actorType: "ADMIN",
          action: "RESUMED",
          previousValue: prevSnapshot,
          newValue: {
            status: OOS_STATUSES.SERVICES_RESUMED,
            actualReturnDate: resolvedActualReturnKey,
            approvedReturnDate: parseCalendarDateKey(finalApprovedRetUtc),
            approvedPauseDays: finalApprovedDays,
            revisedMembershipExpiry: parseCalendarDateKey(revisedExpiryDate),
          },
          reason: params.adminRemarks?.trim() || "Admin verified return and resumed regular services",
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OOS_SERVICES_RESUMED",
          entityType: "OutOfStationRequest",
          entityId: req.id,
          metadata: {
            requestNumber: req.requestNumber,
            memberUserId: req.userId,
            actualReturnDate: resolvedActualReturnKey,
            approvedPauseDays: finalApprovedDays,
            revisedMembershipExpiry: parseCalendarDateKey(revisedExpiryDate),
          },
        },
      });

      return {
        success: true as const,
        request: updatedReq,
        revisedExpiryDate,
        resolvedActualReturnKey,
        memberName: getDisplayMemberName(req.user),
        memberEmail: getEffectiveMemberEmail(req.user),
      };
    });

    if (!txRes.success) return { success: false, error: txRes.error };

    // Reactivate upcoming recurring care visits strictly outside DB tx
    let reactivatedVisitsCount = 0;
    if (
      txRes.request?.memberProfileId &&
      (database === defaultDb || getSchedulerDb() !== defaultDb)
    ) {
      const schedRes = await RecurringSchedulerService.syncRecurringVisitsOnPreferenceChange({
        memberProfileId: txRes.request.memberProfileId,
        actorUserId,
      }).catch(() => ({ added: 0 }));
      reactivatedVisitsCount = schedRes?.added || 0;
    }

    if (!deps?.skipNotifications) {
      notifyServicesResumed(
        {
          requestId: txRes.request.id,
          requestNumber: txRes.request.requestNumber,
          memberName: txRes.memberName,
          memberEmail: txRes.memberEmail,
          resumedDate: txRes.resolvedActualReturnKey,
          revisedExpiryDate: txRes.revisedExpiryDate,
        },
        deps
      ).catch(() => {});
    }

    return {
      success: true,
      request: txRes.request,
      revisedExpiryDate: txRes.revisedExpiryDate,
      reactivatedVisitsCount,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to resume services." };
  }
}

/**
 * Daily automated check for approaching member return dates (within next 2 days).
 * Deduplicated via EmailNotification idempotencyKey per request/returnDate.
 */
export async function processApproachingReturnNotificationsCore(
  now: Date = new Date(),
  deps?: OosNotificationDeps
) {
  const database = deps?.dbClient || defaultDb;
  const todayKey = getBusinessTodayKey(now);

  const activeOosList = await database.outOfStationRequest.findMany({
    where: {
      status: OOS_STATUSES.APPROVED_OUT_OF_STATION,
      approvedReturnDate: { not: null },
    },
    include: {
      user: { include: { memberProfile: true } },
    },
  });

  const sent: string[] = [];
  for (const req of activeOosList || []) {
    if (isReturnApproachingOrDue(req.approvedReturnDate, req.status, todayKey, 2)) {
      const expectedKey = parseCalendarDateKey(req.approvedReturnDate) || todayKey;
      const notifyRes = await notifyReturnApproaching(
        {
          requestId: req.id,
          requestNumber: req.requestNumber,
          memberName: getDisplayMemberName(req.user),
          memberEmail: getEffectiveMemberEmail(req.user),
          expectedReturnDate: expectedKey,
          cycleKey: expectedKey,
        },
        deps
      );
      if (notifyRes?.sent) {
        sent.push(req.requestNumber);
      }
    }
  }

  return { todayKey, checked: activeOosList?.length || 0, notifiedRequests: sent };
}

export async function getMemberOutOfStationStateCore(userId: string, database: any = defaultDb) {
  const [user, requests, escorts, availableAddOns] = await Promise.all([
    database.user.findUnique({
      where: { id: userId },
      include: {
        memberProfile: true,
        subscriptions: {
          orderBy: { createdAt: "desc" },
          take: 10,
          include: { carePlan: true, plan: true, customPlan: true },
        },
      },
    }),
    database.outOfStationRequest.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        escortRequests: {
          include: {
            assignedEmployee: {
              select: {
                id: true,
                employeeId: true,
                firstName: true,
                lastName: true,
                designation: true,
                contactNumber: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        },
        historyLogs: { orderBy: { createdAt: "asc" } },
      },
    }),
    database.escortRequest.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        assignedEmployee: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            designation: true,
            contactNumber: true,
          },
        },
      },
    }),
    database.addOn?.findMany
      ? database.addOn.findMany({ where: { active: true }, orderBy: { createdAt: "desc" } })
      : Promise.resolve([]),
  ]);

  const activeSubscription =
    selectAuthoritativeSubscription(user?.subscriptions || []) || user?.subscriptions?.[0] || null;

  const activeOutOfStation = (requests || []).find(
    (r: any) =>
      r.status === OOS_STATUSES.APPROVED_OUT_OF_STATION ||
      r.status === OOS_STATUSES.RETURN_NOTIFIED
  ) || null;

  const todayKey = getBusinessTodayKey();
  const returnPromptDue = activeOutOfStation
    ? isReturnApproachingOrDue(
        activeOutOfStation.approvedReturnDate,
        activeOutOfStation.status,
        todayKey,
        3
      )
    : false;

  return {
    user: user
      ? {
          id: user.id,
          name: getDisplayMemberName(user),
          memberId: user.memberProfile?.memberId || null,
          serviceAddress: user.memberProfile?.serviceAddress || null,
          mobileNumber: user.memberProfile?.mobileNumber || null,
        }
      : null,
    subscription: activeSubscription
      ? {
          id: activeSubscription.id,
          status: activeSubscription.status,
          planName:
            activeSubscription.carePlan?.name ||
            activeSubscription.plan?.name ||
            activeSubscription.customPlan?.name ||
            "Care Membership",
          variantType: activeSubscription.variantType,
          durationMonths: activeSubscription.durationMonths,
          startDate: activeSubscription.startDate,
          endDate: activeSubscription.endDate,
          originalEndDate: activeSubscription.originalEndDate || activeSubscription.endDate,
          isExtended: Boolean(
            activeSubscription.originalEndDate &&
              activeSubscription.endDate &&
              parseCalendarDateKey(activeSubscription.originalEndDate) !==
                parseCalendarDateKey(activeSubscription.endDate)
          ),
        }
      : null,
    activeOutOfStation,
    returnPromptDue,
    requests: requests || [],
    escortRequests: escorts || [],
    availableAddOns: availableAddOns || [],
  };
}

export async function getAdminOutOfStationDashboardDataCore(database: any = defaultDb) {
  const todayKey = getBusinessTodayKey();
  const threeDaysAheadKey = fromEpochDay(toEpochDay(todayKey) + 3);

  const [requests, escorts, employees, addOns] = await Promise.all([
    database.outOfStationRequest.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            memberProfile: {
              select: {
                id: true,
                memberId: true,
                serialNumber: true,
                salutation: true,
                firstName: true,
                lastName: true,
                mobileNumber: true,
                serviceAddress: true,
              },
            },
          },
        },
        subscription: {
          select: {
            id: true,
            status: true,
            variantType: true,
            durationMonths: true,
            endDate: true,
            originalEndDate: true,
            carePlan: { select: { name: true } },
            plan: { select: { name: true } },
            customPlan: { select: { name: true } },
          },
        },
        escortRequests: {
          include: {
            assignedEmployee: {
              select: { id: true, employeeId: true, firstName: true, lastName: true, designation: true },
            },
          },
        },
        historyLogs: {
          include: {
            actor: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    }),
    database.escortRequest.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        outOfStationRequest: {
          select: { id: true, requestNumber: true, status: true },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            memberProfile: {
              select: {
                id: true,
                memberId: true,
                salutation: true,
                firstName: true,
                lastName: true,
                mobileNumber: true,
                serviceAddress: true,
              },
            },
          },
        },
        assignedEmployee: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            designation: true,
            contactNumber: true,
          },
        },
        addOn: {
          select: { id: true, name: true, price: true },
        },
      },
    }),
    database.employee.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        designation: true,
        contactNumber: true,
      },
      orderBy: { firstName: "asc" },
    }),
    database.addOn.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const metrics = {
    currentlyOutOfStation: 0,
    awaitingApproval: 0,
    returningSoon: 0,
    pendingReturnNotifications: 0,
    pendingEscortRequests: 0,
  };

  for (const r of requests || []) {
    if (r.status === OOS_STATUSES.PENDING_APPROVAL) metrics.awaitingApproval += 1;
    if (
      r.status === OOS_STATUSES.APPROVED_OUT_OF_STATION ||
      r.status === OOS_STATUSES.RETURN_NOTIFIED
    ) {
      metrics.currentlyOutOfStation += 1;
    }
    if (r.status === OOS_STATUSES.RETURN_NOTIFIED) {
      metrics.pendingReturnNotifications += 1;
    }
    if (r.status === OOS_STATUSES.APPROVED_OUT_OF_STATION && r.approvedReturnDate) {
      const retKey = parseCalendarDateKey(r.approvedReturnDate);
      if (retKey && toEpochDay(retKey) <= toEpochDay(threeDaysAheadKey)) {
        metrics.returningSoon += 1;
      }
    }
  }

  for (const e of escorts || []) {
    if (
      e.status === "PENDING_APPROVAL" ||
      e.status === "APPROVED" ||
      e.status === "AWAITING_ASSIGNMENT"
    ) {
      metrics.pendingEscortRequests += 1;
    }
  }

  return {
    metrics,
    requests: requests || [],
    escorts: escorts || [],
    employees: employees || [],
    addOns: addOns || [],
    todayKey,
  };
}

export interface SearchableMemberForOos {
  id: string;
  memberId: string | null;
  serialNumber: number | null;
  displayName: string;
  mobileNumber: string | null;
  email: string | null;
  serviceAddress: string | null;
  isEligible: boolean;
  ineligibleReason: string | null;
  activeOrPendingOosCount: number;
  subscription: {
    id: string;
    status: string;
    planName: string;
    variantType: string | null;
    durationMonths: number | null;
    startDate: Date | null;
    endDate: Date | null;
    originalEndDate: Date | null;
  } | null;
}

/**
 * Searches active existing members by Member ID, name, or registered mobile number
 * for Admin Manual Out of Station creation.
 */
export async function searchMembersForOutOfStationCore(
  rawQuery: string,
  database: any = defaultDb
): Promise<SearchableMemberForOos[]> {
  const q = (rawQuery || "").trim().toLowerCase();
  const normalizedPhoneQuery = q.replace(/[\s+\-()]/g, "");

  const users = await database.user.findMany({
    where: {
      status: "ACTIVE",
      memberProfile: { isNot: null },
    },
    include: {
      memberProfile: true,
      subscriptions: {
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          carePlan: { select: { name: true } },
          plan: { select: { name: true } },
          customPlan: { select: { name: true } },
        },
      },
      outOfStationRequests: {
        where: {
          status: {
            in: [
              OOS_STATUSES.PENDING_APPROVAL,
              OOS_STATUSES.APPROVED_OUT_OF_STATION,
              OOS_STATUSES.RETURN_NOTIFIED,
            ],
          },
        },
        select: { id: true },
      },
    },
    take: 300,
  });

  const matched = (users || [])
    .map((u: any): SearchableMemberForOos & { _searchBlob: string; _phoneBlob: string } => {
      const mp = u.memberProfile;
      const displayName = getDisplayMemberName(u);
      const memberId = mp?.memberId || null;
      const mobileNumber = mp?.mobileNumber || mp?.alternatePhoneNumber || null;

      const sub = selectAuthoritativeSubscription(u.subscriptions || []) || u.subscriptions?.[0] || null;
      const isEligible = Boolean(
        u.status === "ACTIVE" &&
          sub &&
          ELIGIBLE_SUBSCRIPTION_STATUSES_FOR_OOS.has(sub.status)
      );

      let ineligibleReason: string | null = null;
      if (u.status !== "ACTIVE") {
        ineligibleReason = `Account is ${u.status}`;
      } else if (!sub) {
        ineligibleReason = "No membership subscription found";
      } else if (!ELIGIBLE_SUBSCRIPTION_STATUSES_FOR_OOS.has(sub.status)) {
        ineligibleReason = `Membership is ${sub.status} (must be ACTIVE, EXPIRING, or SCHEDULED)`;
      }

      const planName =
        sub?.carePlan?.name ||
        sub?.plan?.name ||
        sub?.customPlan?.name ||
        "Care Membership";

      const searchBlob = [
        memberId || "",
        displayName,
        mp?.firstName || "",
        mp?.lastName || "",
        u.name || "",
        u.email || "",
        mobileNumber || "",
        mp?.alternatePhoneNumber || "",
      ]
        .join(" ")
        .toLowerCase();

      const phoneBlob = [mobileNumber || "", mp?.alternatePhoneNumber || ""]
        .join(" ")
        .replace(/[\s+\-()]/g, "")
        .toLowerCase();

      return {
        id: u.id,
        memberId,
        serialNumber: mp?.serialNumber ?? null,
        displayName,
        mobileNumber,
        email: u.email || mp?.email || null,
        serviceAddress: mp?.serviceAddress || null,
        isEligible,
        ineligibleReason,
        activeOrPendingOosCount: u.outOfStationRequests?.length || 0,
        subscription: sub
          ? {
              id: sub.id,
              status: sub.status,
              planName,
              variantType: sub.variantType || null,
              durationMonths: sub.durationMonths ?? null,
              startDate: sub.startDate || null,
              endDate: sub.endDate || null,
              originalEndDate: sub.originalEndDate || sub.endDate || null,
            }
          : null,
        _searchBlob: searchBlob,
        _phoneBlob: phoneBlob,
      };
    })
    .filter((m: any) => {
      if (!q) return true;
      if (m._searchBlob.includes(q)) return true;
      if (normalizedPhoneQuery && normalizedPhoneQuery.length >= 3 && m._phoneBlob.includes(normalizedPhoneQuery)) {
        return true;
      }
      const tokens = q.split(/\s+/).filter(Boolean);
      return tokens.length > 1 && tokens.every((t) => m._searchBlob.includes(t));
    });

  matched.sort((a: any, b: any) => {
    if (a.isEligible !== b.isEligible) return a.isEligible ? -1 : 1;
    const sa = a.serialNumber ?? 999999;
    const sb = b.serialNumber ?? 999999;
    if (sa !== sb) return sa - sb;
    return a.displayName.localeCompare(b.displayName);
  });

  return matched.slice(0, 25).map(({ _searchBlob, _phoneBlob, ...clean }: any) => clean);
}

export interface AdminCreateOutOfStationInput {
  memberUserId: string;
  departureDate: string;
  returnDate: string;
  mode: "PENDING" | "CREATE_AND_APPROVE";
  confirmDirectApproval?: boolean;
  pickupOrDestination?: string | null;
  travelReason?: string | null;
  emergencyContactWhileAway?: string | null;
  adminRemarks?: string | null;
}

/**
 * Allows an authorised administrator to manually create an Out of Station request
 * on behalf of an eligible member either as:
 * - Option A (`PENDING`): creates request in PENDING_APPROVAL without suspension/extension yet
 * - Option B (`CREATE_AND_APPROVE`): atomically creates + executes canonical transactional approval
 */
export async function adminCreateOutOfStationRequestCore(
  input: AdminCreateOutOfStationInput,
  actor: { userId: string; userName?: string | null },
  deps?: OosNotificationDeps & { skipNotifications?: boolean }
): Promise<{
  success: boolean;
  error?: string;
  mode?: "PENDING" | "CREATE_AND_APPROVE";
  request?: any;
  suspendedVisitsCount?: number;
  originalExpiryDate?: Date | null;
  revisedExpiryDate?: Date | null;
}> {
  const database = deps?.dbClient || defaultDb;

  if (!input.memberUserId?.trim()) {
    return { success: false, error: "Please select an active member." };
  }

  if (input.mode !== "PENDING" && input.mode !== "CREATE_AND_APPROVE") {
    return { success: false, error: "Invalid creation mode selected." };
  }

  if (input.mode === "CREATE_AND_APPROVE" && !input.confirmDirectApproval) {
    return {
      success: false,
      error: "Explicit confirmation is required before creating and approving an Out of Station suspension.",
    };
  }

  const parsedDates = calculateInclusivePauseDays(input.departureDate, input.returnDate);
  if (!parsedDates.valid) {
    return { success: false, error: parsedDates.error };
  }

  const depUtc = parseCalendarDateToUTC(parsedDates.departureKey)!;
  const retUtc = parseCalendarDateToUTC(parsedDates.returnKey)!;
  const creationModeStr =
    input.mode === "CREATE_AND_APPROVE" ? "CREATE_AND_APPROVE" : "PENDING_APPROVAL";

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const [user, actorUser] = await Promise.all([
        tx.user.findUnique({
          where: { id: input.memberUserId },
          include: {
            memberProfile: true,
            subscriptions: {
              orderBy: { createdAt: "desc" },
              take: 10,
            },
          },
        }),
        tx.user.findUnique({
          where: { id: actor.userId },
          select: { id: true, name: true, email: true },
        }),
      ]);

      if (!user || user.status !== "ACTIVE" || !user.memberProfile) {
        return {
          success: false as const,
          error: "Selected member was not found or their account is inactive/archived.",
        };
      }

      const authoritativeSub =
        selectAuthoritativeSubscription(user.subscriptions || []) || user.subscriptions?.[0];

      if (!authoritativeSub || !ELIGIBLE_SUBSCRIPTION_STATUSES_FOR_OOS.has(authoritativeSub.status)) {
        return {
          success: false as const,
          error: `Member does not have an eligible active or expiring membership (current status: ${authoritativeSub?.status || "NONE"}).`,
        };
      }

      // Check existing pending or approved/return-notified requests for overlap conflicts
      const existingRequests = await tx.outOfStationRequest.findMany({
        where: {
          userId: user.id,
          status: {
            in: [
              OOS_STATUSES.PENDING_APPROVAL,
              OOS_STATUSES.APPROVED_OUT_OF_STATION,
              OOS_STATUSES.RETURN_NOTIFIED,
            ],
          },
        },
        select: {
          id: true,
          requestNumber: true,
          status: true,
          requestedDepartureDate: true,
          requestedReturnDate: true,
          approvedDepartureDate: true,
          approvedReturnDate: true,
        },
      });

      for (const ex of existingRequests || []) {
        const exStart = ex.approvedDepartureDate || ex.requestedDepartureDate;
        const exEnd = ex.approvedReturnDate || ex.requestedReturnDate;
        if (doDateIntervalsOverlap(depUtc, retUtc, exStart, exEnd)) {
          const exDepDisp = formatDateKey(exStart);
          const exRetDisp = formatDateKey(exEnd);
          return {
            success: false as const,
            error: `Overlapping conflict with existing request ${ex.requestNumber} (${ex.status.replace(/_/g, " ")}) covering ${exDepDisp} to ${exRetDisp}. Adjust dates or update the existing request instead.`,
          };
        }
      }

      const adminName =
        (actorUser?.name || actor.userName || actorUser?.email || "Administrator").trim();
      const requestNumber = await allocateOosRequestNumber(tx);
      const originalExpirySnapshot =
        authoritativeSub.originalEndDate || authoritativeSub.endDate || null;

      const created = await tx.outOfStationRequest.create({
        data: {
          requestNumber,
          userId: user.id,
          memberProfileId: user.memberProfile.id,
          subscriptionId: authoritativeSub.id,
          requestedDepartureDate: depUtc,
          requestedReturnDate: retUtc,
          requestedPauseDays: parsedDates.days,
          pickupOrDestination: input.pickupOrDestination?.trim() || null,
          travelReason: input.travelReason?.trim() || null,
          emergencyContactWhileAway: input.emergencyContactWhileAway?.trim() || null,
          adminRemarks: input.adminRemarks?.trim() || null,
          originalMembershipExpiry: originalExpirySnapshot,
          status: OOS_STATUSES.PENDING_APPROVAL,
          source: "ADMIN_MANUAL",
          creationMode: creationModeStr,
          createdById: actor.userId,
          createdByName: adminName,
        },
      });

      await tx.outOfStationHistory.create({
        data: {
          outOfStationRequestId: created.id,
          actorUserId: actor.userId,
          actorType: "ADMIN",
          action: "SUBMITTED",
          previousValue: Prisma.JsonNull,
          newValue: {
            source: "ADMIN_MANUAL",
            creationMode: creationModeStr,
            createdById: actor.userId,
            createdByName: adminName,
            requestedDepartureDate: parsedDates.departureKey,
            requestedReturnDate: parsedDates.returnKey,
            requestedPauseDays: parsedDates.days,
            adminRemarks: created.adminRemarks,
          },
          reason:
            input.adminRemarks?.trim() ||
            input.travelReason?.trim() ||
            `Created manually by ${adminName}`,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          action: "OOS_ADMIN_MANUAL_CREATED",
          entityType: "OutOfStationRequest",
          entityId: created.id,
          metadata: {
            requestNumber,
            source: "ADMIN_MANUAL",
            creationMode: creationModeStr,
            createdById: actor.userId,
            createdByName: adminName,
            memberUserId: user.id,
            memberId: user.memberProfile.memberId || null,
            requestedDepartureDate: parsedDates.departureKey,
            requestedReturnDate: parsedDates.returnKey,
            requestedPauseDays: parsedDates.days,
            adminRemarks: created.adminRemarks,
          },
        },
      });

      if (input.mode === "CREATE_AND_APPROVE") {
        // Hydrate user + subscription relation cleanly and execute canonical approval inside same tx
        const hydratedReq = {
          ...created,
          user,
          subscription: authoritativeSub,
        };
        const approvedRes = await executeOutOfStationApprovalInTx(
          tx,
          hydratedReq,
          {
            approvedDepartureDate: parsedDates.departureKey,
            approvedReturnDate: parsedDates.returnKey,
            adminRemarks: input.adminRemarks || `Created and approved by ${adminName}`,
          },
          actor.userId
        );

        if (!approvedRes.success) {
          throw new Error(approvedRes.error || "Failed to approve newly created Out of Station request.");
        }

        return {
          success: true as const,
          mode: "CREATE_AND_APPROVE" as const,
          adminName,
          request: approvedRes.request,
          suspendedVisitsCount: approvedRes.suspendedVisitsCount,
          originalExpiryDate: approvedRes.originalExpiryDate,
          revisedExpiryDate: approvedRes.revisedExpiryDate,
          memberName: approvedRes.memberName,
          memberId: approvedRes.memberId,
          memberEmail: approvedRes.memberEmail,
          approvalVersionKey: approvedRes.approvalVersionKey,
        };
      }

      return {
        success: true as const,
        mode: "PENDING" as const,
        adminName,
        request: created,
        suspendedVisitsCount: 0,
        originalExpiryDate: originalExpirySnapshot,
        revisedExpiryDate: null,
        memberName: getDisplayMemberName(user),
        memberId: user.memberProfile.memberId || null,
        memberEmail: getEffectiveMemberEmail(user),
        approvalVersionKey: null,
      };
    });

    if (!txRes.success) {
      return { success: false, error: txRes.error };
    }

    if (!deps?.skipNotifications) {
      if (txRes.mode === "CREATE_AND_APPROVE") {
        await notifyOutOfStationApproved(
          {
            requestId: txRes.request.id,
            requestNumber: txRes.request.requestNumber,
            memberName: txRes.memberName,
            memberId: txRes.memberId,
            memberEmail: txRes.memberEmail,
            approvedDepartureDate: txRes.request.approvedDepartureDate,
            approvedReturnDate: txRes.request.approvedReturnDate,
            approvedPauseDays: txRes.request.approvedPauseDays,
            originalExpiryDate: txRes.originalExpiryDate,
            revisedExpiryDate: txRes.revisedExpiryDate,
            approvalVersionKey: txRes.approvalVersionKey!,
          },
          deps
        ).catch(() => {});
      } else {
        await notifyOutOfStationSubmitted(
          {
            requestId: txRes.request.id,
            requestNumber: txRes.request.requestNumber,
            memberName: txRes.memberName,
            memberId: txRes.memberId,
            memberEmail: txRes.memberEmail,
            departureDate: parsedDates.departureKey,
            returnDate: parsedDates.returnKey,
            pauseDays: parsedDates.days,
            pickupOrDestination: txRes.request.pickupOrDestination,
            source: "ADMIN_MANUAL",
            createdByName: txRes.adminName,
          },
          deps
        ).catch(() => {});
      }
    }

    return {
      success: true,
      mode: txRes.mode,
      request: txRes.request,
      suspendedVisitsCount: txRes.suspendedVisitsCount,
      originalExpiryDate: txRes.originalExpiryDate,
      revisedExpiryDate: txRes.revisedExpiryDate,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to manually create Out of Station request.",
    };
  }
}
