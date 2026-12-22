import { Prisma } from "@prisma/client";
import { db as defaultDb } from "@/lib/db";
import { calculateEndDate } from "@/lib/services/dates";
import { getBusinessTodayKey } from "@/lib/services/out-of-station/date-utils";
import {
  formatCalendarDate,
  parseCalendarDateKey,
  parseCalendarDateToUTC,
} from "@/lib/utils/calendar-date";
import { RazorpayAdapter } from "@/lib/services/payment/razorpay-adapter";
import {
  ensureAddOnCatalogSeeded,
  getAddOnCatalogCore,
  isAdminOnlyAddOn,
  resolveAddOnServiceHours,
} from "./catalog";
import {
  calculateAddOnLineAmounts,
  getCompanyTaxConfig,
  roundCurrency,
  type AddOnPriceCalculation,
} from "./tax-config";

async function allocateAddOnPurchaseNumber(tx: any): Promise<string> {
  if (tx.addOnSequence?.upsert) {
    const seq = await tx.addOnSequence.upsert({
      where: { id: "AON_SEQ" },
      update: { current: { increment: 1 } },
      create: { id: "AON_SEQ", current: 1001 },
    });
    return `AON-${seq.current}`;
  }
  return `AON-${Date.now()}`;
}

function generateTempInvoiceRef(): string {
  const ts = Date.now();
  const rnd = Math.floor(Math.random() * 10000).toString().padStart(4, "0");
  return `INV-AON-${ts}-${rnd}`;
}

function getMemberDisplayName(user: any): string {
  const mp = user?.memberProfile;
  if (mp?.firstName) {
    return [mp.salutation, mp.firstName, mp.lastName].filter(Boolean).join(" ").trim();
  }
  return user?.name || user?.email || "Member";
}

/**
 * Computes inclusive validity end date from a start date & duration in months
 * using the canonical calendar-date convention (Start + N months - 1 day).
 * Example: 18 Dec 2026 + 6 months -> 17 Jun 2027.
 */
export function calculateAddOnValidityEndDate(
  startInput: string | Date,
  durationMonths: number
): Date {
  const startUtc = parseCalendarDateToUTC(startInput);
  if (!startUtc) {
    throw new Error("Invalid service start date.");
  }
  const safeMonths = Math.max(1, Math.floor(Number(durationMonths || 1)));
  return calculateEndDate(startUtc, safeMonths);
}

/**
 * Resolves the canonical effective status of a purchase given its payment status,
 * billing model, remaining hours, and inclusive `expiresAt` calendar date.
 */
export function resolveEffectiveAddOnPurchaseStatus(params: {
  currentStatus: string;
  paymentStatus: string;
  billingModel: string;
  expiresAt?: Date | null;
  totalHoursPurchased?: number | null;
  hoursRemaining?: number | null;
  now?: Date;
}): string {
  const { currentStatus, paymentStatus, expiresAt, totalHoursPurchased, hoursRemaining } = params;
  if (
    currentStatus === "REFUNDED" ||
    paymentStatus === "REFUNDED" ||
    currentStatus === "CANCELLED" ||
    currentStatus === "PENDING_APPROVAL"
  ) {
    return currentStatus;
  }
  if (paymentStatus !== "PAID") {
    return currentStatus === "PENDING_PAYMENT" ? "PENDING_PAYMENT" : currentStatus;
  }
  const todayStart = parseCalendarDateToUTC(getBusinessTodayKey(params.now || new Date()));
  const expUtc = expiresAt ? parseCalendarDateToUTC(expiresAt) : null;
  if (expUtc && todayStart && expUtc.getTime() < todayStart.getTime()) {
    return "EXPIRED";
  }
  if (
    totalHoursPurchased !== null &&
    totalHoursPurchased !== undefined &&
    Number(hoursRemaining ?? 0) <= 0
  ) {
    return "DEPLETED";
  }
  if (currentStatus === "EXPIRED" || currentStatus === "DEPLETED" || currentStatus === "ACTIVE") {
    return "ACTIVE";
  }
  return currentStatus;
}

/**
 * Transitions ACTIVE add-ons whose inclusive `expiresAt` calendar date has elapsed to EXPIRED.
 * Leaves remaining hours untouched and strictly independent of main Subscription.endDate.
 */
export async function syncExpiredDurationAddOns(
  database: any = defaultDb,
  now: Date = new Date()
) {
  if (typeof database.addOnPurchase?.updateMany !== "function") return 0;
  const todayStart = parseCalendarDateToUTC(getBusinessTodayKey(now)) || now;
  const res = await database.addOnPurchase.updateMany({
    where: {
      status: "ACTIVE",
      expiresAt: { not: null, lt: todayStart },
    },
    data: { status: "EXPIRED" },
  });
  return res?.count || 0;
}

export interface AddOnOrderInput {
  userId: string;
  addOnIdOrSlug: string;
  durationMonths?: number;
  quantity?: number;
  subscriptionId?: string | null;
  renewalRequestId?: string | null;
  source?: "MEMBER_PORTAL" | "SIGNUP" | "RENEWAL" | "ADMIN_MANUAL";
  idempotencyKey?: string | null;
  serviceStartDate?: string | Date | null;
  expiresAt?: string | Date | null;
  notes?: string | null;
  adminRemarks?: string | null;
  markPaidOffline?: boolean;
  offlineReference?: string | null;
  actorUserId?: string | null;
}

/**
 * Server-authoritative preview calculation for any add-on + duration or hourly quantity.
 */
export async function previewAddOnQuoteCore(
  params: {
    addOnIdOrSlug: string;
    durationMonths?: number;
    quantity?: number;
    allowAdminOnly?: boolean;
  },
  database: any = defaultDb
): Promise<
  | {
      success: true;
      addOn: any;
      option: any;
      quantity: number;
      quote: AddOnPriceCalculation;
    }
  | { success: false; error: string }
> {
  await ensureAddOnCatalogSeeded(database);

  const [taxConfig, addOn] = await Promise.all([
    getCompanyTaxConfig(database),
    database.addOn.findFirst({
      where: {
        OR: [{ id: params.addOnIdOrSlug }, { slug: params.addOnIdOrSlug }],
      },
      include: {
        durationOptions: {
          where: { active: true },
          orderBy: { durationMonths: "asc" },
        },
      },
    }),
  ]);

  if (!addOn || !addOn.active) {
    return { success: false, error: "Selected add-on service is unavailable." };
  }

  if (params.allowAdminOnly === false && isAdminOnlyAddOn(addOn)) {
    return {
      success: false,
      error: `${addOn.name} is an administrative service and cannot be self-selected publicly.`,
    };
  }

  const isDuration = addOn.billingModel === "RECURRING_DURATION";
  const targetMonths = isDuration ? Number(params.durationMonths || 1) : 0;
  const option = (addOn.durationOptions || []).find(
    (o: any) => o.durationMonths === targetMonths
  );

  if (!option) {
    return {
      success: false,
      error: isDuration
        ? `Invalid duration (${targetMonths} months) for ${addOn.name}.`
        : `Pricing option not configured for ${addOn.name}.`,
    };
  }

  const qty =
    addOn.billingModel === "ADHOC_HOURLY"
      ? Math.max(1, Math.floor(Number(params.quantity || 1)))
      : 1;

  if (qty > 100) {
    return { success: false, error: "Maximum 100 hours per single purchase." };
  }

  const quote = calculateAddOnLineAmounts({
    billingModel: addOn.billingModel,
    taxMode: addOn.taxMode || "STANDARD_GST",
    unitBaseAmount: Number(option.baseAmount),
    unitTotalAmount: Number(option.totalAmount),
    quantity: qty,
    taxConfig,
  });

  return { success: true, addOn, option, quantity: qty, quote };
}

/**
 * Creates a traceable AddOnPurchase + immutable Invoice (idempotent for retries/double-clicks).
 * Paid services NEVER activate until verified payment settlement unless an authorised Admin
 * explicitly records verified offline payment.
 */
