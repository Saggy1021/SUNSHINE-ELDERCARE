import { db as defaultDb } from "@/lib/db";
import { parseCalendarDateKey, parseCalendarDateToUTC } from "@/lib/utils/calendar-date";
import { selectAuthoritativeSubscription } from "@/lib/services/renewal-management";
import {
  notifyEscortAssigned,
  notifyEscortCompleted,
  notifyEscortReviewed,
  notifyEscortSubmitted,
  type OosNotificationDeps,
} from "./notifications";

export const ESCORT_STATUSES = {
  PENDING_APPROVAL: "PENDING_APPROVAL",
  APPROVED: "APPROVED",
  AWAITING_ASSIGNMENT: "AWAITING_ASSIGNMENT",
  EMPLOYEE_ASSIGNED: "EMPLOYEE_ASSIGNED",
  CONFIRMED: "CONFIRMED",
  IN_PROGRESS: "IN_PROGRESS",
  COMPLETED: "COMPLETED",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
} as const;

export const EMPLOYEE_ALLOWED_ESCORT_TRANSITIONS = new Set([
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
]);

function getEffectiveMemberEmail(user: any): string | null {
  const email = (user?.email || user?.memberProfile?.email || "").trim().toLowerCase();
  return email || null;
}

function getDisplayMemberName(user: any): string {
  const mp = user?.memberProfile;
  if (mp?.firstName) {
    return [mp.salutation, mp.firstName, mp.lastName].filter(Boolean).join(" ").trim();
  }
  return user?.name || user?.email || "Member";
}

export interface SubmitEscortInput {
  userId: string;
  outOfStationRequestId?: string | null;
  arrivalDate: string;
  arrivalTime: string;
  pickupLocation: string;
  travelDetails?: string | null;
  destinationAddress: string;
  accompanyingPersons?: number | null;
  luggageAssistance?: boolean;
  mobilityAssistance?: boolean;
  specialInstructions?: string | null;
  emergencyContactNumber: string;
}

