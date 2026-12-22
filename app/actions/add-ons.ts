"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath, revalidateTag } from "next/cache";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS, PermissionCode } from "@/lib/auth/permissions";
import { RateLimitService } from "@/lib/services/rate-limit";
import {
  getAddOnCatalogCore,
  adminUpdateAddOnServiceCore,
  adminUpdateAddOnOptionPricingCore,
} from "@/lib/services/add-ons/catalog";
import {
  getCompanyTaxConfig,
  updateCompanyTaxConfigCore,
} from "@/lib/services/add-ons/tax-config";
import {
  previewAddOnQuoteCore,
  createAddOnPurchaseOrderCore,
  adminEditAddOnPurchaseCore,
  adminAdjustAddOnHoursCore,
  adminRefundAddOnPurchaseCore,
  getMemberAddOnsStateCore,
  getAdminAddOnsDashboardDataCore,
} from "@/lib/services/add-ons/purchases";
import { scheduleAddOnVisitCore } from "@/lib/services/add-ons/scheduling";
import {
  saveOhaVisitScheduleCore,
  updateSingleOhaVisitOccurrenceCore,
  type OhaScheduleSlotInput,
} from "@/lib/services/add-ons/oha-scheduling";
import { adminVerifyPayment, submitOfflinePayment } from "@/lib/services/payment";

async function requireAdminPermission(permissions: PermissionCode[]) {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }
  await AuthorizationService.requireAny(
    session.user.id,
    permissions,
    session.user.email
  );
  return {
    userId: session.user.id,
    email: session.user.email || null,
  };
}

export async function getPublicAddOnCatalogAction() {
  const [catalog, taxConfig] = await Promise.all([
    getAddOnCatalogCore({ includeInactive: false, publicOnly: true }, db),
    getCompanyTaxConfig(db),
  ]);
  return { success: true, catalog: catalog.addOns, taxConfig };
}

export async function previewAddOnQuoteAction(input: {
  addOnIdOrSlug: string;
  durationMonths?: number | null;
  quantity?: number | null;
}) {
  return previewAddOnQuoteCore(
    {
      addOnIdOrSlug: input.addOnIdOrSlug,
      durationMonths: input.durationMonths ?? undefined,
      quantity: input.quantity ?? undefined,
      allowAdminOnly: false,
    },
    db
  );
}

export async function getMemberAddOnsStateAction() {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Please sign in to view your add-on services." };
  }
  const state = await getMemberAddOnsStateCore(session.user.id, db);
  return { success: true, ...state };
}

export async function createMemberAddOnCheckoutAction(input: {
  addOnIdOrSlug: string;
  durationMonths?: number | null;
  quantity?: number | null;
  idempotencyKey?: string;
  notes?: string | null;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized. Please log in to purchase add-ons." };
  }

  await RateLimitService.checkLimit("FINANCIAL");

  const [activeSub, memberProfile] = await Promise.all([
    db.subscription.findFirst({
      where: { userId: session.user.id, status: { in: ["ACTIVE", "EXPIRING", "PAUSED", "SCHEDULED"] } },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    }),
    db.memberProfile.findUnique({
      where: { userId: session.user.id },
      select: { memberId: true },
    }),
  ]);

  if (!activeSub && !memberProfile?.memberId) {
    return {
      success: false,
      error:
        "Add-on services require an approved and active membership before self-checkout. Please submit a membership application for administrator review first.",
    };
  }

  const result = await createAddOnPurchaseOrderCore(
    {
      userId: session.user.id,
      subscriptionId: activeSub?.id || null,
      addOnIdOrSlug: input.addOnIdOrSlug,
      durationMonths: input.durationMonths ?? undefined,
      quantity: input.quantity ?? 1,
      source: "MEMBER_PORTAL",
      idempotencyKey: input.idempotencyKey,
      notes: input.notes || null,
      actorUserId: session.user.id,
    },
    db
  );

  if (result.success && result.invoice) {
    revalidatePath("/dashboard/add-ons");
    revalidatePath("/dashboard");
    return {
      success: true,
      purchaseId: result.purchase.id,
      invoiceId: result.invoice.id,
      checkoutUrl: `/checkout/${result.invoice.id}`,
    };
  }

  return result;
}