export async function createAddOnPurchaseOrderCore(
  input: AddOnOrderInput,
  database: any = defaultDb
): Promise<{
  success: boolean;
  error?: string;
  reusedExisting?: boolean;
  purchase?: any;
  invoice?: any;
}> {
  await ensureAddOnCatalogSeeded(database);

  const actorUserId = input.actorUserId || input.userId;
  const source = input.source || "MEMBER_PORTAL";
  const cleanIdempotencyKey = input.idempotencyKey?.trim() || null;

  if (cleanIdempotencyKey) {
    const existing = await database.addOnPurchase.findUnique({
      where: { idempotencyKey: cleanIdempotencyKey },
      include: { invoice: { include: { lineItems: true } }, addOn: true, durationOption: true },
    });
    if (existing) {
      if (existing.userId !== input.userId) {
        return { success: false, error: "Invalid idempotency reference." };
      }
      return {
        success: true,
        reusedExisting: true,
        purchase: existing,
        invoice: existing.invoice,
      };
    }
  }

  const quoteRes = await previewAddOnQuoteCore(
    {
      addOnIdOrSlug: input.addOnIdOrSlug,
      durationMonths: input.durationMonths,
      quantity: input.quantity,
      allowAdminOnly: source === "ADMIN_MANUAL",
    },
    database
  );
  if (!quoteRes.success) {
    return { success: false, error: quoteRes.error };
  }

  const { addOn, option, quantity, quote } = quoteRes;

  let resolvedStartDate: Date | null = null;
  if (input.serviceStartDate !== undefined && input.serviceStartDate !== null && input.serviceStartDate !== "") {
    resolvedStartDate = parseCalendarDateToUTC(input.serviceStartDate);
    if (!resolvedStartDate) {
      return { success: false, error: "Invalid service start date." };
    }
  } else if (source === "ADMIN_MANUAL") {
    resolvedStartDate = parseCalendarDateToUTC(getBusinessTodayKey());
  }

  let resolvedEndDate: Date | null = null;
  if (input.expiresAt !== undefined && input.expiresAt !== null && input.expiresAt !== "") {
    resolvedEndDate = parseCalendarDateToUTC(input.expiresAt);
    if (!resolvedEndDate) {
      return { success: false, error: "Invalid service end date." };
    }
    if (resolvedStartDate && resolvedEndDate.getTime() < resolvedStartDate.getTime()) {
      return {
        success: false,
        error: "Service end date cannot be earlier than service start date.",
      };
    }
  } else if (addOn.billingModel === "RECURRING_DURATION" && resolvedStartDate && option.durationMonths) {
    resolvedEndDate = calculateAddOnValidityEndDate(resolvedStartDate, option.durationMonths);
  }

  try {
    const result = await database.$transaction(async (tx: any) => {
      const user = await tx.user.findUnique({
        where: { id: input.userId },
        include: {
          memberProfile: true,
          subscriptions: { orderBy: { createdAt: "desc" }, take: 5 },
        },
      });

      const allowedStatuses =
        source === "SIGNUP" ? ["ACTIVE", "PENDING_VERIFICATION"] : ["ACTIVE"];
      if (!user || !allowedStatuses.includes(user.status)) {
        return { success: false as const, error: "Active member account not found." };
      }

      if (!addOn.allowMultipleActive) {
        const existingActive = await tx.addOnPurchase.findFirst({
          where: {
            userId: user.id,
            addOnId: addOn.id,
            status: { in: ["ACTIVE", "PENDING_PAYMENT"] },
          },
        });
        if (existingActive) {
          return {
            success: false as const,
            error: `Member already has an active or pending purchase (${existingActive.purchaseNumber}) for ${addOn.name}.`,
          };
        }
      }

      const linkedSubId =
        input.subscriptionId ||
        user.subscriptions?.find((s: any) => ["ACTIVE", "EXPIRING", "SCHEDULED"].includes(s.status))
          ?.id ||
        null;

      const purchaseNumber = await allocateAddOnPurchaseNumber(tx);
      const { unitHours, totalHoursPurchased } = resolveAddOnServiceHours({
        addOn,
        option,
        quantity,
      });

      const labelSuffix =
        addOn.billingModel === "RECURRING_DURATION"
          ? `${option.durationMonths} Month${option.durationMonths > 1 ? "s" : ""}`
          : addOn.billingModel === "ADHOC_HOURLY"
          ? `${quantity} Hour${quantity > 1 ? "s" : ""}`
          : `${totalHoursPurchased || 10} Hours Package`;

      const description = `Add-on Service: ${addOn.name} (${labelSuffix})`;
      const invoiceRef = generateTempInvoiceRef();
      const validitySummaryNote =
        resolvedStartDate && resolvedEndDate
          ? `Service Validity: ${formatCalendarDate(resolvedStartDate)} - ${formatCalendarDate(resolvedEndDate)}`
          : resolvedStartDate
          ? `Service Start: ${formatCalendarDate(resolvedStartDate)}`
          : null;
      const lineDiscountNote = [
        totalHoursPurchased !== null ? `Service Hours Included: ${totalHoursPurchased} hrs` : null,
        validitySummaryNote,
      ]
        .filter(Boolean)
        .join(" | ") || null;

      const invoice = await tx.invoice.create({
        data: {
          referenceNumber: invoiceRef,
          userId: user.id,
          idempotencyKey: cleanIdempotencyKey ? `inv_${cleanIdempotencyKey}` : null,
          customerName: getMemberDisplayName(user),
          customerEmail: user.email || user.memberProfile?.email || null,
          customerAddress: user.memberProfile?.serviceAddress || null,
          customerPhone: user.memberProfile?.mobileNumber || null,
          subtotal: new Prisma.Decimal(quote.baseAmount),
          taxAmount: new Prisma.Decimal(quote.taxAmount),
          total: new Prisma.Decimal(quote.totalAmount),
          currency: "INR",
          status: "DRAFT",
          paymentStatus: "UNPAID",
          isGstTaxInvoice: quote.isGstTaxInvoice,
          gstinSnapshot: quote.gstinSnapshot,
          taxTreatmentNote: quote.isGstTaxInvoice
            ? `GST (${quote.taxRate}%) applied (${quote.gstinSnapshot})`
            : "Non-GST Service Invoice (Pending GST registration verification)",
          lineItems: {
            create: [
              {
                description,
                planName: addOn.name,
                variantType: addOn.billingModel,
                durationMonths:
                  addOn.billingModel === "RECURRING_DURATION" ? option.durationMonths : null,
                discountNote: lineDiscountNote,
                quantity,
                unitPrice: new Prisma.Decimal(roundCurrency(quote.baseAmount / quantity)),
                discount: new Prisma.Decimal(0),
                taxClassification: quote.taxTreatment,
                taxRateApplied: new Prisma.Decimal(quote.taxRate),
                taxAmount: new Prisma.Decimal(quote.taxAmount),
                lineTotal: new Prisma.Decimal(quote.totalAmount),
              },
            ],
          },
        },
        include: { lineItems: true },
      });

      const purchase = await tx.addOnPurchase.create({
        data: {
          purchaseNumber,
          userId: user.id,
          memberProfileId: user.memberProfile?.id || null,
          subscriptionId: linkedSubId,
          renewalRequestId: input.renewalRequestId || null,
          addOnId: addOn.id,
          durationOptionId: option.id,
          addOnNameSnapshot: addOn.name,
          billingModel: addOn.billingModel,
          durationMonths:
            addOn.billingModel === "RECURRING_DURATION" ? option.durationMonths : null,
          quantity,
          unitHours,
          totalHoursPurchased,
          hoursUsed: 0,
          hoursRemaining: totalHoursPurchased,
          baseAmount: new Prisma.Decimal(quote.baseAmount),
          taxRate: new Prisma.Decimal(quote.taxRate),
          taxAmount: new Prisma.Decimal(quote.taxAmount),
          totalAmount: new Prisma.Decimal(quote.totalAmount),
          gstRegisteredAtPurchase: quote.gstRegistered,
          gstinSnapshot: quote.gstinSnapshot,
          taxTreatmentSnapshot: quote.taxTreatment,
          status: "PENDING_PAYMENT",
          paymentStatus: "UNPAID",
          source,
          invoiceId: invoice.id,
          idempotencyKey: cleanIdempotencyKey,
          serviceStartDate: resolvedStartDate,
          expiresAt: resolvedEndDate,
          notes: input.notes?.trim() || null,
          adminRemarks: input.adminRemarks?.trim() || null,
          createdById: actorUserId,
        },
        include: {
          addOn: true,
          durationOption: true,
          invoice: { include: { lineItems: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "ADDON_PURCHASE_CREATED",
          entityType: "AddOnPurchase",
          entityId: purchase.id,
          metadata: {
            purchaseNumber,
            userId: user.id,
            memberId: user.memberProfile?.memberId || null,
            addOnId: addOn.id,
            addOnName: addOn.name,
            durationMonths: purchase.durationMonths,
            quantity,
            totalHoursPurchased,
            baseAmount: quote.baseAmount,
            taxRate: quote.taxRate,
            taxAmount: quote.taxAmount,
            totalAmount: quote.totalAmount,
            taxTreatment: quote.taxTreatment,
            serviceStartDate: resolvedStartDate ? parseCalendarDateKey(resolvedStartDate) : null,
            expiresAt: resolvedEndDate ? parseCalendarDateKey(resolvedEndDate) : null,
            source,
          },
        },
      });

      return { success: true as const, purchase, invoice };
    });

    if (!result.success) {
      return { success: false, error: result.error };
    }

    // Only when Admin explicitly creates and marks offline verified via admin verification flow
    if (input.markPaidOffline && source === "ADMIN_MANUAL" && input.offlineReference?.trim()) {
      const { adminVerifyPayment } = await import("@/lib/services/payment");
      const payment = await database.payment.create({
        data: {
          userId: input.userId,
          invoiceId: result.invoice.id,
          addOnPurchaseId: result.purchase.id,
          amount: result.invoice.total,
          currency: "INR",
          paymentMethod: "OFFLINE",
          status: "VERIFICATION_PENDING",
          provider: "SYSTEM",
          reference: input.offlineReference.trim(),
          notes: `Admin manual offline payment recorded (${input.offlineReference.trim()})`,
        },
      });
      await adminVerifyPayment(payment.id, actorUserId, { dbClient: database });
      const refreshed = await database.addOnPurchase.findUnique({
        where: { id: result.purchase.id },
        include: { addOn: true, durationOption: true, invoice: { include: { lineItems: true } } },
      });
      return { success: true, purchase: refreshed, invoice: refreshed?.invoice || result.invoice };
    }

    return result;
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to initiate add-on purchase.",
    };
  }
}

/**
 * Attaches Add-On line items & PENDING_PAYMENT AddOnPurchase records onto an
 * existing membership/renewal checkout invoice idempotently without modifying the
 * underlying CarePlan pricing or line items.
 */
export async function attachRenewalAddOnsToInvoiceCore(
  params: {
    invoiceId: string;
    userId: string;
    renewalRequestId?: string | null;
    scopeKey?: string | null;
    source?: "RENEWAL" | "PUBLIC_CHECKOUT";
    requiresAdminReview?: boolean;
    subscriptionId?: string | null;
    actorUserId?: string | null;
    items: Array<{
      addOnIdOrSlug: string;
      durationMonths?: number | null;
      quantity?: number | null;
    }>;
  },
  database: any = defaultDb
): Promise<{
  success: boolean;
  attachedCount: number;
  addOnsSubtotal: number;
  addOnsTax: number;
  addOnsTotal: number;
}> {
  const cleanItems = (params.items || []).filter((i) => i && i.addOnIdOrSlug);
  if (cleanItems.length === 0) {
    return { success: true, attachedCount: 0, addOnsSubtotal: 0, addOnsTax: 0, addOnsTotal: 0 };
  }

  await ensureAddOnCatalogSeeded(database);

  const scopeToken = params.scopeKey || params.renewalRequestId || params.invoiceId;
  const orderSource = params.source || "RENEWAL";

  const quotedItems: Array<{
    addOn: any;
    option: any;
    quantity: number;
    quote: AddOnPriceCalculation;
    idempotencyKey: string;
  }> = [];

  for (const item of cleanItems) {
    const qRes = await previewAddOnQuoteCore(
      {
        addOnIdOrSlug: item.addOnIdOrSlug,
        durationMonths: item.durationMonths ?? undefined,
        quantity: item.quantity ?? 1,
        allowAdminOnly: orderSource !== "PUBLIC_CHECKOUT",
      },
      database
    );
    if (!qRes.success) {
      throw new Error(qRes.error);
    }
    quotedItems.push({
      addOn: qRes.addOn,
      option: qRes.option,
      quantity: qRes.quantity,
      quote: qRes.quote,
      idempotencyKey: `order-addon-${scopeToken}-${qRes.addOn.id}`,
    });
  }

  return database.$transaction(async (tx: any) => {
    const invoice = await tx.invoice.findUnique({
      where: { id: params.invoiceId },
      include: { lineItems: true, addOnPurchases: true },
    });
    if (!invoice) {
      throw new Error("Invoice not found while attaching renewal add-ons.");
    }

    const user = await tx.user.findUnique({
      where: { id: params.userId },
      include: { memberProfile: true },
    });

    const existingKeys = new Set(
      (invoice.addOnPurchases || [])
        .map((p: any) => p.idempotencyKey)
        .filter(Boolean)
    );

    let attachedCount = 0;
    let addOnsSubtotal = 0;
    let addOnsTax = 0;
    let addOnsTotal = 0;
    let anyGstInvoice = Boolean(invoice.isGstTaxInvoice);
    let gstinSnapshot: string | null = invoice.gstinSnapshot || null;

    for (const qItem of quotedItems) {
      if (existingKeys.has(qItem.idempotencyKey)) {
        continue;
      }

      const alreadyCreatedElsewhere = await tx.addOnPurchase.findUnique({
        where: { idempotencyKey: qItem.idempotencyKey },
      });
      if (alreadyCreatedElsewhere) {
        continue;
      }

      const { addOn, option, quantity, quote, idempotencyKey } = qItem;
      const purchaseNumber = await allocateAddOnPurchaseNumber(tx);
      const { unitHours, totalHoursPurchased } = resolveAddOnServiceHours({
        addOn,
        option,
        quantity,
      });

      const labelSuffix =
        addOn.billingModel === "RECURRING_DURATION"
          ? `${option.durationMonths} Month${option.durationMonths > 1 ? "s" : ""}`
          : addOn.billingModel === "ADHOC_HOURLY"
          ? `${quantity} Hour${quantity > 1 ? "s" : ""}`
          : `${totalHoursPurchased || 10} Hours Package`;

      await tx.invoiceLineItem.create({
        data: {
          invoiceId: invoice.id,
          description: `Add-on Service: ${addOn.name} (${labelSuffix})`,
          planName: addOn.name,
          variantType: addOn.billingModel,
          durationMonths:
            addOn.billingModel === "RECURRING_DURATION" ? option.durationMonths : null,
          discountNote:
            totalHoursPurchased !== null
              ? `Service Hours Included: ${totalHoursPurchased} hrs`
              : null,
          quantity,
          unitPrice: new Prisma.Decimal(roundCurrency(quote.baseAmount / quantity)),
          discount: new Prisma.Decimal(0),
          taxClassification: quote.taxTreatment,
          taxRateApplied: new Prisma.Decimal(quote.taxRate),
          taxAmount: new Prisma.Decimal(quote.taxAmount),
          lineTotal: new Prisma.Decimal(quote.totalAmount),
        },
      });

      const needsAdminReview =
        params.requiresAdminReview !== undefined
          ? Boolean(params.requiresAdminReview)
          : orderSource === "PUBLIC_CHECKOUT" || Boolean(addOn.requiresApproval);

      const createdPurchase = await tx.addOnPurchase.create({
        data: {
          purchaseNumber,
          userId: params.userId,
          memberProfileId: user?.memberProfile?.id || null,
          subscriptionId: params.subscriptionId || null,
          renewalRequestId: params.renewalRequestId || null,
          addOnId: addOn.id,
          durationOptionId: option.id,
          addOnNameSnapshot: addOn.name,
          billingModel: addOn.billingModel,
          durationMonths:
            addOn.billingModel === "RECURRING_DURATION" ? option.durationMonths : null,
          quantity,
          unitHours,
          totalHoursPurchased,
          hoursUsed: 0,
          hoursRemaining: totalHoursPurchased,
          baseAmount: new Prisma.Decimal(quote.baseAmount),
          taxRate: new Prisma.Decimal(quote.taxRate),
          taxAmount: new Prisma.Decimal(quote.taxAmount),
          totalAmount: new Prisma.Decimal(quote.totalAmount),
          gstRegisteredAtPurchase: quote.gstRegistered,
          gstinSnapshot: quote.gstinSnapshot,
          taxTreatmentSnapshot: quote.taxTreatment,
          status: "PENDING_PAYMENT",
          paymentStatus: "UNPAID",
          approvalStatus: needsAdminReview ? "PENDING_APPROVAL" : "APPROVED",
          requiresAdminReview: needsAdminReview,
          fulfillmentStatus: "NOT_SCHEDULED",
          source: orderSource,
          invoiceId: invoice.id,
          idempotencyKey,
          createdById: params.actorUserId || params.userId,
        },
      });

      if (params.renewalRequestId && typeof tx.renewalRequestAddOn?.updateMany === "function") {
        await tx.renewalRequestAddOn.updateMany({
          where: { renewalRequestId: params.renewalRequestId, addOnId: addOn.id },
          data: { purchaseId: createdPurchase.id },
        });
      }

      if (quote.isGstTaxInvoice && quote.gstinSnapshot) {
        anyGstInvoice = true;
        gstinSnapshot = quote.gstinSnapshot;
      }

      attachedCount += 1;
      addOnsSubtotal = roundCurrency(addOnsSubtotal + quote.baseAmount);
      addOnsTax = roundCurrency(addOnsTax + quote.taxAmount);
      addOnsTotal = roundCurrency(addOnsTotal + quote.totalAmount);
    }

    if (attachedCount > 0) {
      const nextSubtotal =
        invoice.subtotal !== null && invoice.subtotal !== undefined
          ? roundCurrency(Number(invoice.subtotal) + addOnsSubtotal)
          : null;
      const nextTax =
        invoice.taxAmount !== null && invoice.taxAmount !== undefined
          ? roundCurrency(Number(invoice.taxAmount) + addOnsTax)
          : addOnsTax > 0
          ? addOnsTax
          : null;
      const nextTotal = roundCurrency(Number(invoice.total) + addOnsTotal);

      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          subtotal: nextSubtotal !== null ? new Prisma.Decimal(nextSubtotal) : undefined,
          taxAmount: nextTax !== null ? new Prisma.Decimal(nextTax) : undefined,
          total: new Prisma.Decimal(nextTotal),
          isGstTaxInvoice: anyGstInvoice,
          gstinSnapshot,
        },
      });
    }

    return {
      success: true,
      attachedCount,
      addOnsSubtotal,
      addOnsTax,
      addOnsTotal,
    };
  });
}

