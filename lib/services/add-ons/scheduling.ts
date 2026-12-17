import { db as defaultDb } from "@/lib/db";
import { roundCurrency } from "./tax-config";

export interface ScheduleAddOnVisitInput {
  purchaseId: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  assignedEmpId?: string | null;
  operationalNotes?: string | null;
  approvedServiceHours?: number | null;
}

/**
 * Schedules a care visit tied to an ACTIVE, PAID AddOnPurchase.
 * Does NOT deduct hours at schedule time; hours are only deducted upon
 * verified visit completion (status === COMPLETED).
 */
export async function scheduleAddOnVisitCore(
  input: ScheduleAddOnVisitInput,
  actorUserId: string,
  database: any = defaultDb
) {
  if (
    !(input.scheduledStart instanceof Date) ||
    Number.isNaN(input.scheduledStart.getTime()) ||
    !(input.scheduledEnd instanceof Date) ||
    Number.isNaN(input.scheduledEnd.getTime())
  ) {
    return { success: false, error: "Valid scheduled start and end timestamps are required." };
  }

  if (input.scheduledEnd <= input.scheduledStart) {
    return { success: false, error: "Scheduled end time must be after scheduled start time." };
  }

  const computedHours = roundCurrency(
    (input.scheduledEnd.getTime() - input.scheduledStart.getTime()) / (1000 * 60 * 60)
  );
  const requestedHours =
    input.approvedServiceHours !== null &&
    input.approvedServiceHours !== undefined &&
    input.approvedServiceHours > 0
      ? roundCurrency(Number(input.approvedServiceHours))
      : computedHours;

  if (requestedHours <= 0) {
    return { success: false, error: "Service visit duration must be greater than zero hours." };
  }

  const purchase = await database.addOnPurchase.findUnique({
    where: { id: input.purchaseId },
    include: {
      addOn: true,
      user: {
        include: {
          memberProfile: true,
          elders: { orderBy: { createdAt: "asc" }, take: 5 },
          subscriptions: { orderBy: { createdAt: "desc" }, take: 5 },
        },
      },
    },
  });

  if (!purchase) {
    return { success: false, error: "Add-on purchase record not found." };
  }

  if (purchase.paymentStatus !== "PAID" || purchase.status !== "ACTIVE") {
    return {
      success: false,
      error: `Cannot schedule visit for an add-on with status ${purchase.status} (${purchase.paymentStatus}).`,
    };
  }

  if (purchase.approvalStatus && purchase.approvalStatus !== "APPROVED") {
    return {
      success: false,
      error: "Add-on service must be approved by an administrator before scheduling or assigning staff.",
    };
  }

  if (purchase.expiresAt && new Date(purchase.expiresAt) < input.scheduledStart) {
    return {
      success: false,
      error: "Scheduled visit date falls after the add-on expiry date.",
    };
  }

  if (purchase.totalHoursPurchased !== null && purchase.totalHoursPurchased !== undefined) {
    const remaining = Number(purchase.hoursRemaining ?? 0);
    if (remaining <= 0) {
      return { success: false, error: "No remaining OHA service hours available on this package." };
    }
    if (requestedHours > remaining) {
      return {
        success: false,
        error: `Scheduled duration (${requestedHours} hrs) exceeds remaining balance (${remaining} hrs).`,
      };
    }
  }

  if (input.assignedEmpId) {
    const emp = await database.employee.findUnique({
      where: { id: input.assignedEmpId },
      select: { id: true, status: true, firstName: true, lastName: true },
    });
    if (!emp || emp.status !== "ACTIVE") {
      return { success: false, error: "Assigned employee must be an active staff member." };
    }

    const conflict = await database.careVisit.findFirst({
      where: {
        status: { in: ["SCHEDULED", "IN_PROGRESS"] },
        scheduledStart: { lt: input.scheduledEnd },
        scheduledEnd: { gt: input.scheduledStart },
        OR: [
          { assignedEmpId: input.assignedEmpId },
          { assignments: { some: { employeeId: input.assignedEmpId } } },
        ],
      },
      select: { id: true, scheduledStart: true, scheduledEnd: true },
    });

    if (conflict) {
      return {
        success: false,
        error: `${emp.firstName} ${emp.lastName} already has an overlapping visit scheduled during this time.`,
      };
    }
  }

  try {
    const visit = await database.$transaction(async (tx: any) => {
      // Resolve CareCase for member
      const activeSub =
        (purchase.subscriptionId
          ? purchase.user?.subscriptions?.find((s: any) => s.id === purchase.subscriptionId)
          : null) ||
        purchase.user?.subscriptions?.find((s: any) => s.status === "ACTIVE") ||
        purchase.user?.subscriptions?.[0];

      if (!activeSub) {
        throw new Error("Member has no membership subscription record to anchor a CareCase.");
      }

      let elder =
        purchase.user?.elders?.find((e: any) => e.status === "ACTIVE") ||
        purchase.user?.elders?.[0];

      if (!elder) {
        const mp = purchase.user?.memberProfile;
        elder = await tx.elder.create({
          data: {
            userId: purchase.userId,
            relationship: "Self",
            firstName: mp?.firstName || purchase.user?.name || "Member",
            lastName: mp?.lastName || "",
            address: mp?.serviceAddress || null,
            city: mp?.city || null,
            landmark: mp?.nearestLandmark || null,
            contactNumber: mp?.mobileNumber || null,
            status: "ACTIVE",
          },
        });
      }

      let careCase = await tx.careCase.findFirst({
        where: {
          elderId: elder.id,
          status: "ACTIVE",
        },
        orderBy: { createdAt: "desc" },
      });

      if (!careCase) {
        careCase = await tx.careCase.findFirst({
          where: { subscriptionId: activeSub.id },
          orderBy: { createdAt: "desc" },
        });
      }

      if (!careCase) {
        careCase = await tx.careCase.create({
          data: {
            elderId: elder.id,
            subscriptionId: activeSub.id,
            status: "ACTIVE",
            startDate: new Date(),
            operationalNotes: `Created for add-on service ${purchase.addOnNameSnapshot}`,
          },
        });
      }

      const notesPrefix = `[Add-On: ${purchase.addOnNameSnapshot} | ${purchase.purchaseNumber}]`;
      const combinedNotes = input.operationalNotes?.trim()
        ? `${notesPrefix} ${input.operationalNotes.trim()}`
        : notesPrefix;

      const createdVisit = await tx.careVisit.create({
        data: {
          careCaseId: careCase.id,
          assignedEmpId: input.assignedEmpId || null,
          scheduledStart: input.scheduledStart,
          scheduledEnd: input.scheduledEnd,
          status: "SCHEDULED",
          occurrenceType: "ADHOC",
          operationalNotes: combinedNotes,
          createdById: actorUserId,
          addOnPurchaseId: purchase.id,
          approvedServiceHours: requestedHours,
        },
      });

      if (input.assignedEmpId) {
        await tx.visitAssignment.create({
          data: {
            visitId: createdVisit.id,
            employeeId: input.assignedEmpId,
          },
        });
      }

      await tx.addOnPurchase.update({
        where: { id: purchase.id },
        data: { fulfillmentStatus: "SCHEDULED" },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "ADDON_VISIT_SCHEDULED",
          entityType: "CareVisit",
          entityId: createdVisit.id,
          metadata: {
            purchaseId: purchase.id,
            purchaseNumber: purchase.purchaseNumber,
            addOnName: purchase.addOnNameSnapshot,
            assignedEmpId: input.assignedEmpId || null,
            scheduledStart: input.scheduledStart.toISOString(),
            scheduledEnd: input.scheduledEnd.toISOString(),
            approvedServiceHours: requestedHours,
          },
        },
      });

      return createdVisit;
    });

    return { success: true, visit };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to schedule add-on service visit." };
  }
}
