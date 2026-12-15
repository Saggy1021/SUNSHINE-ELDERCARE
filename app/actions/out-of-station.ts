"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { RateLimitService } from "@/lib/services/rate-limit";
import {
  submitOutOfStationRequestCore,
  adminModifyOutOfStationDatesCore,
  adminApproveOutOfStationRequestCore,
  adminRejectOutOfStationRequestCore,
  adminCancelOutOfStationRequestCore,
  adminCreateOutOfStationRequestCore,
  searchMembersForOutOfStationCore,
  memberConfirmReturnCore,
  adminApproveServiceResumptionCore,
  getMemberOutOfStationStateCore,
  getAdminOutOfStationDashboardDataCore,
  type SubmitOutOfStationInput,
  type AdminCreateOutOfStationInput,
  type ConfirmReturnWithOptionalEscortInput,
} from "@/lib/services/out-of-station";
import {
  submitEscortRequestCore,
  adminReviewEscortRequestCore,
  adminAssignEscortEmployeeCore,
  updateEscortStatusCore,
  getEmployeeEscortAssignmentsCore,
  type SubmitEscortInput,
} from "@/lib/services/out-of-station/escort";

const ADMIN_OOS_VIEW_PERMS = [
  PERMISSIONS.MEMBER_VIEW,
  PERMISSIONS.CARE_CASE_VIEW,
  PERMISSIONS.CARE_VISIT_VIEW,
  PERMISSIONS.RENEWAL_VIEW,
];

const ADMIN_OOS_MANAGE_PERMS = [
  PERMISSIONS.MEMBER_EDIT,
  PERMISSIONS.CARE_CASE_MANAGE,
  PERMISSIONS.CARE_VISIT_MANAGE,
  PERMISSIONS.CARE_ASSIGNMENT_MANAGE,
  PERMISSIONS.RENEWAL_APPROVE,
];

async function requireAdminOosPermission(mode: "VIEW" | "MANAGE"): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }
  try {
    await RateLimitService.checkLimit("ADMINISTRATIVE", `user:${session.user.id}`);
  } catch (err: any) {
    if (err?.name === "RateLimitError") {
      throw new Error("Too many requests. Please wait a moment and try again.");
    }
  }
  await AuthorizationService.requireAny(
    session.user.id,
    mode === "VIEW" ? ADMIN_OOS_VIEW_PERMS : ADMIN_OOS_MANAGE_PERMS,
    session.user.email
  );
  return session.user.id;
}

function revalidateOutOfStationPaths(memberUserId?: string | null) {
  revalidatePath("/admin/out-of-station");
  revalidatePath("/admin/members");
  if (memberUserId) {
    revalidatePath(`/admin/members/${memberUserId}`);
  }
  revalidatePath("/admin/renewals");
  revalidatePath("/admin/schedule");
  revalidatePath("/admin/care");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/out-of-station");
  revalidatePath("/dashboard/membership");
  revalidatePath("/dashboard/care");
  revalidatePath("/employee");
}

// ============================================================================
// MEMBER ACTIONS
// ============================================================================

export async function getMemberOutOfStationStateAction() {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }
  return getMemberOutOfStationStateCore(session.user.id, db);
}

export async function memberSubmitOutOfStationAction(
  input: Omit<SubmitOutOfStationInput, "userId">
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized. Please sign in again." };
  }
  try {
    await RateLimitService.checkLimit("ADMINISTRATIVE", `user:${session.user.id}`);
  } catch (err: any) {
    if (err?.name === "RateLimitError") {
      return { success: false, error: "Too many requests. Please try again later." };
    }
  }
  const result = await submitOutOfStationRequestCore(
    { ...input, userId: session.user.id },
    session.user.id
  );
  if (result.success) {
    revalidateOutOfStationPaths(session.user.id);
  }
  return result;
}

export async function memberConfirmReturnAction(
  input: Omit<ConfirmReturnWithOptionalEscortInput, "userId">
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized. Please sign in again." };
  }
  const result = await memberConfirmReturnCore(
    { ...input, userId: session.user.id },
    session.user.id
  );
  if (result.success) {
    revalidateOutOfStationPaths(session.user.id);
  }
  return result;
}

export async function memberSubmitEscortRequestAction(
  input: Omit<SubmitEscortInput, "userId">
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized. Please sign in again." };
  }
  const result = await submitEscortRequestCore(
    { ...input, userId: session.user.id },
    session.user.id
  );
  if (result.success) {
    revalidateOutOfStationPaths(session.user.id);
  }
  return result;
}

// ============================================================================
// ADMIN ACTIONS
// ============================================================================

export async function getAdminOutOfStationDashboardAction() {
  await requireAdminOosPermission("VIEW");
  return getAdminOutOfStationDashboardDataCore(db);
}

export async function searchMembersForOutOfStationAction(query: string) {
  await requireAdminOosPermission("MANAGE");
  const results = await searchMembersForOutOfStationCore(query, db);
  return JSON.parse(JSON.stringify(results));
}