export async function submitEscortRequestCore(
  input: SubmitEscortInput,
  actorUserId: string,
  deps?: OosNotificationDeps & { skipNotifications?: boolean }
): Promise<{ success: boolean; error?: string; escort?: any }> {
  const database = deps?.dbClient || defaultDb;

  const arrivalKey = parseCalendarDateKey(input.arrivalDate);
  if (!arrivalKey) {
    return { success: false, error: "Valid arrival date is required." };
  }
  if (!input.arrivalTime?.trim()) {
    return { success: false, error: "Arrival time is required." };
  }
  if (!input.pickupLocation?.trim()) {
    return { success: false, error: "Pickup location is required." };
  }
  if (!input.destinationAddress?.trim()) {
    return { success: false, error: "Destination / home address is required." };
  }
  if (!input.emergencyContactNumber?.trim()) {
    return { success: false, error: "Emergency contact number is required." };
  }

  const arrivalUtc = parseCalendarDateToUTC(arrivalKey)!;

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const user = await tx.user.findUnique({
        where: { id: input.userId },
        include: {
          memberProfile: true,
          subscriptions: { orderBy: { createdAt: "desc" }, take: 5 },
        },
      });

      if (!user || user.status !== "ACTIVE") {
        return { success: false as const, error: "Active member account not found." };
      }

      if (input.outOfStationRequestId) {
        const linkedOos = await tx.outOfStationRequest.findUnique({
          where: { id: input.outOfStationRequestId },
          select: { id: true, userId: true },
        });
        if (!linkedOos || linkedOos.userId !== user.id) {
          return { success: false as const, error: "Referenced Out of Station record not found." };
        }
      }

      const authSub =
        selectAuthoritativeSubscription(user.subscriptions || []) || user.subscriptions?.[0];

      const seq = await tx.escortSequence.upsert({
        where: { id: "ESC_SEQ" },
        update: { current: { increment: 1 } },
        create: { id: "ESC_SEQ", current: 1001 },
      });
      const escortNumber = `ESC-${seq.current}`;

      const escort = await tx.escortRequest.create({
        data: {
          escortNumber,
          outOfStationRequestId: input.outOfStationRequestId || null,
          userId: user.id,
          memberProfileId: user.memberProfile?.id || null,
          subscriptionId: authSub?.id || null,
          arrivalDate: arrivalUtc,
          arrivalTime: input.arrivalTime.trim(),
          pickupLocation: input.pickupLocation.trim(),
          travelDetails: input.travelDetails?.trim() || null,
          destinationAddress: input.destinationAddress.trim(),
          accompanyingPersons: Math.max(0, Number(input.accompanyingPersons) || 0),
          luggageAssistance: Boolean(input.luggageAssistance),
          mobilityAssistance: Boolean(input.mobilityAssistance),
          specialInstructions: input.specialInstructions?.trim() || null,
          emergencyContactNumber: input.emergencyContactNumber.trim(),
          status: ESCORT_STATUSES.PENDING_APPROVAL,
          chargeStatus: "NOT_QUOTED",
        },
      });

      if (input.outOfStationRequestId && tx.outOfStationHistory?.create) {
        await tx.outOfStationHistory.create({
          data: {
            outOfStationRequestId: input.outOfStationRequestId,
            actorUserId,
            actorType: actorUserId === user.id ? "MEMBER" : "ADMIN",
            action: "ESCORT_REQUESTED",
            newValue: {
              escortNumber,
              arrivalDate: arrivalKey,
              arrivalTime: escort.arrivalTime,
              pickupLocation: escort.pickupLocation,
            },
            reason: "Home Escort request submitted",
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "ESCORT_REQUEST_SUBMITTED",
          entityType: "EscortRequest",
          entityId: escort.id,
          metadata: {
            escortNumber,
            memberUserId: user.id,
            memberId: user.memberProfile?.memberId || null,
            outOfStationRequestId: input.outOfStationRequestId || null,
            arrivalDate: arrivalKey,
            pickupLocation: escort.pickupLocation,
          },
        },
      });

      return {
        success: true as const,
        escort,
        memberName: getDisplayMemberName(user),
        memberId: user.memberProfile?.memberId || null,
        memberEmail: getEffectiveMemberEmail(user),
      };
    });

    if (!txRes.success) return { success: false, error: txRes.error };

    if (!deps?.skipNotifications) {
      notifyEscortSubmitted(
        {
          escortId: txRes.escort.id,
          escortNumber: txRes.escort.escortNumber,
          memberName: txRes.memberName,
          memberId: txRes.memberId,
          memberEmail: txRes.memberEmail,
          arrivalDate: arrivalKey,
          arrivalTime: txRes.escort.arrivalTime,
          pickupLocation: txRes.escort.pickupLocation,
          destinationAddress: txRes.escort.destinationAddress,
        },
        deps
      ).catch(() => {});
    }

    return { success: true, escort: txRes.escort };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to submit Home Escort request." };
  }
}

