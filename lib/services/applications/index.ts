import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { db as defaultDb } from "@/lib/db";
import { carePricingService } from "@/lib/services/care-plans";
import { taxService } from "@/lib/services/tax";
import { ensureAddOnCatalogSeeded, resolveAddOnServiceHours } from "@/lib/services/add-ons/catalog";
import { previewAddOnQuoteCore } from "@/lib/services/add-ons/purchases";
import { roundCurrency } from "@/lib/services/add-ons/tax-config";
import { logger } from "@/lib/logger";

import {
  APPLICATION_STATUS,
  APPLICATION_STATUS_LABELS,
  type ApplicationStatusType,
} from "./constants";

export {
  APPLICATION_STATUS,
  APPLICATION_STATUS_LABELS,
  type ApplicationStatusType,
};

export interface ApplicationAddOnSelectionInput {
  addOnIdOrSlug: string;
  durationMonths?: number | null;
  quantity?: number | null;
}

export interface SubmitApplicationInput {
  userId: string;
  planSlug: string;
  variantType: "SINGLE" | "COUPLE";
  months: number;
  addOns?: ApplicationAddOnSelectionInput[];
  applicantNotes?: string | null;
  saveAsDraft?: boolean;
  idempotencyKey?: string | null;
  correlationId?: string | null;
}

async function allocateApplicationNumber(tx: any): Promise<string> {
  if (tx.membershipApplicationSequence?.upsert) {
    const seq = await tx.membershipApplicationSequence.upsert({
      where: { id: "APP_SEQ" },
      update: { current: { increment: 1 } },
      create: { id: "APP_SEQ", current: 1001 },
    });
    return `APP-${seq.current}`;
  }
  return `APP-${Date.now()}-${Math.floor(Math.random() * 999)}`;
}

function generateTempApplicationInvoiceRef(): string {
  const ts = Date.now();
  const rnd = Math.floor(Math.random() * 10000)
    .toString()
    .padStart(4, "0");
  return `INV-APP-${ts}-${rnd}`;
}