/**
 * Atomically activates any AddOnPurchase linked to a settled Invoice.
 * Called exclusively from verified payment settlement (`settleSuccessfulPayment` / `adminVerifyPayment`).
 * Keeps main Subscription expiry date untouched.
 */
export async function activateAddOnPurchasesForInvoiceInTx(
  tx: any,
  params: {
    invoiceId: string;
    paymentId?: string;
    subscriptionId?: string | null;
    now?: Date;
    actorUserId: string | null;
  }
): Promise<any[]> {
  if (typeof tx.addOnPurchase?.findMany !== "function") return [];
  const effectiveNow = params.now || new Date();

  const linkedPurchases = await tx.addOnPurchase.findMany({
    where: { invoiceId: params.invoiceId },
    include: { addOn: { select: { slug: true, billingModel: true, defaultHours: true, requiresApproval: true } } },
  });

  const activated: any[] = [];

  for (const purchase of linkedPurchases || []) {
    if (purchase.paymentStatus === "PAID" && (purchase.status === "ACTIVE" || purchase.status === "PENDING_APPROVAL")) {
      // Self-heal missing hours capacity for legacy/edited RECURRING_DURATION purchases on verified invoices
      if (purchase.billingModel === "RECURRING_DURATION" && purchase.totalHoursPurchased === null) {
        const resolvedHrs = resolveAddOnServiceHours({
          addOn: purchase.addOn || { slug: null, billingModel: purchase.billingModel, defaultHours: purchase.unitHours },
          option: { durationMonths: purchase.durationMonths ?? 1, hoursIncluded: null },
          quantity: purchase.quantity ?? 1,
        });
        if (resolvedHrs.totalHoursPurchased !== null) {
          const usedHrs = Number(purchase.hoursUsed || 0);
          const repaired = await tx.addOnPurchase.update({
            where: { id: purchase.id },
            data: {
              unitHours: resolvedHrs.unitHours,
              totalHoursPurchased: resolvedHrs.totalHoursPurchased,
              hoursRemaining: Math.max(0, roundCurrency(resolvedHrs.totalHoursPurchased - usedHrs)),
            },
          });
          activated.push(repaired);
          continue;
        }
      }
      activated.push(purchase);
      continue;
    }

    const awaitsAdminApproval =
      Boolean(purchase.requiresAdminReview) ||
      Boolean(purchase.addOn?.requiresApproval) ||
      purchase.approvalStatus === "PENDING_APPROVAL";

    let serviceStartDate: Date | null = purchase.serviceStartDate
      ? parseCalendarDateToUTC(purchase.serviceStartDate)
      : null;
    let expiresAt: Date | null = purchase.expiresAt
      ? parseCalendarDateToUTC(purchase.expiresAt) || new Date(purchase.expiresAt)
      : null;

    if (!awaitsAdminApproval) {
      if (!serviceStartDate) {
        serviceStartDate = parseCalendarDateToUTC(getBusinessTodayKey(effectiveNow));
      }
      if (
        !expiresAt &&
        purchase.billingModel === "RECURRING_DURATION" &&
        purchase.durationMonths
      ) {
        expiresAt = calculateAddOnValidityEndDate(
          serviceStartDate || effectiveNow,
          purchase.durationMonths
        );
      }
    }

    const resolvedHrsInfo = resolveAddOnServiceHours({
      addOn: purchase.addOn || { slug: null, billingModel: purchase.billingModel, defaultHours: purchase.unitHours },
      option: { durationMonths: purchase.durationMonths ?? 1, hoursIncluded: purchase.totalHoursPurchased ?? null },
      quantity: purchase.quantity ?? 1,
    });
    const finalTotalHoursPurchased =
      purchase.totalHoursPurchased !== null && purchase.totalHoursPurchased !== undefined
        ? Number(purchase.totalHoursPurchased)
        : resolvedHrsInfo.totalHoursPurchased;
    const finalHoursRemaining =
      finalTotalHoursPurchased !== null && finalTotalHoursPurchased !== undefined
        ? Math.max(0, roundCurrency(finalTotalHoursPurchased - Number(purchase.hoursUsed || 0)))
        : purchase.hoursRemaining;

    const resolvedSubscriptionId = purchase.subscriptionId || params.subscriptionId || null;
    const computedStatus = awaitsAdminApproval
      ? "PENDING_APPROVAL"
      : resolveEffectiveAddOnPurchaseStatus({
          currentStatus: "ACTIVE",
          paymentStatus: "PAID",
          billingModel: purchase.billingModel,
          expiresAt,
          totalHoursPurchased: finalTotalHoursPurchased,
          hoursRemaining: finalHoursRemaining,
          now: effectiveNow,
        });

    const updated = await tx.addOnPurchase.update({
      where: { id: purchase.id },
      data: {
        status: computedStatus,
        paymentStatus: "PAID",
        approvalStatus: awaitsAdminApproval ? "PENDING_APPROVAL" : "APPROVED",
        activatedAt: awaitsAdminApproval ? null : purchase.activatedAt || effectiveNow,
        serviceStartDate,
        expiresAt,
        ...(resolvedSubscriptionId && !purchase.subscriptionId
          ? { subscriptionId: resolvedSubscriptionId }
          : {}),
        unitHours: purchase.unitHours ?? resolvedHrsInfo.unitHours,
        totalHoursPurchased: finalTotalHoursPurchased,
        hoursRemaining: finalHoursRemaining,
      },
    });

    if (params.paymentId && typeof tx.payment?.updateMany === "function") {
      await tx.payment.updateMany({
        where: { id: params.paymentId, addOnPurchaseId: null },
        data: { addOnPurchaseId: purchase.id },
      }).catch(() => {});
    } else if (params.paymentId && typeof tx.payment?.update === "function") {
      await tx.payment.update({
        where: { id: params.paymentId },
        data: { addOnPurchaseId: purchase.id },
      }).catch(() => {});
    }

    // Link optional SubscriptionAddOn association only after approval & activation
    if (!awaitsAdminApproval && resolvedSubscriptionId && typeof tx.subscriptionAddOn?.findFirst === "function") {
      const existingLink = await tx.subscriptionAddOn.findFirst({
        where: {
          subscriptionId: resolvedSubscriptionId,
          addOnId: purchase.addOnId,
        },
      });
      if (!existingLink) {
        await tx.subscriptionAddOn.create({
          data: {
            subscriptionId: resolvedSubscriptionId,
            addOnId: purchase.addOnId,
          },
        }).catch(() => {});
      }
    }

    await tx.auditLog.create({
      data: {
        actorUserId: params.actorUserId,
        action: awaitsAdminApproval ? "ADDON_PURCHASE_AWAITING_APPROVAL" : "ADDON_PURCHASE_ACTIVATED",
        entityType: "AddOnPurchase",
        entityId: purchase.id,
        metadata: {
          purchaseNumber: purchase.purchaseNumber,
          invoiceId: params.invoiceId,
          paymentId: params.paymentId || null,
          awaitsAdminApproval,
          activatedAt: awaitsAdminApproval ? null : effectiveNow.toISOString(),
          serviceStartDate: serviceStartDate ? parseCalendarDateKey(serviceStartDate) : null,
          expiresAt: expiresAt ? expiresAt.toISOString() : null,
          totalHoursPurchased: purchase.totalHoursPurchased,
        },
      },
    });

    activated.push(updated);
  }

  return activated;
}