export async function getAdminAddOnsDashboardAction() {
  await requireAdminPermission([
    PERMISSIONS.PLAN_VIEW,
    PERMISSIONS.PLAN_MANAGE,
    PERMISSIONS.PAYMENT_VIEW,
    PERMISSIONS.INVOICE_VIEW,
  ]);

  const data = await getAdminAddOnsDashboardDataCore(db);
  return { success: true, ...data };
}

export async function adminUpdateAddOnServiceAction(input: {
  addOnId: string;
  name?: string;
  description?: string | null;
  active?: boolean;
  requiresScheduling?: boolean;
  allowMultipleActive?: boolean;
  taxMode?: "STANDARD_GST" | "EXEMPT" | "ZERO_RATED";
}) {
  const admin = await requireAdminPermission([PERMISSIONS.PLAN_MANAGE]);
  const res = await adminUpdateAddOnServiceCore(input, admin.userId, db);
  if (res.success) {
    try { (revalidateTag as any)("addon-catalog", "default"); } catch {}
    revalidatePath("/admin/add-ons");
    revalidatePath("/dashboard/add-ons");
    revalidatePath("/membership", "layout");
  }
  return res;
}

export async function adminUpdateAddOnOptionPricingAction(input: {
  optionId: string;
  baseAmount: number;
  taxRate?: number;
  active?: boolean;
  reason: string;
}) {
  const admin = await requireAdminPermission([PERMISSIONS.PLAN_MANAGE]);
  const res = await adminUpdateAddOnOptionPricingCore(input, admin.userId, db);
  if (res.success) {
    try { (revalidateTag as any)("addon-catalog", "default"); } catch {}
    revalidatePath("/admin/add-ons");
    revalidatePath("/dashboard/add-ons");
    revalidatePath("/membership", "layout");
  }
  return res;
}

export async function adminUpdateCompanyTaxConfigAction(input: {
  gstRegistered: boolean;
  gstin?: string | null;
  gstReviewStatus?: "PENDING_REVIEW" | "VERIFIED_GST_REGISTERED" | "NON_GST_EXEMPT";
  gstRatePercent?: number;
}) {
  const admin = await requireAdminPermission([
    PERMISSIONS.PLAN_MANAGE,
    PERMISSIONS.PAYMENT_VERIFY,
  ]);
  const res = await updateCompanyTaxConfigCore(
    {
      gstRegistered: input.gstRegistered,
      gstin: input.gstin,
      gstReviewStatus: input.gstReviewStatus,
      gstRatePercent: input.gstRatePercent,
    },
    admin.userId,
    db
  );
  if (res.success) {
    try { (revalidateTag as any)("addon-catalog", "default"); } catch {}
    revalidatePath("/admin/add-ons");
    revalidatePath("/dashboard/add-ons");
    revalidatePath("/membership", "layout");
  }
  return res;
}