export async function adminReviewEscortRequestCore(
  params: {
    escortId: string;
    decision: "APPROVE" | "REJECT";
    rejectionReason?: string | null;
    addOnId?: string | null;
    quotedCharge?: number | null;
    chargeStatus?: string | null;
    confirmedPickupTime?: string | null;
    confirmedPickupLocation?: string | null;
    adminRemarks?: string | null;
  },
  actorUserId: string,
  deps?: OosNotificationDeps & { skipNotifications?: boolean }
): Promise<{ success: boolean; error?: string; escort?: any }> {
  const database = deps?.dbClient || defaultDb;

  if (params.decision === "REJECT" && !params.rejectionReason?.trim()) {
    return { success: false, error: "Rejection reason is required." };
  }

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const escort = await tx.escortRequest.findUnique({
        where: { id: params.escortId },
        include: { user: { include: { memberProfile: true } } },
      });

      if (!escort) {
        return { success: false as const, error: "Escort request not found." };
      }

      if (params.decision === "REJECT") {
        const updated = await tx.escortRequest.update({
          where: { id: escort.id },
          data: {
            status: ESCORT_STATUSES.REJECTED,
            rejectedById: actorUserId,
            rejectedAt: new Date(),
            rejectionReason: params.rejectionReason!.trim(),
            adminRemarks: params.adminRemarks?.trim() || escort.adminRemarks,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "ESCORT_REQUEST_REJECTED",
            entityType: "EscortRequest",
            entityId: escort.id,
            metadata: {
              escortNumber: escort.escortNumber,
              rejectionReason: params.rejectionReason!.trim(),
            },
          },
        });

        return {
          success: true as const,
          escort: updated,
          approved: false,
          memberName: getDisplayMemberName(escort.user),
          memberEmail: getEffectiveMemberEmail(escort.user),
        };
      }

      let resolvedCharge = params.quotedCharge !== undefined ? params.quotedCharge : escort.quotedCharge;
      if (params.addOnId && resolvedCharge === null && tx.addOn?.findUnique) {
        const addon = await tx.addOn.findUnique({ where: { id: params.addOnId } });
        if (addon && typeof addon.price === "number") {
          resolvedCharge = addon.price;
        }
      }

      const resolvedChargeStatus =
        params.chargeStatus ||
        (resolvedCharge !== null && resolvedCharge !== undefined
          ? resolvedCharge === 0
            ? "WAIVED"
            : "QUOTED"
          : escort.chargeStatus);

      const nextStatus = escort.assignedEmployeeId
        ? ESCORT_STATUSES.EMPLOYEE_ASSIGNED
        : ESCORT_STATUSES.AWAITING_ASSIGNMENT;

      const updated = await tx.escortRequest.update({
        where: { id: escort.id },
        data: {
          status: nextStatus,
          approvedById: actorUserId,
          approvedAt: new Date(),
          addOnId: params.addOnId !== undefined ? params.addOnId : escort.addOnId,
          quotedCharge: resolvedCharge,
          chargeStatus: resolvedChargeStatus,
          confirmedPickupTime:
            params.confirmedPickupTime?.trim() || escort.confirmedPickupTime || escort.arrivalTime,
          confirmedPickupLocation:
            params.confirmedPickupLocation?.trim() ||
            escort.confirmedPickupLocation ||
            escort.pickupLocation,
          adminRemarks: params.adminRemarks?.trim() || escort.adminRemarks,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "ESCORT_REQUEST_APPROVED",
          entityType: "EscortRequest",
          entityId: escort.id,
          metadata: {
            escortNumber: escort.escortNumber,
            nextStatus,
            quotedCharge: resolvedCharge,
            chargeStatus: resolvedChargeStatus,
          },
        },
      });

      return {
        success: true as const,
        escort: updated,
        approved: true,
        memberName: getDisplayMemberName(escort.user),
        memberEmail: getEffectiveMemberEmail(escort.user),
      };
    });

    if (!txRes.success) return { success: false, error: txRes.error };

    if (!deps?.skipNotifications) {
      notifyEscortReviewed(
        {
          escortId: txRes.escort.id,
          escortNumber: txRes.escort.escortNumber,
          memberName: txRes.memberName,
          memberEmail: txRes.memberEmail,
          approved: txRes.approved,
          reasonOrNotes: txRes.approved ? params.adminRemarks : params.rejectionReason,
          quotedCharge: txRes.escort.quotedCharge,
        },
        deps
      ).catch(() => {});
    }

    return { success: true, escort: txRes.escort };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to review Escort request." };
  }
}