/**
 * Deducts verified hours ONLY when a CareVisit linked to an AddOnPurchase completes.
 * Cancelled or uncompleted visits never deduct hours.
 * Prevents negative balances and double deductions via DB uniqueness on AddOnHourUsageLog.
 */
export async function deductAddOnHoursOnVisitCompletionInTx(
  tx: any,
  params: {
    careVisitId: string;
    actorUserId: string | null;
  }
): Promise<{ deducted: boolean; hoursDeducted: number; hoursRemaining: number | null }> {
  if (
    typeof tx.careVisit?.findUnique !== "function" ||
    typeof tx.addOnPurchase?.findUnique !== "function"
  ) {
    return { deducted: false, hoursDeducted: 0, hoursRemaining: null };
  }

  const visit = await tx.careVisit.findUnique({
    where: { id: params.careVisitId },
    select: {
      id: true,
      status: true,
      addOnPurchaseId: true,
      approvedServiceHours: true,
      assignedEmpId: true,
      scheduledStart: true,
      scheduledEnd: true,
      actualStart: true,
      actualEnd: true,
    },
  });

  if (!visit || !visit.addOnPurchaseId || visit.status !== "COMPLETED") {
    return { deducted: false, hoursDeducted: 0, hoursRemaining: null };
  }

  const purchase = await tx.addOnPurchase.findUnique({
    where: { id: visit.addOnPurchaseId },
  });

  if (!purchase || purchase.status === "REFUNDED" || purchase.status === "CANCELLED") {
    return { deducted: false, hoursDeducted: 0, hoursRemaining: purchase?.hoursRemaining ?? null };
  }

  if (purchase.totalHoursPurchased === null || purchase.totalHoursPurchased === undefined) {
    return { deducted: false, hoursDeducted: 0, hoursRemaining: null };
  }

  const existingLog = await tx.addOnHourUsageLog.findFirst({
    where: {
      purchaseId: purchase.id,
      careVisitId: visit.id,
      actionType: "VISIT_COMPLETION",
    },
  });
  if (existingLog) {
    return {
      deducted: false,
      hoursDeducted: 0,
      hoursRemaining: purchase.hoursRemaining,
    };
  }

  let approvedHours: number | null = null;

  if (visit.actualStart && visit.actualEnd) {
    const startMs = new Date(visit.actualStart).getTime();
    const endMs = new Date(visit.actualEnd).getTime();
    if (endMs > startMs) {
      approvedHours = roundCurrency((endMs - startMs) / 3_600_000);
    }
  }

  if (
    approvedHours === null &&
    typeof visit.approvedServiceHours === "number" &&
    visit.approvedServiceHours > 0
  ) {
    approvedHours = visit.approvedServiceHours;
  }

  if (approvedHours === null) {
    const startMs = new Date(visit.actualStart || visit.scheduledStart).getTime();
    const endMs = new Date(visit.actualEnd || visit.scheduledEnd).getTime();
    approvedHours = endMs > startMs ? roundCurrency((endMs - startMs) / 3_600_000) : 1;
  }

  const currentRemaining = Number(purchase.hoursRemaining ?? 0);
  const actualDeduction = Math.min(currentRemaining, Math.max(0, roundCurrency(approvedHours)));
  if (actualDeduction <= 0) {
    return { deducted: false, hoursDeducted: 0, hoursRemaining: currentRemaining };
  }

  const nextRemaining = Math.max(0, roundCurrency(currentRemaining - actualDeduction));
  const nextUsed = roundCurrency(Number(purchase.hoursUsed || 0) + actualDeduction);

  await tx.addOnHourUsageLog.create({
    data: {
      purchaseId: purchase.id,
      careVisitId: visit.id,
      employeeId: visit.assignedEmpId || null,
      hoursDelta: -actualDeduction,
      hoursBefore: currentRemaining,
      hoursAfter: nextRemaining,
      actionType: "VISIT_COMPLETION",
      reason: `Verified completed visit (${actualDeduction} hrs)`,
      actorUserId: params.actorUserId,
    },
  });

  await tx.addOnPurchase.update({
    where: { id: purchase.id },
    data: {
      hoursUsed: nextUsed,
      hoursRemaining: nextRemaining,
      status: nextRemaining <= 0 ? "DEPLETED" : purchase.status,
    },
  });

  return {
    deducted: true,
    hoursDeducted: actualDeduction,
    hoursRemaining: nextRemaining,
  };
}