export async function adminCreateOutOfStationAction(
  input: AdminCreateOutOfStationInput
) {
  const session = await auth();
  const actorUserId = await requireAdminOosPermission("MANAGE");
  const result = await adminCreateOutOfStationRequestCore(input, {
    userId: actorUserId,
    userName: session?.user?.name || session?.user?.email || "Administrator",
  });
  if (result.success) {
    revalidateOutOfStationPaths(result.request?.userId);
  }
  return result;
}

export async function adminApproveOutOfStationAction(params: {
  requestId: string;
  approvedDepartureDate?: string | null;
  approvedReturnDate?: string | null;
  adminRemarks?: string | null;
}) {
  const actorUserId = await requireAdminOosPermission("MANAGE");
  const result = await adminApproveOutOfStationRequestCore(params, actorUserId);
  if (result.success) {
    revalidateOutOfStationPaths(result.request?.userId);
  }
  return result;
}

export async function adminModifyOutOfStationDatesAction(params: {
  requestId: string;
  departureDate: string;
  returnDate: string;
  adminRemarks?: string | null;
  reason?: string | null;
}) {
  const actorUserId = await requireAdminOosPermission("MANAGE");
  const result = await adminModifyOutOfStationDatesCore(params, actorUserId);
  if (result.success) {
    revalidateOutOfStationPaths(result.request?.userId);
  }
  return result;
}

export async function adminRejectOutOfStationAction(params: {
  requestId: string;
  rejectionReason: string;
  adminRemarks?: string | null;
}) {
  const actorUserId = await requireAdminOosPermission("MANAGE");
  const result = await adminRejectOutOfStationRequestCore(params, actorUserId);
  if (result.success) {
    revalidateOutOfStationPaths(result.request?.userId);
  }
  return result;
}

export async function adminCancelOutOfStationAction(params: {
  requestId: string;
  cancellationReason?: string | null;
}) {
  const actorUserId = await requireAdminOosPermission("MANAGE");
  const result = await adminCancelOutOfStationRequestCore(params, actorUserId);
  if (result.success) {
    revalidateOutOfStationPaths(result.request?.userId);
  }
  return result;
}

export async function adminApproveServiceResumptionAction(params: {
  requestId: string;
  actualReturnDate?: string | null;
  adjustedPauseReturnDate?: string | null;
  adminRemarks?: string | null;
}) {
  const actorUserId = await requireAdminOosPermission("MANAGE");
  const result = await adminApproveServiceResumptionCore(params, actorUserId);
  if (result.success) {
    revalidateOutOfStationPaths(result.request?.userId);
  }
  return result;
}

export async function adminReviewEscortAction(params: {
  escortId: string;
  decision: "APPROVE" | "REJECT";
  rejectionReason?: string | null;
  addOnId?: string | null;
  quotedCharge?: number | null;
  chargeStatus?: string | null;
  confirmedPickupTime?: string | null;
  confirmedPickupLocation?: string | null;
  adminRemarks?: string | null;
}) {
  const actorUserId = await requireAdminOosPermission("MANAGE");
  const result = await adminReviewEscortRequestCore(params, actorUserId);
  if (result.success) {
    revalidateOutOfStationPaths(result.escort?.userId);
  }
  return result;
}

export async function adminAssignEscortEmployeeAction(params: {
  escortId: string;
  employeeId: string;
  confirmedPickupTime?: string | null;
  confirmedPickupLocation?: string | null;
  quotedCharge?: number | null;
  adminRemarks?: string | null;
}) {
  const actorUserId = await requireAdminOosPermission("MANAGE");
  const result = await adminAssignEscortEmployeeCore(params, actorUserId);
  if (result.success) {
    revalidateOutOfStationPaths(result.escort?.userId);
  }
  return result;
}

export async function adminUpdateEscortStatusAction(params: {
  escortId: string;
  status: string;
  completionRemarks?: string | null;
  adminRemarks?: string | null;
}) {
  const actorUserId = await requireAdminOosPermission("MANAGE");
  const result = await updateEscortStatusCore({
    ...params,
    actorType: "ADMIN",
    actorUserId,
  });
  if (result.success) {
    revalidateOutOfStationPaths(result.escort?.userId);
  }
  return result;
}

// ============================================================================
// EMPLOYEE PORTAL ACTIONS
// ============================================================================

export async function employeeGetAssignedEscortsAction() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  const employee = await db.employee.findUnique({
    where: { userId: session.user.id },
    select: { id: true, status: true },
  });
  if (!employee || employee.status !== "ACTIVE") {
    return [];
  }
  return getEmployeeEscortAssignmentsCore(employee.id, db);
}

export async function employeeUpdateEscortStatusAction(params: {
  escortId: string;
  status: "CONFIRMED" | "IN_PROGRESS" | "COMPLETED";
  completionRemarks?: string | null;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }
  const employee = await db.employee.findUnique({
    where: { userId: session.user.id },
    select: { id: true, status: true },
  });
  if (!employee || employee.status !== "ACTIVE") {
    return { success: false, error: "Active employee profile not found." };
  }
  const result = await updateEscortStatusCore({
    escortId: params.escortId,
    status: params.status,
    completionRemarks: params.completionRemarks,
    actorType: "EMPLOYEE",
    actorEmployeeId: employee.id,
    actorUserId: session.user.id,
  });
  if (result.success) {
    revalidateOutOfStationPaths(result.escort?.userId);
  }
  return result;
}