function safeCompareTokens(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Resolves authoritative server pricing for a membership plan + optional add-ons.
 */
async function resolveAuthoritativePackagePricing(
  params: {
    planSlug: string;
    variantType: "SINGLE" | "COUPLE";
    months: number;
    addOns?: ApplicationAddOnSelectionInput[];
  },
  database: any
) {
  const carePlan = await database.carePlan.findFirst({
    where: { slug: params.planSlug, active: true },
  });
  if (!carePlan) {
    throw new Error(`Care plan '${params.planSlug}' is not available.`);
  }

  const planPricing = await carePricingService.lookupPrice({
    planSlug: params.planSlug,
    variantType: params.variantType,
    months: Number(params.months),
  });
  const planTax = await taxService.calculateCarePlanTax(planPricing);

  await ensureAddOnCatalogSeeded(database);
  const dedupedAddOns = new Map<string, ApplicationAddOnSelectionInput>();
  for (const rawItem of params.addOns || []) {
    const key = String(rawItem?.addOnIdOrSlug || "").trim();
    if (key) dedupedAddOns.set(key, rawItem);
  }

  const quotedAddOns: Array<{
    addOn: any;
    option: any;
    quantity: number;
    quote: any;
    unitHours: number | null;
    totalHoursPurchased: number | null;
  }> = [];

  for (const item of dedupedAddOns.values()) {
    const qRes = await previewAddOnQuoteCore(
      {
        addOnIdOrSlug: item.addOnIdOrSlug,
        durationMonths: item.durationMonths ?? undefined,
        quantity: item.quantity ?? 1,
        allowAdminOnly: false,
      },
      database
    );
    if (!qRes.success) {
      throw new Error(qRes.error);
    }
    const { unitHours, totalHoursPurchased } = resolveAddOnServiceHours({
      addOn: qRes.addOn,
      option: qRes.option,
      quantity: qRes.quantity,
    });
    quotedAddOns.push({
      addOn: qRes.addOn,
      option: qRes.option,
      quantity: qRes.quantity,
      quote: qRes.quote,
      unitHours,
      totalHoursPurchased,
    });
  }

  const addOnsBase = roundCurrency(
    quotedAddOns.reduce((sum, q) => sum + Number(q.quote.baseAmount), 0)
  );
  const addOnsTax = roundCurrency(
    quotedAddOns.reduce((sum, q) => sum + Number(q.quote.taxAmount), 0)
  );
  const addOnsTotal = roundCurrency(
    quotedAddOns.reduce((sum, q) => sum + Number(q.quote.totalAmount), 0)
  );
  const grandTotal = roundCurrency(planTax.total + addOnsTotal);

  return {
    carePlan,
    planPricing,
    planTax,
    quotedAddOns,
    addOnsBase,
    addOnsTax,
    addOnsTotal,
    grandTotal,
  };
}

/**
 * Customer Step 1-2: Submits a Membership Application (+ optional Add-Ons) WITHOUT
 * creating any payable Invoice or Razorpay Order. Admin approval is mandatory before payment.
 */
export async function submitMembershipApplicationCore(
  input: SubmitApplicationInput,
  database: any = defaultDb
) {
  const correlationId =
    input.correlationId?.trim() ||
    `app_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const idempotencyKey = input.idempotencyKey?.trim() || null;

  try {
    if (idempotencyKey) {
      const existing = await database.membershipApplication.findUnique({
        where: { idempotencyKey },
        include: { addOns: true, carePlan: true },
      });
      if (existing) {
        if (existing.userId !== input.userId) {
          return { success: false as const, error: "Unauthorized idempotency reference.", correlationId };
        }
        return {
          success: true as const,
          reusedExisting: true,
          correlationId,
          application: existing,
        };
      }
    }

    const user = await database.user.findUnique({
      where: { id: input.userId },
      include: { memberProfile: true },
    });

    if (!user) {
      return { success: false as const, error: "User account not found.", correlationId };
    }
    if (user.status !== "ACTIVE") {
      return {
        success: false as const,
        error: "Please verify your email address before submitting your application.",
        correlationId,
      };
    }

    // Prevent duplicate concurrent active/pending applications for identical user + plan
    const existingPending = await database.membershipApplication.findFirst({
      where: {
        userId: user.id,
        status: {
          in: [
            APPLICATION_STATUS.SUBMITTED,
            APPLICATION_STATUS.UNDER_REVIEW,
            APPLICATION_STATUS.ADDITIONAL_INFO_REQUIRED,
            APPLICATION_STATUS.MODIFIED_PENDING_ACKNOWLEDGEMENT,
            APPLICATION_STATUS.APPROVED_PENDING_PAYMENT,
            APPLICATION_STATUS.PAYMENT_PROCESSING,
          ],
        },
      },
      include: { addOns: true, carePlan: true },
      orderBy: { createdAt: "desc" },
    });

    if (existingPending && !input.saveAsDraft) {
      return {
        success: false as const,
        error: `You already have an active membership application (${existingPending.applicationNumber} — ${
          APPLICATION_STATUS_LABELS[existingPending.status] || existingPending.status
        }). Track or update it inside My Applications.`,
        existingApplicationId: existingPending.id,
        correlationId,
      };
    }

    const resolved = await resolveAuthoritativePackagePricing(
      {
        planSlug: input.planSlug,
        variantType: input.variantType,
        months: Number(input.months),
        addOns: input.addOns,
      },
      database
    );

    const status = input.saveAsDraft
      ? APPLICATION_STATUS.DRAFT
      : APPLICATION_STATUS.SUBMITTED;
    const now = new Date();

    const application = await database.$transaction(async (tx: any) => {
      const applicationNumber = await allocateApplicationNumber(tx);

      const created = await tx.membershipApplication.create({
        data: {
          applicationNumber,
          userId: user.id,
          carePlanId: resolved.carePlan.id,
          carePlanSlug: resolved.planPricing.planSlug,
          planNameSnapshot: resolved.planPricing.planName,
          variantType: resolved.planPricing.variantType,
          durationMonths: resolved.planPricing.months,
          proposedPlanBase:
            resolved.planTax.subtotal !== null
              ? new Prisma.Decimal(resolved.planTax.subtotal)
              : null,
          proposedPlanTax:
            resolved.planTax.taxAmount !== null
              ? new Prisma.Decimal(resolved.planTax.taxAmount)
              : null,
          proposedPlanTotal: new Prisma.Decimal(resolved.planTax.total),
          proposedAddOnsBase: new Prisma.Decimal(resolved.addOnsBase),
          proposedAddOnsTax: new Prisma.Decimal(resolved.addOnsTax),
          proposedAddOnsTotal: new Prisma.Decimal(resolved.addOnsTotal),
          proposedTotal: new Prisma.Decimal(resolved.grandTotal),
          status,
          applicantNotes: input.applicantNotes?.trim() || null,
          idempotencyKey,
          submittedAt: input.saveAsDraft ? null : now,
          addOns: {
            create: resolved.quotedAddOns.map((q) => ({
              addOnId: q.addOn.id,
              durationOptionId: q.option.id,
              addOnNameSnapshot: q.addOn.name,
              billingModel: q.addOn.billingModel,
              durationMonths:
                q.addOn.billingModel === "RECURRING_DURATION"
                  ? q.option.durationMonths
                  : null,
              quantity: q.quantity,
              unitHours: q.unitHours,
              totalHoursPurchased: q.totalHoursPurchased,
              baseAmount: new Prisma.Decimal(q.quote.baseAmount),
              taxRate: new Prisma.Decimal(q.quote.taxRate),
              taxAmount: new Prisma.Decimal(q.quote.taxAmount),
              totalAmount: new Prisma.Decimal(q.quote.totalAmount),
              gstRegisteredAtQuote: Boolean(q.quote.gstRegistered),
              gstinSnapshot: q.quote.gstinSnapshot || null,
              taxTreatmentSnapshot: q.quote.taxTreatment || "NON_GST_SERVICE_INVOICE",
            })),
          },
        },
        include: { addOns: true, carePlan: true },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: input.saveAsDraft
            ? "MEMBERSHIP_APPLICATION_DRAFT_SAVED"
            : "MEMBERSHIP_APPLICATION_SUBMITTED",
          entityType: "MembershipApplication",
          entityId: created.id,
          metadata: {
            correlationId,
            applicationNumber,
            planSlug: resolved.planPricing.planSlug,
            variantType: resolved.planPricing.variantType,
            months: resolved.planPricing.months,
            addOnCount: resolved.quotedAddOns.length,
            proposedTotal: resolved.grandTotal,
          },
        },
      });

      return created;
    });

    logger.info("MEMBERSHIP_APPLICATION_SUBMITTED", {
      correlationId,
      applicationId: application.id,
      applicationNumber: application.applicationNumber,
      userId: user.id,
      status,
      proposedTotal: resolved.grandTotal,
    });

    return {
      success: true as const,
      reusedExisting: false,
      correlationId,
      application,
    };
  } catch (err: any) {
    logger.error("MEMBERSHIP_APPLICATION_SUBMIT_FAILED", {
      correlationId,
      userId: input.userId,
      error: err?.message || String(err),
    });
    return {
      success: false as const,
      error: err?.message || "Unable to submit membership application.",
      correlationId,
    };
  }
}

export async function submitDraftApplicationCore(
  applicationId: string,
  userId: string,
  applicantNotes?: string | null,
  database: any = defaultDb
) {
  const app = await database.membershipApplication.findUnique({
    where: { id: applicationId },
    include: { addOns: true },
  });
  if (!app || app.userId !== userId) {
    return { success: false, error: "Application not found." };
  }
  if (app.status !== APPLICATION_STATUS.DRAFT) {
    return { success: false, error: "Only draft applications can be submitted." };
  }

  const now = new Date();
  const updated = await database.$transaction(async (tx: any) => {
    const row = await tx.membershipApplication.update({
      where: { id: app.id },
      data: {
        status: APPLICATION_STATUS.SUBMITTED,
        submittedAt: now,
        ...(applicantNotes !== undefined
          ? { applicantNotes: applicantNotes?.trim() || null }
          : {}),
      },
      include: { addOns: true, carePlan: true },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "MEMBERSHIP_APPLICATION_SUBMITTED",
        entityType: "MembershipApplication",
        entityId: app.id,
        metadata: { applicationNumber: app.applicationNumber, fromDraft: true },
      },
    });
    return row;
  });

  return { success: true, application: updated };
}

export async function submitAdditionalInfoResponseCore(
  applicationId: string,
  userId: string,
  responseText: string,
  database: any = defaultDb
) {
  const clean = String(responseText || "").trim();
  if (!clean) {
    return { success: false, error: "Please provide the requested information." };
  }

  const app = await database.membershipApplication.findUnique({
    where: { id: applicationId },
  });
  if (!app || app.userId !== userId) {
    return { success: false, error: "Application not found." };
  }
  if (app.status !== APPLICATION_STATUS.ADDITIONAL_INFO_REQUIRED) {
    return {
      success: false,
      error: "This application is not currently awaiting additional information.",
    };
  }

  const now = new Date();
  const updated = await database.$transaction(async (tx: any) => {
    const row = await tx.membershipApplication.update({
      where: { id: app.id },
      data: {
        additionalInfoResponse: clean,
        additionalInfoSubmittedAt: now,
        status: APPLICATION_STATUS.UNDER_REVIEW,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "APPLICATION_ADDITIONAL_INFO_SUBMITTED",
        entityType: "MembershipApplication",
        entityId: app.id,
        metadata: { applicationNumber: app.applicationNumber },
      },
    });
    return row;
  });

  return { success: true, application: updated };
}

/**
 * Customer explicitly acknowledges package/add-on changes made by Admin after approval.
 * Transitions MODIFIED_PENDING_ACKNOWLEDGEMENT -> UNDER_REVIEW so fresh Admin approval is required.
 */
export async function acknowledgeModifiedApplicationCore(
  applicationId: string,
  userId: string,
  database: any = defaultDb
) {
  const app = await database.membershipApplication.findUnique({
    where: { id: applicationId },
  });
  if (!app || app.userId !== userId) {
    return { success: false, error: "Application not found." };
  }
  if (app.status !== APPLICATION_STATUS.MODIFIED_PENDING_ACKNOWLEDGEMENT) {
    return {
      success: false,
      error: "No pending package modification requires acknowledgement.",
    };
  }

  const now = new Date();
  const updated = await database.$transaction(async (tx: any) => {
    const row = await tx.membershipApplication.update({
      where: { id: app.id },
      data: {
        modifiedAfterApproval: false,
        customerAcknowledgedAt: now,
        paymentToken: null,
        status: APPLICATION_STATUS.UNDER_REVIEW,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "APPLICATION_MODIFICATION_ACKNOWLEDGED",
        entityType: "MembershipApplication",
        entityId: app.id,
        metadata: {
          applicationNumber: app.applicationNumber,
          acknowledgedTotal: Number(app.proposedTotal),
        },
      },
    });
    return row;
  });

  return { success: true, application: updated };
}

export async function cancelApplicationCore(
  applicationId: string,
  actorUserId: string,
  reason?: string | null,
  database: any = defaultDb,
  isAdmin: boolean = false
) {
  const app = await database.membershipApplication.findUnique({
    where: { id: applicationId },
    include: { invoice: true },
  });
  if (!app || (!isAdmin && app.userId !== actorUserId)) {
    return { success: false, error: "Application not found." };
  }

  if (
    app.status === APPLICATION_STATUS.PAYMENT_SUCCESSFUL ||
    app.status === APPLICATION_STATUS.REJECTED ||
    app.status === APPLICATION_STATUS.CANCELLED
  ) {
    return {
      success: false,
      error: `Cannot cancel an application with status ${app.status}.`,
    };
  }

  const updated = await database.$transaction(async (tx: any) => {
    const row = await tx.membershipApplication.update({
      where: { id: app.id },
      data: {
        status: APPLICATION_STATUS.CANCELLED,
        paymentToken: null,
        ...(reason?.trim() ? { adminNotes: reason.trim() } : {}),
      },
    });

    if (app.invoice && app.invoice.paymentStatus !== "PAID") {
      await tx.invoice.update({
        where: { id: app.invoice.id },
        data: { status: "VOID" },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId,
        action: "APPLICATION_CANCELLED",
        entityType: "MembershipApplication",
        entityId: app.id,
        metadata: {
          applicationNumber: app.applicationNumber,
          cancelledBy: isAdmin ? "ADMIN" : "APPLICANT",
          reason: reason?.trim() || null,
        },
      },
    });

    return row;
  });

  return { success: true, application: updated };
}

export async function adminMarkApplicationUnderReviewCore(
  applicationId: string,
  adminUserId: string,
  notes?: string | null,
  database: any = defaultDb
) {
  const app = await database.membershipApplication.findUnique({
    where: { id: applicationId },
  });
  if (!app) {
    return { success: false, error: "Application not found." };
  }
  if (
    ![APPLICATION_STATUS.SUBMITTED, APPLICATION_STATUS.UNDER_REVIEW].includes(app.status)
  ) {
    return {
      success: false,
      error: `Cannot move application from ${app.status} to Under Review.`,
    };
  }

  const now = new Date();
  const updated = await database.$transaction(async (tx: any) => {
    const row = await tx.membershipApplication.update({
      where: { id: app.id },
      data: {
        status: APPLICATION_STATUS.UNDER_REVIEW,
        reviewedById: adminUserId,
        reviewedAt: now,
        ...(notes !== undefined ? { adminNotes: notes?.trim() || null } : {}),
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: "APPLICATION_UNDER_REVIEW",
        entityType: "MembershipApplication",
        entityId: app.id,
        metadata: { applicationNumber: app.applicationNumber },
      },
    });
    return row;
  });

  return { success: true, application: updated };
}

export async function adminRequestAdditionalInfoCore(
  applicationId: string,
  adminUserId: string,
  requestMessage: string,
  database: any = defaultDb
) {
  const cleanMsg = String(requestMessage || "").trim();
  if (!cleanMsg) {
    return { success: false, error: "Please specify what additional information is needed." };
  }

  const app = await database.membershipApplication.findUnique({
    where: { id: applicationId },
  });
  if (!app) {
    return { success: false, error: "Application not found." };
  }
  if (
    ![
      APPLICATION_STATUS.SUBMITTED,
      APPLICATION_STATUS.UNDER_REVIEW,
      APPLICATION_STATUS.ADDITIONAL_INFO_REQUIRED,
    ].includes(app.status)
  ) {
    return {
      success: false,
      error: `Cannot request additional info when status is ${app.status}.`,
    };
  }

  const now = new Date();
  const updated = await database.$transaction(async (tx: any) => {
    const row = await tx.membershipApplication.update({
      where: { id: app.id },
      data: {
        status: APPLICATION_STATUS.ADDITIONAL_INFO_REQUIRED,
        additionalInfoRequest: cleanMsg,
        reviewedById: adminUserId,
        reviewedAt: now,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: "APPLICATION_ADDITIONAL_INFO_REQUESTED",
        entityType: "MembershipApplication",
        entityId: app.id,
        metadata: {
          applicationNumber: app.applicationNumber,
          requestMessage: cleanMsg,
        },
      },
    });
    return row;
  });

  return { success: true, application: updated };
}

/**
 * Allows an authorised admin to modify the selected plan or add-ons.
 * If modified AFTER prior approval, invalidates the previous approval + unpaid invoice,
 * clears paymentToken, sets modifiedAfterApproval=true, and requires new customer acknowledgement
 * and fresh admin approval before payment can be enabled again.
 */
export async function adminModifyApplicationPackageCore(
  input: {
    applicationId: string;
    adminUserId: string;
    planSlug: string;
    variantType: "SINGLE" | "COUPLE";
    months: number;
    addOns?: ApplicationAddOnSelectionInput[];
    adminNotes?: string | null;
  },
  database: any = defaultDb
) {
  const app = await database.membershipApplication.findUnique({
    where: { id: input.applicationId },
    include: { addOns: true, invoice: true },
  });
  if (!app) {
    return { success: false, error: "Application not found." };
  }
  if (
    [
      APPLICATION_STATUS.PAYMENT_SUCCESSFUL,
      APPLICATION_STATUS.REJECTED,
      APPLICATION_STATUS.CANCELLED,
    ].includes(app.status)
  ) {
    return {
      success: false,
      error: `Cannot modify application in ${app.status} state.`,
    };
  }

  const resolved = await resolveAuthoritativePackagePricing(
    {
      planSlug: input.planSlug,
      variantType: input.variantType,
      months: Number(input.months),
      addOns: input.addOns,
    },
    database
  );

  const wasPreviouslyApproved =
    Boolean(app.approvedAt) ||
    [
      APPLICATION_STATUS.APPROVED_PENDING_PAYMENT,
      APPLICATION_STATUS.PAYMENT_PROCESSING,
    ].includes(app.status);

  const nextStatus = wasPreviouslyApproved
    ? APPLICATION_STATUS.MODIFIED_PENDING_ACKNOWLEDGEMENT
    : APPLICATION_STATUS.UNDER_REVIEW;

  const now = new Date();
  const updated = await database.$transaction(async (tx: any) => {
    if (typeof tx.membershipApplicationAddOn?.deleteMany === "function") {
      await tx.membershipApplicationAddOn.deleteMany({
        where: { applicationId: app.id },
      });
    }

    const row = await tx.membershipApplication.update({
      where: { id: app.id },
      data: {
        carePlanId: resolved.carePlan.id,
        carePlanSlug: resolved.planPricing.planSlug,
        planNameSnapshot: resolved.planPricing.planName,
        variantType: resolved.planPricing.variantType,
        durationMonths: resolved.planPricing.months,
        proposedPlanBase:
          resolved.planTax.subtotal !== null
            ? new Prisma.Decimal(resolved.planTax.subtotal)
            : null,
        proposedPlanTax:
          resolved.planTax.taxAmount !== null
            ? new Prisma.Decimal(resolved.planTax.taxAmount)
            : null,
        proposedPlanTotal: new Prisma.Decimal(resolved.planTax.total),
        proposedAddOnsBase: new Prisma.Decimal(resolved.addOnsBase),
        proposedAddOnsTax: new Prisma.Decimal(resolved.addOnsTax),
        proposedAddOnsTotal: new Prisma.Decimal(resolved.addOnsTotal),
        proposedTotal: new Prisma.Decimal(resolved.grandTotal),
        status: nextStatus,
        reviewedById: input.adminUserId,
        reviewedAt: now,
        ...(input.adminNotes !== undefined
          ? { adminNotes: input.adminNotes?.trim() || null }
          : {}),
        ...(wasPreviouslyApproved
          ? {
              modifiedAfterApproval: true,
              customerAcknowledgedAt: null,
              paymentToken: null,
              approvedById: null,
              approvedAt: null,
              approvalExpiresAt: null,
              approvedPlanTotal: null,
              approvedAddOnsTotal: null,
              approvedTotal: null,
            }
          : {}),
        addOns: {
          create: resolved.quotedAddOns.map((q) => ({
            addOnId: q.addOn.id,
            durationOptionId: q.option.id,
            addOnNameSnapshot: q.addOn.name,
            billingModel: q.addOn.billingModel,
            durationMonths:
              q.addOn.billingModel === "RECURRING_DURATION"
                ? q.option.durationMonths
                : null,
            quantity: q.quantity,
            unitHours: q.unitHours,
            totalHoursPurchased: q.totalHoursPurchased,
            baseAmount: new Prisma.Decimal(q.quote.baseAmount),
            taxRate: new Prisma.Decimal(q.quote.taxRate),
            taxAmount: new Prisma.Decimal(q.quote.taxAmount),
            totalAmount: new Prisma.Decimal(q.quote.totalAmount),
            gstRegisteredAtQuote: Boolean(q.quote.gstRegistered),
            gstinSnapshot: q.quote.gstinSnapshot || null,
            taxTreatmentSnapshot: q.quote.taxTreatment || "NON_GST_SERVICE_INVOICE",
          })),
        },
      },
      include: { addOns: true, carePlan: true },
    });

    // Invalidate any unpaid invoice created under the superseded approval
    if (app.invoice && app.invoice.paymentStatus !== "PAID") {
      await tx.invoice.update({
        where: { id: app.invoice.id },
        data: { status: "VOID", applicationId: null },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: input.adminUserId,
        action: "APPLICATION_MODIFIED_BY_ADMIN",
        entityType: "MembershipApplication",
        entityId: app.id,
        metadata: {
          applicationNumber: app.applicationNumber,
          previousTotal: Number(app.proposedTotal),
          newTotal: resolved.grandTotal,
          wasPreviouslyApproved,
          nextStatus,
        },
      },
    });

    return row;
  });

  return { success: true, wasPreviouslyApproved, application: updated };
}

/**
 * Admin Approval Step (MANDATORY BEFORE PAYMENT):
 * Locks authoritative approved pricing, generates a single-application cryptographic paymentToken,
 * creates an ISSUED Invoice + linked pending AddOnPurchase items, and unlocks Razorpay payment access.
 */
export async function adminApproveApplicationCore(
  input: {
    applicationId: string;
    adminUserId: string;
    adminNotes?: string | null;
    validityDays?: number;
  },
  database: any = defaultDb
) {
  const app = await database.membershipApplication.findUnique({
    where: { id: input.applicationId },
    include: {
      addOns: { include: { addOn: true, durationOption: true } },
      user: { include: { memberProfile: true } },
      invoice: { include: { lineItems: true } },
    },
  });

  if (!app) {
    return { success: false, error: "Application not found." };
  }

  if (app.status === APPLICATION_STATUS.DRAFT) {
    return { success: false, error: "Cannot approve an unsubmitted DRAFT application." };
  }
  if (app.status === APPLICATION_STATUS.REJECTED || app.status === APPLICATION_STATUS.CANCELLED) {
    return { success: false, error: `Cannot approve an application that is ${app.status}.` };
  }
  if (app.status === APPLICATION_STATUS.PAYMENT_SUCCESSFUL) {
    return { success: false, error: "This application has already been paid and completed." };
  }
  if (app.status === APPLICATION_STATUS.ADDITIONAL_INFO_REQUIRED) {
    return {
      success: false,
      error: "Applicant must submit requested additional information before approval.",
    };
  }
  if (
    app.status === APPLICATION_STATUS.MODIFIED_PENDING_ACKNOWLEDGEMENT ||
    (app.modifiedAfterApproval && !app.customerAcknowledgedAt)
  ) {
    return {
      success: false,
      error: "Applicant must acknowledge the modified package before approval.",
    };
  }

  const now = new Date();
  if (
    app.status === APPLICATION_STATUS.APPROVED_PENDING_PAYMENT &&
    app.invoice &&
    app.paymentToken &&
    (!app.approvalExpiresAt || new Date(app.approvalExpiresAt) > now)
  ) {
    return {
      success: true,
      alreadyApproved: true,
      application: app,
      invoice: app.invoice,
      paymentToken: app.paymentToken,
    };
  }

  // Re-verify authoritative server catalog pricing upon approval
  const resolved = await resolveAuthoritativePackagePricing(
    {
      planSlug: app.carePlanSlug,
      variantType: app.variantType as "SINGLE" | "COUPLE",
      months: app.durationMonths,
      addOns: (app.addOns || []).map((a: any) => ({
        addOnIdOrSlug: a.addOnId,
        durationMonths: a.durationMonths,
        quantity: a.quantity,
      })),
    },
    database
  );

  const validityDays = Math.max(1, Math.min(30, input.validityDays || 7));
  const approvalExpiresAt = new Date(now.getTime() + validityDays * 86_400_000);
  const paymentToken = crypto.randomBytes(24).toString("hex");

  const combinedSubtotal =
    resolved.planTax.subtotal !== null
      ? roundCurrency(resolved.planTax.subtotal + resolved.addOnsBase)
      : resolved.addOnsTotal > 0
      ? roundCurrency(resolved.planTax.total + resolved.addOnsBase)
      : null;
  const combinedTax =
    resolved.planTax.taxAmount !== null
      ? roundCurrency(resolved.planTax.taxAmount + resolved.addOnsTax)
      : resolved.addOnsTax > 0
      ? resolved.addOnsTax
      : null;
  const approvedTotal = resolved.grandTotal;

  const anyGstInvoice = resolved.quotedAddOns.some(
    (q) => q.quote.isGstTaxInvoice && q.quote.gstinSnapshot
  );
  const gstinSnapshot =
    resolved.quotedAddOns.find((q) => q.quote.gstinSnapshot)?.quote.gstinSnapshot || null;
  const taxTreatmentNote = resolved.quotedAddOns.some((q) => !q.quote.gstRegistered)
    ? "Service Invoice (Non-GST Billing unless GSTIN configured)."
    : null;

  const customerName = app.user?.memberProfile?.firstName
    ? [
        app.user.memberProfile.salutation,
        app.user.memberProfile.firstName,
        app.user.memberProfile.lastName,
      ]
        .filter(Boolean)
        .join(" ")
        .trim()
    : app.user?.name || "Applicant";

  const { updatedApp, invoice } = await database.$transaction(async (tx: any) => {
    // Void stale unpaid invoice if regenerating
    if (app.invoice && app.invoice.paymentStatus !== "PAID") {
      await tx.invoice.update({
        where: { id: app.invoice.id },
        data: { status: "VOID", applicationId: null },
      });
    }

    const updated = await tx.membershipApplication.update({
      where: { id: app.id },
      data: {
        status: APPLICATION_STATUS.APPROVED_PENDING_PAYMENT,
        approvedById: input.adminUserId,
        approvedAt: now,
        approvalExpiresAt,
        paymentToken,
        modifiedAfterApproval: false,
        approvedPlanTotal: new Prisma.Decimal(resolved.planTax.total),
        approvedAddOnsTotal: new Prisma.Decimal(resolved.addOnsTotal),
        approvedTotal: new Prisma.Decimal(approvedTotal),
        ...(input.adminNotes !== undefined
          ? { adminNotes: input.adminNotes?.trim() || null }
          : {}),
      },
      include: { addOns: true, carePlan: true },
    });

    const ref = generateTempApplicationInvoiceRef();
    const createdInvoice = await tx.invoice.create({
      data: {
        referenceNumber: ref,
        userId: app.userId,
        planId: resolved.planPricing.planSlug,
        carePlanSlug: resolved.planPricing.planSlug,
        variantType: resolved.planPricing.variantType,
        durationMonths: resolved.planPricing.months,
        source: "APPLICATION_APPROVED",
        applicationId: app.id,
        idempotencyKey: `app-approved-${app.id}-${paymentToken.slice(0, 12)}`,
        customerName,
        customerEmail: app.user?.email || null,
        customerAddress: app.user?.memberProfile?.serviceAddress || null,
        customerPhone: app.user?.memberProfile?.mobileNumber || null,
        subtotal: combinedSubtotal !== null ? new Prisma.Decimal(combinedSubtotal) : null,
        taxAmount: combinedTax !== null ? new Prisma.Decimal(combinedTax) : null,
        total: new Prisma.Decimal(approvedTotal),
        currency: "INR",
        status: "ISSUED",
        paymentStatus: "UNPAID",
        isGstTaxInvoice: anyGstInvoice,
        gstinSnapshot,
        taxTreatmentNote,
        lineItems: {
          create: [
            {
              description: `${resolved.planPricing.planName} - ${resolved.planPricing.variantType} (${resolved.planPricing.months} Month${resolved.planPricing.months > 1 ? "s" : ""})`,
              planName: resolved.planPricing.planName,
              variantType: resolved.planPricing.variantType,
              durationMonths: resolved.planPricing.months,
              discountNote: resolved.planPricing.discountNote,
              quantity: 1,
              unitPrice: new Prisma.Decimal(resolved.planTax.subtotal ?? resolved.planTax.total),
              discount: new Prisma.Decimal(0),
              taxClassification: "CARE_PLAN_GST",
              taxRateApplied:
                resolved.planTax.taxRateApplied !== null
                  ? new Prisma.Decimal(resolved.planTax.taxRateApplied)
                  : new Prisma.Decimal(0),
              taxAmount:
                resolved.planTax.taxAmount !== null
                  ? new Prisma.Decimal(resolved.planTax.taxAmount)
                  : null,
              lineTotal: new Prisma.Decimal(resolved.planTax.total),
            },
            ...resolved.quotedAddOns.map((q) => {
              const labelSuffix =
                q.addOn.billingModel === "RECURRING_DURATION"
                  ? `${q.option.durationMonths} Month${q.option.durationMonths > 1 ? "s" : ""}`
                  : q.addOn.billingModel === "ADHOC_HOURLY"
                  ? `${q.quantity} Hour${q.quantity > 1 ? "s" : ""}`
                  : `${q.totalHoursPurchased || 10} Hours Package`;
              return {
                description: `Add-on Service: ${q.addOn.name} (${labelSuffix})`,
                planName: q.addOn.name,
                variantType: q.addOn.billingModel,
                durationMonths:
                  q.addOn.billingModel === "RECURRING_DURATION"
                    ? q.option.durationMonths
                    : null,
                discountNote:
                  q.totalHoursPurchased !== null
                    ? `Service Hours Included: ${q.totalHoursPurchased} hrs`
                    : null,
                quantity: q.quantity,
                unitPrice: new Prisma.Decimal(roundCurrency(q.quote.baseAmount / q.quantity)),
                discount: new Prisma.Decimal(0),
                taxClassification: q.quote.taxTreatment,
                taxRateApplied: new Prisma.Decimal(q.quote.taxRate),
                taxAmount: new Prisma.Decimal(q.quote.taxAmount),
                lineTotal: new Prisma.Decimal(q.quote.totalAmount),
              };
            }),
          ],
        },
      },
      include: { lineItems: true },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: input.adminUserId,
        action: "APPLICATION_APPROVED",
        entityType: "MembershipApplication",
        entityId: app.id,
        metadata: {
          applicationNumber: app.applicationNumber,
          invoiceId: createdInvoice.id,
          approvedTotal,
          approvalExpiresAt: approvalExpiresAt.toISOString(),
        },
      },
    });

    return { updatedApp: updated, invoice: createdInvoice };
  });

  logger.info("MEMBERSHIP_APPLICATION_APPROVED", {
    applicationId: app.id,
    applicationNumber: app.applicationNumber,
    invoiceId: invoice.id,
    approvedTotal,
    adminUserId: input.adminUserId,
  });

  return {
    success: true,
    alreadyApproved: false,
    application: updatedApp,
    invoice,
    paymentToken,
  };
}

export async function adminRejectApplicationCore(
  applicationId: string,
  adminUserId: string,
  reason: string,
  database: any = defaultDb
) {
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) {
    return { success: false, error: "A rejection reason is mandatory." };
  }

  const app = await database.membershipApplication.findUnique({
    where: { id: applicationId },
    include: { invoice: true },
  });
  if (!app) {
    return { success: false, error: "Application not found." };
  }
  if (app.status === APPLICATION_STATUS.PAYMENT_SUCCESSFUL) {
    return { success: false, error: "Cannot reject an already paid application." };
  }

  const now = new Date();
  const updated = await database.$transaction(async (tx: any) => {
    const row = await tx.membershipApplication.update({
      where: { id: app.id },
      data: {
        status: APPLICATION_STATUS.REJECTED,
        rejectionReason: cleanReason,
        paymentToken: null,
        reviewedById: adminUserId,
        reviewedAt: now,
      },
    });

    if (app.invoice && app.invoice.paymentStatus !== "PAID") {
      await tx.invoice.update({
        where: { id: app.invoice.id },
        data: { status: "VOID" },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: "APPLICATION_REJECTED",
        entityType: "MembershipApplication",
        entityId: app.id,
        metadata: {
          applicationNumber: app.applicationNumber,
          reason: cleanReason,
        },
      },
    });

    return row;
  });

  return { success: true, application: updated };
}

/**
 * STRICT BACKEND PAYMENT GATE:
 * Every Razorpay order creation or checkout session for a membership application
 * MUST pass this verification. Rejects pending, under review, modified-unacknowledged,
 * rejected, cancelled, expired, wrong-owner, or tampered-total requests.
 */
export async function verifyApplicationPaymentEligibility(
  params: {
    invoice: any;
    userId: string;
    paymentToken?: string | null;
    requireTokenMatch?: boolean;
    now?: Date;
  },
  database: any = defaultDb
): Promise<
  | { allowed: true; application: any }
  | { allowed: false; code: string; error: string }
> {
  const { invoice, userId, paymentToken, requireTokenMatch = true } = params;
  const now = params.now || new Date();

  const app =
    invoice.application ||
    (invoice.applicationId
      ? await database.membershipApplication?.findUnique?.({
          where: { id: invoice.applicationId },
          include: { addOns: true },
        })
      : null);

  if (!app) {
    return {
      allowed: false,
      code: "APPLICATION_APPROVAL_REQUIRED",
      error: "Direct checkout without an approved membership application is not permitted.",
    };
  }

  if (app.userId !== userId || invoice.userId !== userId) {
    return {
      allowed: false,
      code: "UNAUTHORIZED_APPLICATION",
      error: "Unauthorized: Application belongs to another account.",
    };
  }

  if (invoice.status === "VOID" || invoice.status === "PAID" || invoice.paymentStatus === "PAID") {
    return {
      allowed: false,
      code: "INVALID_INVOICE_STATE",
      error: "This invoice is void or already paid.",
    };
  }

  if (app.status === APPLICATION_STATUS.REJECTED) {
    return {
      allowed: false,
      code: "APPLICATION_REJECTED",
      error: "Payment is blocked because this application was rejected.",
    };
  }

  if (app.status === APPLICATION_STATUS.CANCELLED) {
    return {
      allowed: false,
      code: "APPLICATION_CANCELLED",
      error: "Payment is blocked because this application was cancelled.",
    };
  }

  if (
    app.status === APPLICATION_STATUS.MODIFIED_PENDING_ACKNOWLEDGEMENT ||
    (app.modifiedAfterApproval && !app.customerAcknowledgedAt)
  ) {
    return {
      allowed: false,
      code: "ACKNOWLEDGEMENT_AND_REAPPROVAL_REQUIRED",
      error:
        "This order was modified by an administrator. Please acknowledge the updated package and wait for fresh approval before payment.",
    };
  }

  if (
    ![
      APPLICATION_STATUS.APPROVED_PENDING_PAYMENT,
      APPLICATION_STATUS.PAYMENT_PROCESSING,
    ].includes(app.status)
  ) {
    return {
      allowed: false,
      code: "APPLICATION_NOT_APPROVED",
      error: `Payment is locked until an administrator approves your application (Current status: ${
        APPLICATION_STATUS_LABELS[app.status] || app.status
      }).`,
    };
  }

  if (app.approvalExpiresAt && new Date(app.approvalExpiresAt) <= now) {
    return {
      allowed: false,
      code: "APPROVAL_EXPIRED",
      error:
        "Your payment approval window has expired. Please contact administration to renew approval.",
    };
  }

  if (!app.paymentToken) {
    return {
      allowed: false,
      code: "MISSING_APPROVAL_SESSION",
      error: "No active approved payment session exists for this application.",
    };
  }

  if (requireTokenMatch) {
    const provided = String(paymentToken || "").trim();
    if (!provided || !safeCompareTokens(provided, String(app.paymentToken))) {
      return {
        allowed: false,
        code: "INVALID_PAYMENT_TOKEN",
        error: "Invalid or expired payment authorization token.",
      };
    }
  }

  // Verify invoice amount strictly matches server-frozen approvedTotal (in integer paise)
  const invoicePaise = Math.round(Number(invoice.total || 0) * 100);
  const approvedPaise = Math.round(Number(app.approvedTotal ?? 0) * 100);
  if (approvedPaise <= 0 || invoicePaise !== approvedPaise) {
    return {
      allowed: false,
      code: "APPROVED_AMOUNT_MISMATCH",
      error: "Invoice total does not match the administrator-approved payable amount.",
    };
  }

  return { allowed: true, application: app };
}