export async function adminAssignEscortEmployeeCore(
  params: {
    escortId: string;
    employeeId: string;
    confirmedPickupTime?: string | null;
    confirmedPickupLocation?: string | null;
    quotedCharge?: number | null;
    adminRemarks?: string | null;
  },
  actorUserId: string,
  deps?: OosNotificationDeps & { skipNotifications?: boolean }
): Promise<{ success: boolean; error?: string; escort?: any }> {
  const database = deps?.dbClient || defaultDb;

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const [escort, employee] = await Promise.all([
        tx.escortRequest.findUnique({
          where: { id: params.escortId },
          include: { user: { include: { memberProfile: true } } },
        }),
        tx.employee.findUnique({
          where: { id: params.employeeId },
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            email: true,
            status: true,
          },
        }),
      ]);

      if (!escort) {
        return { success: false as const, error: "Escort request not found." };
      }

      if (!employee || employee.status !== "ACTIVE") {
        return { success: false as const, error: "Selected employee is inactive or not found." };
      }

      if (
        escort.status === ESCORT_STATUSES.CANCELLED ||
        escort.status === ESCORT_STATUSES.REJECTED ||
        escort.status === ESCORT_STATUSES.COMPLETED
      ) {
        return {
          success: false as const,
          error: `Cannot assign employee to escort in status ${escort.status}.`,
        };
      }

      const pickupTime =
        params.confirmedPickupTime?.trim() || escort.confirmedPickupTime || escort.arrivalTime;
      const pickupLocation =
        params.confirmedPickupLocation?.trim() ||
        escort.confirmedPickupLocation ||
        escort.pickupLocation;

      const updated = await tx.escortRequest.update({
        where: { id: escort.id },
        data: {
          status: ESCORT_STATUSES.EMPLOYEE_ASSIGNED,
          assignedEmployeeId: employee.id,
          assignedById: actorUserId,
          assignedAt: new Date(),
          approvedById: escort.approvedById || actorUserId,
          approvedAt: escort.approvedAt || new Date(),
          confirmedPickupTime: pickupTime,
          confirmedPickupLocation: pickupLocation,
          ...(params.quotedCharge !== undefined
            ? {
                quotedCharge: params.quotedCharge,
                chargeStatus:
                  params.quotedCharge === null
                    ? escort.chargeStatus
                    : params.quotedCharge === 0
                      ? "WAIVED"
                      : "QUOTED",
              }
            : {}),
          adminRemarks: params.adminRemarks?.trim() || escort.adminRemarks,
        },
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
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "ESCORT_EMPLOYEE_ASSIGNED",
          entityType: "EscortRequest",
          entityId: escort.id,
          metadata: {
            escortNumber: escort.escortNumber,
            previousEmployeeId: escort.assignedEmployeeId,
            assignedEmployeeId: employee.id,
            assignedEmployeeCode: employee.employeeId,
            pickupTime,
            pickupLocation,
          },
        },
      });

      return {
        success: true as const,
        escort: updated,
        memberName: getDisplayMemberName(escort.user),
        memberId: escort.user?.memberProfile?.memberId || null,
        memberEmail: getEffectiveMemberEmail(escort.user),
        employeeName: `${employee.firstName} ${employee.lastName}`.trim(),
        employeeEmail: employee.email,
      };
    });

    if (!txRes.success) return { success: false, error: txRes.error };

    if (!deps?.skipNotifications) {
      notifyEscortAssigned(
        {
          escortId: txRes.escort.id,
          escortNumber: txRes.escort.escortNumber,
          memberName: txRes.memberName,
          memberId: txRes.memberId,
          memberEmail: txRes.memberEmail,
          employeeName: txRes.employeeName,
          employeeEmail: txRes.employeeEmail,
          arrivalDate: txRes.escort.arrivalDate,
          pickupTime: txRes.escort.confirmedPickupTime || txRes.escort.arrivalTime,
          pickupLocation: txRes.escort.confirmedPickupLocation || txRes.escort.pickupLocation,
          destinationAddress: txRes.escort.destinationAddress,
          assignmentKey: `${txRes.escort.assignedEmployeeId}:${txRes.escort.confirmedPickupTime}`,
        },
        deps
      ).catch(() => {});
    }

    return { success: true, escort: txRes.escort };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to assign employee to escort." };
  }
}