/**
 * Authorised Admin manual hour adjustment (positive credit or negative correction),
 * preventing negative remaining hours and requiring an audit reason.
 */
export async function adminAdjustAddOnHoursCore(
  params: {
    purchaseId: string;
    hoursDelta: number;
    reason: string;
  },
  actorUserId: string,
  database: any = defaultDb
) {
  if (!params.reason?.trim()) {
    return { success: false, error: "A mandatory reason is required for manual hour adjustments." };
  }
  if (typeof params.hoursDelta !== "number" || Number.isNaN(params.hoursDelta) || params.hoursDelta === 0) {
    return { success: false, error: "Non-zero hours delta is required." };
  }

  try {
    const res = await database.$transaction(async (tx: any) => {
      const purchase = await tx.addOnPurchase.findUnique({ where: { id: params.purchaseId } });
      if (!purchase) {
        return { success: false as const, error: "Add-on purchase not found." };
      }
      if (purchase.totalHoursPurchased === null || purchase.totalHoursPurchased === undefined) {
        return { success: false as const, error: "Hour adjustments only apply to hour-based packages." };
      }

      const before = Number(purchase.hoursRemaining ?? 0);
      const after = roundCurrency(before + params.hoursDelta);
      if (after < 0) {
        return {
          success: false as const,
          error: `Adjustment would result in a negative balance (${after} hrs).`,
        };
      }

      const nextStatus =
        purchase.status === "DEPLETED" && after > 0
          ? "ACTIVE"
          : purchase.status === "ACTIVE" && after <= 0
          ? "DEPLETED"
          : purchase.status;

      const updated = await tx.addOnPurchase.update({
        where: { id: purchase.id },
        data: {
          hoursRemaining: after,
          hoursUsed: Math.max(0, roundCurrency(Number(purchase.totalHoursPurchased) - after)),
          status: nextStatus,
        },
      });

      await tx.addOnHourUsageLog.create({
        data: {
          purchaseId: purchase.id,
          hoursDelta: roundCurrency(params.hoursDelta),
          hoursBefore: before,
          hoursAfter: after,
          actionType: "ADMIN_ADJUSTMENT",
          reason: params.reason.trim(),
          actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "ADDON_HOURS_MANUALLY_ADJUSTED",
          entityType: "AddOnPurchase",
          entityId: purchase.id,
          metadata: {
            purchaseNumber: purchase.purchaseNumber,
            hoursBefore: before,
            hoursAfter: after,
            hoursDelta: roundCurrency(params.hoursDelta),
            reason: params.reason.trim(),
          },
        },
      });

      return { success: true as const, purchase: updated };
    });

    return res;
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to adjust hours." };
  }
}

export async function adminRefundAddOnPurchaseCore(
  params: {
    purchaseId: string;
    reason: string;
    refundAmount?: number;
  },
  actorUserId: string,
  deps?: {
    dbClient?: any;
    refundRazorpayFn?: (paymentId: string, amountInPaise: number, notes: Record<string, string>) => Promise<{ id: string }>;
  }
) {
  const database = deps?.dbClient || defaultDb;
  if (!params.reason?.trim()) {
    return { success: false, error: "Refund reason is mandatory." };
  }

  const purchase = await database.addOnPurchase.findUnique({
    where: { id: params.purchaseId },
    include: {
      invoice: { include: { payments: true } },
      payments: true,
    },
  });

  if (!purchase) {
    return { success: false, error: "Add-on purchase not found." };
  }
  if (purchase.paymentStatus !== "PAID" || purchase.status === "REFUNDED") {
    return { success: false, error: "Only PAID, non-refunded purchases can be refunded." };
  }

  const verifiedPayment =
    (purchase.payments || []).find((p: any) => p.status === "VERIFIED") ||
    (purchase.invoice?.payments || []).find((p: any) => p.status === "VERIFIED");

  if (!verifiedPayment) {
    return { success: false, error: "No verified payment transaction found for this purchase." };
  }

  const maxRefundable = Number(verifiedPayment.amount);
  const refundAmount = roundCurrency(
    params.refundAmount !== undefined ? Number(params.refundAmount) : maxRefundable
  );

  if (refundAmount <= 0 || refundAmount > maxRefundable) {
    return {
      success: false,
      error: `Refund amount must be between ₹1 and ₹${maxRefundable}.`,
    };
  }

  let providerRefundId: string | null = null;
  if (verifiedPayment.provider === "RAZORPAY" && verifiedPayment.reference) {
    const amountInPaise = Math.round(refundAmount * 100);
    if (deps?.refundRazorpayFn) {
      const r = await deps.refundRazorpayFn(verifiedPayment.reference, amountInPaise, {
        purchaseId: purchase.id,
        purchaseNumber: purchase.purchaseNumber,
        reason: params.reason.trim(),
      });
      providerRefundId = r.id;
    } else {
      const adapter = new RazorpayAdapter();
      const r = await adapter.createRefund(verifiedPayment.reference, amountInPaise, {
        purchaseId: purchase.id,
        purchaseNumber: purchase.purchaseNumber,
        reason: params.reason.trim(),
      });
      providerRefundId = r.id;
    }
  }

  const updated = await database.$transaction(async (tx: any) => {
    const refund = await tx.addOnRefund.create({
      data: {
        purchaseId: purchase.id,
        paymentId: verifiedPayment.id,
        amount: new Prisma.Decimal(refundAmount),
        providerRefundId,
        reason: params.reason.trim(),
        status: "PROCESSED",
        processedById: actorUserId,
      },
    });

    const upPurchase = await tx.addOnPurchase.update({
      where: { id: purchase.id },
      data: {
        status: "REFUNDED",
        paymentStatus: "REFUNDED",
        hoursRemaining: purchase.totalHoursPurchased !== null ? 0 : purchase.hoursRemaining,
      },
    });

    await tx.payment.update({
      where: { id: verifiedPayment.id },
      data: {
        metadata: {
          ...((verifiedPayment.metadata as any) || {}),
          refundStatus: "REFUNDED",
          refundId: refund.id,
          providerRefundId,
          refundAmount,
          refundReason: params.reason.trim(),
          refundedAt: new Date().toISOString(),
        },
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId,
        action: "ADDON_PURCHASE_REFUNDED",
        entityType: "AddOnPurchase",
        entityId: purchase.id,
        metadata: {
          purchaseNumber: purchase.purchaseNumber,
          paymentId: verifiedPayment.id,
          providerRefundId,
          refundAmount,
          reason: params.reason.trim(),
        },
      },
    });

    return { refund, purchase: upPurchase };
  });

  return { success: true, ...updated };
}