export async function adminSearchMembersForAddOnAction(query: string) {
  await requireAdminPermission([
    PERMISSIONS.MEMBER_VIEW,
    PERMISSIONS.PLAN_VIEW,
    PERMISSIONS.PLAN_MANAGE,
  ]);

  const q = (query || "").trim();
  const users = await db.user.findMany({
    where: {
      role: "MEMBER",
      status: { not: "DELETED" },
      memberProfile: { isNot: null },
      OR: q
        ? [
            { email: { contains: q, mode: "insensitive" } },
            { name: { contains: q, mode: "insensitive" } },
            { memberProfile: { memberId: { contains: q, mode: "insensitive" } } },
            { memberProfile: { firstName: { contains: q, mode: "insensitive" } } },
            { memberProfile: { lastName: { contains: q, mode: "insensitive" } } },
            { memberProfile: { mobileNumber: { contains: q } } },
          ]
        : undefined,
    },
    include: {
      memberProfile: {
        select: {
          id: true,
          memberId: true,
          salutation: true,
          firstName: true,
          lastName: true,
          mobileNumber: true,
        },
      },
      subscriptions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          status: true,
          endDate: true,
          carePlan: { select: { name: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 25,
  });

  return {
    success: true,
    members: users.map((u) => {
      const p = u.memberProfile;
      const sub = u.subscriptions?.[0];
      return {
        userId: u.id,
        memberProfileId: p?.id || null,
        memberId: p?.memberId || null,
        fullName: p
          ? `${p.salutation ? p.salutation + " " : ""}${p.firstName} ${p.lastName}`.trim()
          : u.name || "Member",
        email: u.email || null,
        mobile: p?.mobileNumber || null,
        subscription: sub
          ? {
              id: sub.id,
              status: sub.status,
              planName: sub.carePlan?.name || "Care Plan",
              endDate: sub.endDate ? sub.endDate.toISOString() : null,
            }
          : null,
      };
    }),
  };
}

export async function adminCreateManualAddOnPurchaseAction(input: {
  userId: string;
  addOnIdOrSlug: string;
  durationMonths?: number | null;
  quantity?: number | null;
  serviceStartDate?: string | null;
  expiresAt?: string | null;
  notes?: string | null;
  adminRemarks?: string | null;
  markVerifiedOffline?: boolean;
  paymentReference?: string | null;
  initialScheduleSlots?: OhaScheduleSlotInput[] | null;
}) {
  const admin = await requireAdminPermission([
    PERMISSIONS.PLAN_MANAGE,
    PERMISSIONS.MEMBER_EDIT,
    PERMISSIONS.PAYMENT_VERIFY,
  ]);

  if (input.markVerifiedOffline) {
    await AuthorizationService.require(
      admin.userId,
      PERMISSIONS.PAYMENT_VERIFY,
      admin.email
    );
    if (!input.paymentReference?.trim()) {
      return {
        success: false,
        error: "Payment reference / UTR is required when marking payment verified immediately.",
      };
    }
  }

  const sub = await db.subscription.findFirst({
    where: { userId: input.userId },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  const orderRes = await createAddOnPurchaseOrderCore(
    {
      userId: input.userId,
      subscriptionId: sub?.id || null,
      addOnIdOrSlug: input.addOnIdOrSlug,
      durationMonths: input.durationMonths ?? undefined,
      quantity: input.quantity ?? 1,
      serviceStartDate: input.serviceStartDate ?? null,
      expiresAt: input.expiresAt ?? null,
      source: "ADMIN_MANUAL",
      notes: input.notes || null,
      adminRemarks: input.adminRemarks || null,
      actorUserId: admin.userId,
    },
    db
  );

  if (!orderRes.success || !orderRes.invoice) {
    return orderRes;
  }

  let scheduleWarning: string | null = null;
  if (input.markVerifiedOffline && input.paymentReference?.trim()) {
    const payment = await submitOfflinePayment(
      input.userId,
      orderRes.invoice.id,
      null,
      Number(orderRes.invoice.total),
      input.paymentReference.trim()
    );
    await adminVerifyPayment(payment.id, admin.userId);

    if (Array.isArray(input.initialScheduleSlots) && input.initialScheduleSlots.length > 0) {
      const schedRes = await saveOhaVisitScheduleCore(
        {
          purchaseId: orderRes.purchase.id,
          slots: input.initialScheduleSlots,
          effectiveStartDate: input.serviceStartDate ?? null,
          effectiveEndDate: input.expiresAt ?? null,
          confirmFutureVisitUpdates: true,
        },
        admin.userId,
        db
      );
      if (!schedRes.success) {
        scheduleWarning = schedRes.error || "Purchase created, but initial visit schedule could not be saved.";
      }
    }
  }

  revalidatePath("/admin/add-ons");
  revalidatePath("/admin/schedule");
  revalidatePath("/admin/care");
  revalidatePath(`/admin/members/${input.userId}`);
  revalidatePath("/dashboard/add-ons");
  revalidatePath("/dashboard");

  return {
    success: true,
    purchaseId: orderRes.purchase.id,
    invoiceId: orderRes.invoice.id,
    checkoutUrl: `/checkout/${orderRes.invoice.id}`,
    scheduleWarning,
  };
}

export async function adminEditAddOnPurchaseAction(input: {
  purchaseId: string;
  addOnId?: string | null;
  durationMonths?: number | null;
  serviceStartDate?: string | null;
  expiresAt?: string | null;
  totalHoursPurchased?: number | null;
  notes?: string | null;
  adminRemarks?: string | null;
  status?: string | null;
  reason: string;
  confirmSignificantChanges?: boolean;
  financialAdjustmentApproved?: boolean;
}) {
  const admin = await requireAdminPermission([
    PERMISSIONS.PLAN_MANAGE,
    PERMISSIONS.PAYMENT_VERIFY,
  ]);

  if (input.financialAdjustmentApproved) {
    await AuthorizationService.requireAny(
      admin.userId,
      [PERMISSIONS.PAYMENT_VERIFY, PERMISSIONS.PLAN_MANAGE],
      admin.email
    );
  }

  const res = await adminEditAddOnPurchaseCore(input, admin.userId, db);
  if (res.success && res.purchase) {
    revalidatePath("/admin/add-ons");
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/members/${res.purchase.userId}`);
    revalidatePath("/dashboard/add-ons");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/membership");
  }
  return res;
}

export async function adminAdjustAddOnHoursAction(input: {
  purchaseId: string;
  hoursDelta: number;
  reason: string;
}) {
  const admin = await requireAdminPermission([
    PERMISSIONS.PLAN_MANAGE,
    PERMISSIONS.CARE_VISIT_MANAGE,
  ]);
  const res = await adminAdjustAddOnHoursCore(input, admin.userId, db);
  if (res.success) {
    revalidatePath("/admin/add-ons");
    revalidatePath("/dashboard/add-ons");
  }
  return res;
}

export async function adminRefundAddOnPurchaseAction(input: {
  purchaseId: string;
  reason: string;
  refundAmount?: number;
}) {
  const admin = await requireAdminPermission([PERMISSIONS.PAYMENT_VERIFY]);
  const res = await adminRefundAddOnPurchaseCore(input, admin.userId);
  if (res.success) {
    revalidatePath("/admin/add-ons");
    revalidatePath("/dashboard/add-ons");
    revalidatePath("/admin/payments");
  }
  return res;
}

export async function adminScheduleAddOnVisitAction(input: {
  purchaseId: string;
  scheduledStartIso: string;
  scheduledEndIso: string;
  assignedEmpId?: string | null;
  operationalNotes?: string | null;
  approvedServiceHours?: number | null;
}) {
  const admin = await requireAdminPermission([
    PERMISSIONS.CARE_VISIT_MANAGE,
    PERMISSIONS.CARE_ASSIGNMENT_MANAGE,
  ]);
  const res = await scheduleAddOnVisitCore(
    {
      purchaseId: input.purchaseId,
      scheduledStart: new Date(input.scheduledStartIso),
      scheduledEnd: new Date(input.scheduledEndIso),
      assignedEmpId: input.assignedEmpId || null,
      operationalNotes: input.operationalNotes || null,
      approvedServiceHours: input.approvedServiceHours ?? null,
    },
    admin.userId,
    db
  );
  if (res.success) {
    revalidatePath("/admin/add-ons");
    revalidatePath("/admin/schedule");
    revalidatePath("/admin/care");
    revalidatePath("/employee/visits");
  }
  return res;
}

export async function adminSaveOhaVisitScheduleAction(input: {
  purchaseId: string;
  slots: OhaScheduleSlotInput[];
  effectiveStartDate?: string | null;
  effectiveEndDate?: string | null;
  confirmFutureVisitUpdates?: boolean;
}) {
  const admin = await requireAdminPermission([
    PERMISSIONS.CARE_VISIT_MANAGE,
    PERMISSIONS.CARE_ASSIGNMENT_MANAGE,
    PERMISSIONS.PLAN_MANAGE,
  ]);
  const res = await saveOhaVisitScheduleCore(input, admin.userId, db);
  if (res.success) {
    revalidatePath("/admin/add-ons");
    revalidatePath("/admin/schedule");
    revalidatePath("/admin/care");
    revalidatePath("/employee/visits");
    revalidatePath("/dashboard/add-ons");
    revalidatePath("/dashboard");
  }
  return res;
}

export async function adminUpdateSingleOhaVisitAction(input: {
  visitId: string;
  dateKey?: string;
  startTime?: string;
  durationMinutes?: number;
  assignedEmpId?: string | null;
  status?: string;
  notes?: string | null;
  cancellationReason?: string | null;
}) {
  const admin = await requireAdminPermission([
    PERMISSIONS.CARE_VISIT_MANAGE,
    PERMISSIONS.CARE_ASSIGNMENT_MANAGE,
    PERMISSIONS.PLAN_MANAGE,
  ]);
  const res = await updateSingleOhaVisitOccurrenceCore(input, admin.userId, db);
  if (res.success) {
    revalidatePath("/admin/add-ons");
    revalidatePath("/admin/schedule");
    revalidatePath("/admin/care");
    revalidatePath("/employee/visits");
    revalidatePath("/dashboard/add-ons");
  }
  return res;
}

export async function adminVerifyAddOnOfflinePaymentAction(input: {
  purchaseId: string;
  paymentReference: string;
  notes?: string | null;
}) {
  const admin = await requireAdminPermission([PERMISSIONS.PAYMENT_VERIFY]);
  const ref = (input.paymentReference || "").trim();
  if (!ref || ref.length < 3) {
    return {
      success: false,
      error: "A valid verified payment reference / UTR is required.",
    };
  }

  const purchase = await db.addOnPurchase.findUnique({
    where: { id: input.purchaseId },
    include: { invoice: true },
  });

  if (!purchase) {
    return { success: false, error: "Add-on purchase record not found." };
  }
  if (purchase.paymentStatus === "PAID") {
    return { success: false, error: "Purchase payment is already marked PAID." };
  }
  if (!purchase.invoiceId || !purchase.invoice) {
    return { success: false, error: "Purchase invoice not found for verification." };
  }

  try {
    const pendingPayment = await db.payment.findFirst({
      where: {
        invoiceId: purchase.invoiceId,
        status: "VERIFICATION_PENDING",
      },
      orderBy: { createdAt: "desc" },
    });

    if (pendingPayment) {
      await adminVerifyPayment(pendingPayment.id, admin.userId);
    } else {
      const payment = await submitOfflinePayment(
        purchase.userId,
        purchase.invoiceId,
        null,
        Number(purchase.invoice.total || purchase.totalAmount),
        ref
      );
      await adminVerifyPayment(payment.id, admin.userId);
    }

    if (input.notes?.trim()) {
      await db.addOnPurchase.update({
        where: { id: purchase.id },
        data: { adminRemarks: input.notes.trim() },
      });
    }

    revalidatePath("/admin/add-ons");
    revalidatePath("/admin/payments");
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/members/${purchase.userId}`);
    revalidatePath("/dashboard/add-ons");
    revalidatePath("/dashboard");

    return { success: true };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to verify payment for purchase.",
    };
  }
}