export async function updateEscortStatusCore(
  params: {
    escortId: string;
    status: string;
    completionRemarks?: string | null;
    adminRemarks?: string | null;
    actorType: "ADMIN" | "EMPLOYEE";
    actorEmployeeId?: string;
    actorUserId: string;
  },
  deps?: OosNotificationDeps & { skipNotifications?: boolean }
): Promise<{ success: boolean; error?: string; escort?: any }> {
  const database = deps?.dbClient || defaultDb;

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      const escort = await tx.escortRequest.findUnique({
        where: { id: params.escortId },
        include: {
          user: { include: { memberProfile: true } },
          assignedEmployee: {
            select: { id: true, employeeId: true, firstName: true, lastName: true },
          },
        },
      });

      if (!escort) {
        return { success: false as const, error: "Escort request not found." };
      }

      if (params.actorType === "EMPLOYEE") {
        if (!params.actorEmployeeId || escort.assignedEmployeeId !== params.actorEmployeeId) {
          return {
            success: false as const,
            error: "Access denied. You can only update escort requests assigned to you.",
          };
        }
        if (!EMPLOYEE_ALLOWED_ESCORT_TRANSITIONS.has(params.status)) {
          return {
            success: false as const,
            error: `Employees cannot transition escort status to ${params.status}.`,
          };
        }
      }

      const updateData: any = {
        status: params.status,
      };
      if (params.status === ESCORT_STATUSES.IN_PROGRESS && !escort.startedAt) {
        updateData.startedAt = new Date();
      }
      if (params.status === ESCORT_STATUSES.COMPLETED) {
        updateData.completedAt = escort.completedAt || new Date();
        if (params.completionRemarks !== undefined) {
          updateData.completionRemarks = params.completionRemarks?.trim() || null;
        }
      }
      if (params.actorType === "ADMIN" && params.adminRemarks !== undefined) {
        updateData.adminRemarks = params.adminRemarks?.trim() || null;
      }

      const updated = await tx.escortRequest.update({
        where: { id: escort.id },
        data: updateData,
      });

      await tx.auditLog.create({
        data: {
          actorUserId: params.actorUserId,
          action: "ESCORT_STATUS_UPDATED",
          entityType: "EscortRequest",
          entityId: escort.id,
          metadata: {
            escortNumber: escort.escortNumber,
            previousStatus: escort.status,
            newStatus: params.status,
            actorType: params.actorType,
            completionRemarks: params.completionRemarks?.trim() || null,
          },
        },
      });

      return {
        success: true as const,
        escort: updated,
        becameCompleted:
          escort.status !== ESCORT_STATUSES.COMPLETED &&
          params.status === ESCORT_STATUSES.COMPLETED,
        memberName: getDisplayMemberName(escort.user),
        memberEmail: getEffectiveMemberEmail(escort.user),
        employeeName: escort.assignedEmployee
          ? `${escort.assignedEmployee.firstName} ${escort.assignedEmployee.lastName}`.trim()
          : "Coordinator",
      };
    });

    if (!txRes.success) return { success: false, error: txRes.error };

    if (!deps?.skipNotifications && txRes.becameCompleted) {
      notifyEscortCompleted(
        {
          escortId: txRes.escort.id,
          escortNumber: txRes.escort.escortNumber,
          memberName: txRes.memberName,
          memberEmail: txRes.memberEmail,
          employeeName: txRes.employeeName,
          completionRemarks: txRes.escort.completionRemarks,
        },
        deps
      ).catch(() => {});
    }

    return { success: true, escort: txRes.escort };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update escort status." };
  }
}

/**
 * Returns assigned Home Escort tasks for a specific employee ONLY, stripping all
 * financial charges, invoices, and unrelated member/admin metadata.
 */
export async function getEmployeeEscortAssignmentsCore(
  employeeId: string,
  database: any = defaultDb
) {
  const escorts = await database.escortRequest.findMany({
    where: {
      assignedEmployeeId: employeeId,
      status: { notIn: ["REJECTED", "CANCELLED"] },
    },
    orderBy: [{ arrivalDate: "asc" }, { createdAt: "desc" }],
    include: {
      user: {
        select: {
          id: true,
          name: true,
          memberProfile: {
            select: {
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
    },
  });

  // Strict projection: never include quotedCharge, invoiceId, chargeStatus, or adminRemarks
  return (escorts || []).map((e: any) => ({
    id: e.id,
    escortNumber: e.escortNumber,
    status: e.status,
    arrivalDate: e.arrivalDate,
    arrivalTime: e.confirmedPickupTime || e.arrivalTime,
    pickupLocation: e.confirmedPickupLocation || e.pickupLocation,
    travelDetails: e.travelDetails,
    destinationAddress: e.destinationAddress,
    accompanyingPersons: e.accompanyingPersons,
    luggageAssistance: e.luggageAssistance,
    mobilityAssistance: e.mobilityAssistance,
    specialInstructions: e.specialInstructions,
    emergencyContactNumber: e.emergencyContactNumber,
    startedAt: e.startedAt,
    completedAt: e.completedAt,
    completionRemarks: e.completionRemarks,
    member: {
      memberId: e.user?.memberProfile?.memberId || null,
      name: getDisplayMemberName(e.user),
      contactNumber: e.user?.memberProfile?.mobileNumber || e.emergencyContactNumber,
    },
  }));
}