export interface AdminEditAddOnPurchaseInput {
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
}

const ALLOWED_ADMIN_EDIT_STATUSES = new Set([
  "PENDING_PAYMENT",
  "PENDING_APPROVAL",
  "ACTIVE",
  "EXPIRED",
  "DEPLETED",
  "CANCELLED",
]);

/**
 * Edits an existing AddOnPurchase safely with strict financial-protection rules:
 * - Never modifies historical Invoice, InvoiceLineItem, Payment, Razorpay records,
 *   or original purchase commercial amounts (`baseAmount`, `taxRate`, `taxAmount`, `totalAmount`).
 * - Blocks editing refunded purchases as active services.
 * - Preserves completed CareVisit records and prevents negative remaining hour balances.
 * - Records full before/after audit diff in AuditLog with mandatory reason.
 */
export async function adminEditAddOnPurchaseCore(
  input: AdminEditAddOnPurchaseInput,
  actorUserId: string,
  database: any = defaultDb,
  now: Date = new Date()
): Promise<{
  success: boolean;
  error?: string;
  requiresConfirmation?: boolean;
  requiresFinancialAdjustmentConfirmation?: boolean;
  purchase?: any;
}> {
  const cleanReason = (input.reason || "").trim();
  if (cleanReason.length < 3) {
    return {
      success: false,
      error: "A clear modification reason (at least 3 characters) is required for audit compliance.",
    };
  }

  try {
    const res = await database.$transaction(async (tx: any) => {
      const purchase = await tx.addOnPurchase.findUnique({
        where: { id: input.purchaseId },
        include: {
          addOn: {
            include: { durationOptions: true },
          },
          durationOption: true,
          user: {
            select: {
              id: true,
              memberProfile: { select: { id: true, memberId: true } },
            },
          },
          refunds: true,
          careVisits: {
            where: { status: "COMPLETED" },
            select: { id: true, approvedServiceHours: true },
          },
        },
      });

      if (!purchase) {
        return { success: false as const, error: "Add-on purchase record not found." };
      }

      const hasCompletedOrInitiatedRefund = (purchase.refunds || []).some(
        (r: any) => r.status === "COMPLETED" || r.status === "INITIATED"
      );
      if (
        purchase.status === "REFUNDED" ||
        purchase.paymentStatus === "REFUNDED" ||
        hasCompletedOrInitiatedRefund
      ) {
        return {
          success: false as const,
          error: "Refunded purchases cannot be edited as active services.",
        };
      }

      // Resolve target service/add-on
      let targetAddOn = purchase.addOn;
      if (input.addOnId && input.addOnId !== purchase.addOnId) {
        const foundAddOn = await tx.addOn.findUnique({
          where: { id: input.addOnId },
          include: { durationOptions: { orderBy: { durationMonths: "asc" } } },
        });
        if (!foundAddOn) {
          return { success: false as const, error: "Selected add-on service was not found." };
        }
        targetAddOn = foundAddOn;
      }

      const targetBillingModel = targetAddOn?.billingModel || purchase.billingModel;

      // Resolve duration & matching durationOption
      let nextDurationMonths: number | null =
        targetBillingModel === "RECURRING_DURATION"
          ? input.durationMonths !== undefined
            ? input.durationMonths !== null
              ? Number(input.durationMonths)
              : purchase.durationMonths || 1
            : purchase.durationMonths || 1
          : null;

      let nextDurationOptionId: string | null = purchase.durationOptionId || null;
      let matchingOption: any = purchase.durationOption || null;

      if (targetAddOn?.durationOptions && targetAddOn.durationOptions.length > 0) {
        if (targetBillingModel === "RECURRING_DURATION") {
          const foundOpt = targetAddOn.durationOptions.find(
            (o: any) => o.durationMonths === nextDurationMonths
          );
          if (!foundOpt) {
            return {
              success: false as const,
              error: `Invalid duration (${nextDurationMonths} months) for ${targetAddOn.name}.`,
            };
          }
          matchingOption = foundOpt;
          nextDurationOptionId = foundOpt.id;
        } else {
          const nonDurationOpt =
            targetAddOn.durationOptions.find((o: any) => (o.durationMonths ?? 0) === 0) ||
            targetAddOn.durationOptions[0];
          matchingOption = nonDurationOpt || null;
          nextDurationOptionId = nonDurationOpt?.id || null;
        }
      }

      // Commercial price comparison guard (protects verified payments & original invoice totals)
      const isCatalogChanged =
        (targetAddOn && targetAddOn.id !== purchase.addOnId) ||
        (targetBillingModel === "RECURRING_DURATION" &&
          nextDurationMonths !== purchase.durationMonths);

      let commercialVariance = 0;
      if (isCatalogChanged && matchingOption) {
        const taxConfig = await getCompanyTaxConfig(tx);
        const targetQty =
          targetBillingModel === "ADHOC_HOURLY"
            ? Number(
                input.totalHoursPurchased !== undefined && input.totalHoursPurchased !== null
                  ? input.totalHoursPurchased
                  : purchase.quantity || 1
              )
            : 1;
        const estimatedQuote = calculateAddOnLineAmounts({
          billingModel: targetBillingModel,
          taxMode: targetAddOn?.taxMode || "STANDARD_GST",
          unitBaseAmount: Number(matchingOption.baseAmount || 0),
          unitTotalAmount: Number(matchingOption.totalAmount || 0),
          quantity: targetQty,
          taxConfig,
        });
        commercialVariance = roundCurrency(
          estimatedQuote.totalAmount - Number(purchase.totalAmount || 0)
        );
      }

      if (Math.abs(commercialVariance) > 0.01 && !input.financialAdjustmentApproved) {
        return {
          success: false as const,
          requiresFinancialAdjustmentConfirmation: true,
          error: `This operational change alters the commercial catalog total by ₹${Math.abs(commercialVariance).toFixed(2)} compared to the original amount (₹${Number(purchase.totalAmount).toFixed(2)}). Historical payments and invoices are preserved immutable; confirm financial-adjustment acknowledgement to apply operational updates only.`,
        };
      }

      // Resolve Start & End dates
      let nextStartDate: Date | null = purchase.serviceStartDate
        ? parseCalendarDateToUTC(purchase.serviceStartDate)
        : null;
      if (input.serviceStartDate !== undefined) {
        if (input.serviceStartDate === null || input.serviceStartDate === "") {
          nextStartDate = null;
        } else {
          const parsed = parseCalendarDateToUTC(input.serviceStartDate);
          if (!parsed) {
            return { success: false as const, error: "Invalid service start date." };
          }
          nextStartDate = parsed;
        }
      }

      let nextExpiresAt: Date | null = purchase.expiresAt
        ? parseCalendarDateToUTC(purchase.expiresAt) || new Date(purchase.expiresAt)
        : null;
      if (input.expiresAt !== undefined) {
        if (input.expiresAt === null || input.expiresAt === "") {
          if (targetBillingModel === "RECURRING_DURATION") {
            return {
              success: false as const,
              error: "Service end date is required for duration-based add-ons.",
            };
          }
          nextExpiresAt = null;
        } else {
          const parsed = parseCalendarDateToUTC(input.expiresAt);
          if (!parsed) {
            return { success: false as const, error: "Invalid service end date." };
          }
          nextExpiresAt = parsed;
        }
      }

      if (nextStartDate && nextExpiresAt && nextExpiresAt.getTime() < nextStartDate.getTime()) {
        return {
          success: false as const,
          error: "Service end date cannot be earlier than service start date.",
        };
      }

      // Purchased hours & negative-balance guard
      const hoursUsed = Number(purchase.hoursUsed || 0);
      let nextTotalHours: number | null =
        purchase.totalHoursPurchased !== null && purchase.totalHoursPurchased !== undefined
          ? Number(purchase.totalHoursPurchased)
          : null;
      let nextHoursRemaining: number | null =
        purchase.hoursRemaining !== null && purchase.hoursRemaining !== undefined
          ? Number(purchase.hoursRemaining)
          : null;

      const isTargetHourly =
        targetBillingModel === "HOUR_PACKAGE" || targetBillingModel === "ADHOC_HOURLY";

      if (input.totalHoursPurchased !== undefined) {
        if (input.totalHoursPurchased === null) {
          if (isTargetHourly) {
            return {
              success: false as const,
              error: "Purchased hours must be specified for hour-based services.",
            };
          }
          // Preserve or re-derive contractual duration service hours (e.g. OHA 10h/mo, OHA Lite 5h/mo)
          const preservedHrs = resolveAddOnServiceHours({
            addOn: targetAddOn,
            option: matchingOption,
            quantity: purchase.quantity,
          });
          if (!isCatalogChanged && nextTotalHours !== null) {
            nextHoursRemaining = Math.max(0, roundCurrency(nextTotalHours - hoursUsed));
          } else if (preservedHrs.totalHoursPurchased !== null) {
            nextTotalHours = preservedHrs.totalHoursPurchased;
            nextHoursRemaining = Math.max(0, roundCurrency(nextTotalHours - hoursUsed));
          }
        } else {
          const numHours = Number(input.totalHoursPurchased);
          if (Number.isNaN(numHours) || numHours < 0) {
            return {
              success: false as const,
              error: "Purchased hours cannot be negative.",
            };
          }
          if (roundCurrency(numHours - hoursUsed) < 0) {
            return {
              success: false as const,
              error: `Purchased hours (${numHours}) cannot be less than hours already used (${hoursUsed} hrs).`,
            };
          }
          nextTotalHours = roundCurrency(numHours);
          nextHoursRemaining = Math.max(0, roundCurrency(nextTotalHours - hoursUsed));
        }
      } else if (isCatalogChanged || (targetBillingModel === "RECURRING_DURATION" && nextTotalHours === null)) {
        const hoursInfo = resolveAddOnServiceHours({
          addOn: targetAddOn,
          option: matchingOption,
          quantity: purchase.quantity,
        });
        if (hoursInfo.totalHoursPurchased !== null) {
          if (roundCurrency(hoursInfo.totalHoursPurchased - hoursUsed) < 0) {
            return {
              success: false as const,
              error: `Updated service hours (${hoursInfo.totalHoursPurchased} hrs) cannot be less than hours already used (${hoursUsed} hrs).`,
            };
          }
          nextTotalHours = hoursInfo.totalHoursPurchased;
          nextHoursRemaining = Math.max(0, roundCurrency(nextTotalHours - hoursUsed));
        }
      } else if (isTargetHourly && nextTotalHours === null) {
        const defaultH =
          matchingOption?.hoursIncluded ??
          targetAddOn?.defaultHours ??
          (targetBillingModel === "HOUR_PACKAGE" ? 10 : 1);
        nextTotalHours = roundCurrency(Number(defaultH));
        nextHoursRemaining = Math.max(0, roundCurrency(nextTotalHours - hoursUsed));
      }

      // Guard operational status transitions
      let nextStatus = (input.status || purchase.status).trim().toUpperCase();
      if (!ALLOWED_ADMIN_EDIT_STATUSES.has(nextStatus)) {
        return {
          success: false as const,
          error: `Status "${nextStatus}" cannot be assigned directly via Edit.`,
        };
      }
      if (purchase.paymentStatus !== "PAID" && nextStatus === "ACTIVE") {
        return {
          success: false as const,
          error: "Unpaid purchases cannot be marked ACTIVE without payment verification.",
        };
      }

      // Automatically recalculate ACTIVE <-> EXPIRED when dates or active status change on paid purchases
      if (purchase.paymentStatus === "PAID" && nextStatus !== "CANCELLED") {
        nextStatus = resolveEffectiveAddOnPurchaseStatus({
          currentStatus: nextStatus,
          paymentStatus: purchase.paymentStatus,
          billingModel: targetBillingModel,
          expiresAt: nextExpiresAt,
          totalHoursPurchased: nextTotalHours,
          hoursRemaining: nextHoursRemaining,
          now,
        });
      }

      const prevStartKey = parseCalendarDateKey(purchase.serviceStartDate);
      const nextStartKey = parseCalendarDateKey(nextStartDate);
      const prevEndKey = parseCalendarDateKey(purchase.expiresAt);
      const nextEndKey = parseCalendarDateKey(nextExpiresAt);

      const isSignificantChange =
        isCatalogChanged ||
        prevStartKey !== nextStartKey ||
        prevEndKey !== nextEndKey ||
        nextTotalHours !== (purchase.totalHoursPurchased ?? null) ||
        nextStatus !== purchase.status;

      if (isSignificantChange && input.confirmSignificantChanges === false) {
        return {
          success: false as const,
          requiresConfirmation: true,
          error: "Confirmation is required before saving significant purchase changes.",
        };
      }

      const previousValues = {
        addOnId: purchase.addOnId,
        addOnName: purchase.addOnNameSnapshot,
        billingModel: purchase.billingModel,
        durationMonths: purchase.durationMonths ?? null,
        serviceStartDate: prevStartKey,
        expiresAt: prevEndKey,
        totalHoursPurchased: purchase.totalHoursPurchased ?? null,
        hoursUsed,
        hoursRemaining: purchase.hoursRemaining ?? null,
        status: purchase.status,
        notes: purchase.notes ?? null,
        adminRemarks: purchase.adminRemarks ?? null,
      };

      const nextNotes =
        input.notes !== undefined ? input.notes?.trim() || null : purchase.notes;
      const nextAdminRemarks =
        input.adminRemarks !== undefined
          ? input.adminRemarks?.trim() || null
          : purchase.adminRemarks;

      const updated = await tx.addOnPurchase.update({
        where: { id: purchase.id },
        data: {
          addOnId: targetAddOn.id,
          addOnNameSnapshot: targetAddOn.name,
          billingModel: targetBillingModel,
          durationOptionId: nextDurationOptionId,
          durationMonths: nextDurationMonths,
          serviceStartDate: nextStartDate,
          expiresAt: nextExpiresAt,
          totalHoursPurchased: nextTotalHours,
          hoursRemaining: nextHoursRemaining,
          notes: nextNotes,
          adminRemarks: nextAdminRemarks,
          status: nextStatus,
        },
        include: {
          addOn: true,
          durationOption: true,
          invoice: true,
        },
      });

      // Record hour delta in usage log if total hours changed
      const prevRemaining = purchase.hoursRemaining ?? null;
      if (
        prevRemaining !== null &&
        nextHoursRemaining !== null &&
        Math.abs(nextHoursRemaining - prevRemaining) > 0.001
      ) {
        await tx.addOnHourUsageLog.create({
          data: {
            purchaseId: purchase.id,
            hoursDelta: roundCurrency(nextHoursRemaining - prevRemaining),
            hoursBefore: prevRemaining,
            hoursAfter: nextHoursRemaining,
            actionType: "ADMIN_ADJUSTMENT",
            reason: `Purchase edit: ${cleanReason}`,
            actorUserId,
          },
        });
      }

      const updatedValues = {
        addOnId: updated.addOnId,
        addOnName: updated.addOnNameSnapshot,
        billingModel: updated.billingModel,
        durationMonths: updated.durationMonths ?? null,
        serviceStartDate: parseCalendarDateKey(updated.serviceStartDate),
        expiresAt: parseCalendarDateKey(updated.expiresAt),
        totalHoursPurchased: updated.totalHoursPurchased ?? null,
        hoursUsed,
        hoursRemaining: updated.hoursRemaining ?? null,
        status: updated.status,
        notes: updated.notes ?? null,
        adminRemarks: updated.adminRemarks ?? null,
      };

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "ADDON_PURCHASE_EDITED",
          entityType: "AddOnPurchase",
          entityId: purchase.id,
          metadata: {
            purchaseId: purchase.id,
            purchaseNumber: purchase.purchaseNumber,
            userId: purchase.userId,
            memberId: purchase.user?.memberProfile?.memberId || null,
            reason: cleanReason,
            previousValues,
            updatedValues,
            financialRecordsPreserved: true,
            originalTotalAmount: Number(purchase.totalAmount || 0),
            commercialPriceVariance: commercialVariance,
            completedVisitsPreserved: (purchase.careVisits || []).length,
            editedAt: now.toISOString(),
          },
        },
      });

      return { success: true as const, purchase: updated };
    });

    return res;
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to update add-on purchase.",
    };
  }
}

export async function getMemberAddOnsStateCore(userId: string, database: any = defaultDb) {
  await syncExpiredDurationAddOns(database).catch(() => {});

  const [{ taxConfig, addOns }, purchases, subscription] = await Promise.all([
    getAddOnCatalogCore({ includeInactive: false, publicOnly: true }, database),
    database.addOnPurchase.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: {
        addOn: true,
        invoice: { select: { id: true, invoiceNumber: true, referenceNumber: true, paymentStatus: true, isGstTaxInvoice: true } },
        usageLogs: {
          orderBy: { createdAt: "desc" },
          take: 10,
          include: {
            employee: { select: { firstName: true, lastName: true, employeeId: true } },
          },
        },
        refunds: true,
      },
    }),
    database.subscription.findFirst({
      where: { userId, status: { in: ["ACTIVE", "EXPIRING", "SCHEDULED"] } },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, startDate: true, endDate: true },
    }),
  ]);

  return {
    taxConfig,
    catalog: addOns,
    purchases: purchases || [],
    activeAddOns: (purchases || []).filter((p: any) => p.status === "ACTIVE"),
    subscription: subscription || null,
  };
}

export async function getAdminAddOnsDashboardDataCore(database: any = defaultDb) {
  if (database !== defaultDb) {
    await syncExpiredDurationAddOns(database).catch(() => {});
  }

  const [{ taxConfig, addOns }, rawPurchases, refunds, addOnVisits, activeEmployees, auditLogs, allVisitSchedules] = await Promise.all([
    getAddOnCatalogCore({ includeInactive: true }, database),
    database.addOnPurchase.findMany({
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
                salutation: true,
                firstName: true,
                lastName: true,
                mobileNumber: true,
              },
            },
          },
        },
        addOn: true,
        durationOption: true,
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            referenceNumber: true,
            paymentStatus: true,
            isGstTaxInvoice: true,
          },
        },
        payments: {
          orderBy: { createdAt: "desc" },
          select: { id: true, status: true, amount: true, provider: true, reference: true, paymentMethod: true, createdAt: true },
        },
        usageLogs: {
          orderBy: { createdAt: "desc" },
          include: {
            employee: { select: { firstName: true, lastName: true, employeeId: true } },
          },
        },
        refunds: true,
      },
    }),
    database.addOnRefund.findMany({
      orderBy: { createdAt: "desc" },
    }),
    database.careVisit.findMany({
      where: { addOnPurchaseId: { not: null } },
      orderBy: { scheduledStart: "asc" },
      take: 1000,
      include: {
        assignedEmp: { select: { id: true, employeeId: true, firstName: true, lastName: true, designation: true } },
        addOnPurchase: { select: { id: true, purchaseNumber: true, addOnNameSnapshot: true } },
        careCase: {
          include: {
            elder: { select: { firstName: true, lastName: true } },
          },
        },
      },
    }),
    database.employee.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, employeeId: true, firstName: true, lastName: true, designation: true },
      orderBy: { firstName: "asc" },
    }),
    typeof database.auditLog?.findMany === "function"
      ? database.auditLog.findMany({
          where: {
            entityType: "AddOnPurchase",
          },
          orderBy: { createdAt: "desc" },
          take: 500,
          include: {
            actor: { select: { id: true, name: true, email: true } },
          },
        })
      : Promise.resolve([]),
    typeof database.addOnVisitSchedule?.findMany === "function"
      ? database.addOnVisitSchedule.findMany({
          where: { isActive: true },
          orderBy: { createdAt: "asc" },
          include: {
            assignedEmp: { select: { id: true, employeeId: true, firstName: true, lastName: true, designation: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const todayStart = parseCalendarDateToUTC(getBusinessTodayKey(new Date())) || new Date();
  let hasExpiredToSync = false;
  const purchases = (rawPurchases || []).map((p: any) => {
    if (database === defaultDb && p.status === "ACTIVE" && p.expiresAt && new Date(p.expiresAt) < todayStart) {
      hasExpiredToSync = true;
      return { ...p, status: "EXPIRED" };
    }
    return p;
  });

  if (hasExpiredToSync && database === defaultDb) {
    try {
      const nextServer = require("next/server");
      if (typeof nextServer?.after === "function") {
        nextServer.after(() => syncExpiredDurationAddOns(database).catch(() => {}));
      } else {
        syncExpiredDurationAddOns(database).catch(() => {});
      }
    } catch {
      syncExpiredDurationAddOns(database).catch(() => {});
    }
  }

  const auditLogsByPurchase = new Map<string, any[]>();
  for (const log of auditLogs || []) {
    const arr = auditLogsByPurchase.get(log.entityId) || [];
    arr.push({
      id: log.id,
      action: log.action,
      actorUserId: log.actorUserId || null,
      actorName: log.actor?.name || log.actor?.email || log.actorUserId || "System",
      actorEmail: log.actor?.email || null,
      metadata: log.metadata || null,
      createdAt: log.createdAt,
    });
    auditLogsByPurchase.set(log.entityId, arr);
  }

  const { summarizeOhaPurchaseSchedule } = require("./oha-scheduling");
  const { computeOhaMonthlyHourMonitor } = require("./monthly-hours");

  const visitsByPurchase = new Map<string, any[]>();
  for (const v of addOnVisits || []) {
    if (!v.addOnPurchaseId) continue;
    const arr = visitsByPurchase.get(v.addOnPurchaseId) || [];
    arr.push(v);
    visitsByPurchase.set(v.addOnPurchaseId, arr);
  }

  const schedulesByPurchase = new Map<string, any[]>();
  for (const s of allVisitSchedules || []) {
    if (!s.addOnPurchaseId) continue;
    const arr = schedulesByPurchase.get(s.addOnPurchaseId) || [];
    arr.push(s);
    schedulesByPurchase.set(s.addOnPurchaseId, arr);
  }

  const enrichedPurchases = (purchases || []).map((p: any) => {
    const pVisits = visitsByPurchase.get(p.id) || [];
    const pSchedules = schedulesByPurchase.get(p.id) || [];
    return {
      ...p,
      editLogs: auditLogsByPurchase.get(p.id) || [],
      visitSchedules: pSchedules,
      careVisits: pVisits,
      scheduleSummary: summarizeOhaPurchaseSchedule(pSchedules, pVisits),
      monthlyMonitor: computeOhaMonthlyHourMonitor(p, pVisits, p.usageLogs || []),
    };
  });

  // Build Revenue & Usage Reports reconciled from verified purchases
  const salesByServiceMap = new Map<string, { name: string; count: number; base: number; tax: number; total: number }>();
  const salesByDurationMap = new Map<string, { label: string; count: number; total: number }>();

  let totalPurchases = 0;
  let activeCount = 0;
  let expiredCount = 0;
  let depletedCount = 0;
  let pendingPaymentCount = 0;
  let paidCount = 0;
  let refundedCount = 0;
  let totalPaidRevenue = 0;
  let totalPaidBase = 0;
  let totalPaidTax = 0;
  let totalPendingAmount = 0;
  let totalRefundedAmount = 0;
  let totalHoursPurchased = 0;
  let totalHoursConsumed = 0;
  let totalHoursRemaining = 0;
  const activeMembersSet = new Set<string>();

  for (const p of purchases || []) {
    totalPurchases += 1;
    const total = Number(p.totalAmount || 0);
    const base = Number(p.baseAmount || 0);
    const tax = Number(p.taxAmount || 0);

    if (p.status === "ACTIVE") {
      activeCount += 1;
      activeMembersSet.add(p.userId);
    } else if (p.status === "EXPIRED") {
      expiredCount += 1;
    } else if (p.status === "DEPLETED") {
      depletedCount += 1;
    } else if (p.status === "REFUNDED") {
      refundedCount += 1;
    }

    if (p.paymentStatus === "UNPAID" || p.paymentStatus === "VERIFICATION_PENDING") {
      pendingPaymentCount += 1;
      totalPendingAmount = roundCurrency(totalPendingAmount + total);
    } else if (p.paymentStatus === "PAID") {
      paidCount += 1;
      totalPaidRevenue = roundCurrency(totalPaidRevenue + total);
      totalPaidBase = roundCurrency(totalPaidBase + base);
      totalPaidTax = roundCurrency(totalPaidTax + tax);

      const svc = salesByServiceMap.get(p.addOnNameSnapshot) || {
        name: p.addOnNameSnapshot,
        count: 0,
        base: 0,
        tax: 0,
        total: 0,
      };
      svc.count += 1;
      svc.base = roundCurrency(svc.base + base);
      svc.tax = roundCurrency(svc.tax + tax);
      svc.total = roundCurrency(svc.total + total);
      salesByServiceMap.set(p.addOnNameSnapshot, svc);

      const durLabel =
        p.billingModel === "RECURRING_DURATION"
          ? `${p.durationMonths || 1} Month(s)`
          : p.billingModel === "HOUR_PACKAGE"
          ? "10 Hours Package"
          : `${p.quantity || 1} Hr Adhoc`;
      const dur = salesByDurationMap.get(durLabel) || { label: durLabel, count: 0, total: 0 };
      dur.count += 1;
      dur.total = roundCurrency(dur.total + total);
      salesByDurationMap.set(durLabel, dur);

      if (p.totalHoursPurchased !== null && p.totalHoursPurchased !== undefined) {
        totalHoursPurchased = roundCurrency(totalHoursPurchased + Number(p.totalHoursPurchased));
        totalHoursConsumed = roundCurrency(totalHoursConsumed + Number(p.hoursUsed || 0));
        totalHoursRemaining = roundCurrency(totalHoursRemaining + Number(p.hoursRemaining || 0));
      }
    }
  }

  for (const r of refunds || []) {
    totalRefundedAmount = roundCurrency(totalRefundedAmount + Number(r.amount || 0));
  }

  return {
    taxConfig,
    addOns,
    purchases: enrichedPurchases,
    refunds: refunds || [],
    addOnVisits: addOnVisits || [],
    employees: activeEmployees || [],
    report: {
      totalPurchases,
      activeCount,
      activeMemberCount: activeMembersSet.size,
      expiredCount,
      depletedCount,
      pendingPaymentCount,
      paidCount,
      refundedCount,
      totalPaidRevenue,
      totalPaidBase,
      totalPaidTax,
      totalPendingAmount,
      totalRefundedAmount,
      totalHoursPurchased,
      totalHoursConsumed,
      totalHoursRemaining,
      salesByService: Array.from(salesByServiceMap.values()),
      salesByDuration: Array.from(salesByDurationMap.values()),
    },
  };
}
