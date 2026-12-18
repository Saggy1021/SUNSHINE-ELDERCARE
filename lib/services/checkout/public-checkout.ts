import { Prisma } from "@prisma/client";
import { db as defaultDb } from "@/lib/db";
import { carePricingService } from "@/lib/services/care-plans";
import { taxService } from "@/lib/services/tax";
import { ensureAddOnCatalogSeeded, resolveAddOnServiceHours } from "@/lib/services/add-ons/catalog";
import { previewAddOnQuoteCore } from "@/lib/services/add-ons/purchases";
import { roundCurrency } from "@/lib/services/add-ons/tax-config";
import { logger } from "@/lib/logger";

export interface PublicCheckoutAddOnItem {
  addOnIdOrSlug: string;
  durationMonths?: number | null;
  quantity?: number | null;
}

export interface CreateCombinedCheckoutOrderInput {
  userId: string;
  planSlug: string;
  variantType: "SINGLE" | "COUPLE";
  months: number;
  addOns?: PublicCheckoutAddOnItem[];
  idempotencyKey?: string | null;
  correlationId?: string | null;
}

export interface CombinedCheckoutOrderResult {
  success: boolean;
  error?: string;
  reusedExisting?: boolean;
  alreadyPaid?: boolean;
  correlationId: string;
  invoice?: any;
}

function generateTempCheckoutRef(): string {
  const ts = Date.now();
  const rnd = Math.floor(Math.random() * 10000)
    .toString()
    .padStart(4, "0");
  return `INV-${ts}-${rnd}`;
}

async function allocateAddOnNumber(tx: any): Promise<string> {
  if (tx.addOnSequence?.upsert) {
    const seq = await tx.addOnSequence.upsert({
      where: { id: "AON_SEQ" },
      update: { current: { increment: 1 } },
      create: { id: "AON_SEQ", current: 1001 },
    });
    return `AON-${seq.current}`;
  }
  return `AON-${Date.now()}-${Math.floor(Math.random() * 999)}`;
}

/**
 * Creates one authoritative, transactional, idempotent PUBLIC_CHECKOUT order (Invoice + CarePlan line item +
 * distinct AddOnPurchase records & line items) strictly from server-side catalog pricing.
 * Never trusts client-submitted prices or totals.
 */
export async function createCombinedCheckoutOrderCore(
  input: CreateCombinedCheckoutOrderInput,
  database: any = defaultDb
): Promise<CombinedCheckoutOrderResult> {
  const correlationId =
    input.correlationId?.trim() ||
    `chk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const idempotencyKey = input.idempotencyKey?.trim() || null;

  try {
    // 1. Check idempotency key first before creating any new records
    if (idempotencyKey) {
      const existingInvoice = await database.invoice.findUnique({
        where: { idempotencyKey },
        include: { lineItems: true, addOnPurchases: true },
      });
      if (existingInvoice) {
        if (existingInvoice.userId !== input.userId) {
          return {
            success: false,
            error: "Unauthorized idempotency key reference.",
            correlationId,
          };
        }
        logger.info("PUBLIC_CHECKOUT_IDEMPOTENT_REUSE", {
          correlationId,
          userId: input.userId,
          invoiceId: existingInvoice.id,
          paymentStatus: existingInvoice.paymentStatus,
        });
        return {
          success: true,
          reusedExisting: true,
          alreadyPaid:
            existingInvoice.paymentStatus === "PAID" || existingInvoice.status === "PAID",
          correlationId,
          invoice: existingInvoice,
        };
      }
    }

    // 2. Verify active authenticated customer
    const user = await database.user.findUnique({
      where: { id: input.userId },
      include: { memberProfile: true },
    });

    if (!user) {
      return { success: false, error: "Member account not found.", correlationId };
    }
    if (user.status !== "ACTIVE") {
      return {
        success: false,
        error: "Please verify your email address before completing checkout.",
        correlationId,
      };
    }

    // 3. Server-authoritative CarePlan pricing + tax lookup
    const planPricing = await carePricingService.lookupPrice({
      planSlug: input.planSlug,
      variantType: input.variantType,
      months: Number(input.months),
    });
    const planTax = await taxService.calculateCarePlanTax(planPricing);

    // 4. Server-authoritative Add-On catalog pricing + deduplication
    await ensureAddOnCatalogSeeded(database);
    const dedupedAddOns = new Map<string, PublicCheckoutAddOnItem>();
    for (const rawItem of input.addOns || []) {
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
        return { success: false, error: qRes.error, correlationId };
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

    // 5. Compute combined authoritative totals
    const addOnsSubtotal = roundCurrency(
      quotedAddOns.reduce((sum, q) => sum + Number(q.quote.baseAmount), 0)
    );
    const addOnsTaxTotal = roundCurrency(
      quotedAddOns.reduce((sum, q) => sum + Number(q.quote.taxAmount), 0)
    );
    const addOnsGrandTotal = roundCurrency(
      quotedAddOns.reduce((sum, q) => sum + Number(q.quote.totalAmount), 0)
    );

    const combinedSubtotal =
      planTax.subtotal !== null
        ? roundCurrency(planTax.subtotal + addOnsSubtotal)
        : addOnsGrandTotal > 0
        ? roundCurrency(planTax.total + addOnsSubtotal)
        : null;
    const combinedTax =
      planTax.taxAmount !== null
        ? roundCurrency(planTax.taxAmount + addOnsTaxTotal)
        : addOnsTaxTotal > 0
        ? addOnsTaxTotal
        : null;
    const combinedTotal = roundCurrency(planTax.total + addOnsGrandTotal);

    const anyGstInvoice = quotedAddOns.some(
      (q) => q.quote.isGstTaxInvoice && q.quote.gstinSnapshot
    );
    const gstinSnapshot =
      quotedAddOns.find((q) => q.quote.gstinSnapshot)?.quote.gstinSnapshot || null;
    const taxTreatmentNote = quotedAddOns.some((q) => !q.quote.gstRegistered)
      ? "Service Invoice (Non-GST Billing unless GSTIN configured)."
      : null;

    const customerName = user.memberProfile?.firstName
      ? [user.memberProfile.salutation, user.memberProfile.firstName, user.memberProfile.lastName]
          .filter(Boolean)
          .join(" ")
          .trim()
      : user.name || "Member";

    // 6. Atomic Transaction: Invoice + LineItems + Distinct AddOnPurchases + AuditLog
    const createdInvoice = await database.$transaction(async (tx: any) => {
      const referenceNumber = generateTempCheckoutRef();

      const invoice = await tx.invoice.create({
        data: {
          referenceNumber,
          userId: user.id,
          planId: planPricing.planSlug,
          carePlanSlug: planPricing.planSlug,
          variantType: planPricing.variantType,
          durationMonths: planPricing.months,
          source: "PUBLIC_CHECKOUT",
          idempotencyKey: idempotencyKey || null,
          customerName,
          customerEmail: user.email,
          customerAddress: user.memberProfile?.serviceAddress || null,
          customerPhone: user.memberProfile?.mobileNumber || null,
          subtotal: combinedSubtotal !== null ? new Prisma.Decimal(combinedSubtotal) : null,
          taxAmount: combinedTax !== null ? new Prisma.Decimal(combinedTax) : null,
          total: new Prisma.Decimal(combinedTotal),
          currency: "INR",
          status: "DRAFT",
          paymentStatus: "UNPAID",
          isGstTaxInvoice: anyGstInvoice,
          gstinSnapshot,
          taxTreatmentNote,
          lineItems: {
            create: [
              {
                description: `${planPricing.planName} - ${planPricing.variantType} (${planPricing.months} Month${planPricing.months > 1 ? "s" : ""})`,
                planName: planPricing.planName,
                variantType: planPricing.variantType,
                durationMonths: planPricing.months,
                discountNote: planPricing.discountNote,
                quantity: 1,
                unitPrice: new Prisma.Decimal(planTax.subtotal ?? planTax.total),
                discount: new Prisma.Decimal(0),
                taxClassification: "CARE_PLAN_GST",
                taxRateApplied:
                  planTax.taxRateApplied !== null
                    ? new Prisma.Decimal(planTax.taxRateApplied)
                    : new Prisma.Decimal(0),
                taxAmount:
                  planTax.taxAmount !== null ? new Prisma.Decimal(planTax.taxAmount) : null,
                lineTotal: new Prisma.Decimal(planTax.total),
              },
              ...quotedAddOns.map((q) => {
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
                    q.addOn.billingModel === "RECURRING_DURATION" ? q.option.durationMonths : null,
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

      const createdPurchases: any[] = [];
      for (const q of quotedAddOns) {
        const purchaseNumber = await allocateAddOnNumber(tx);
        const pIdemKey = idempotencyKey
          ? `order-addon-${idempotencyKey}-${q.addOn.id}`
          : `order-addon-${invoice.id}-${q.addOn.id}`;

        const purchase = await tx.addOnPurchase.create({
          data: {
            purchaseNumber,
            userId: user.id,
            memberProfileId: user.memberProfile?.id || null,
            addOnId: q.addOn.id,
            durationOptionId: q.option.id,
            addOnNameSnapshot: q.addOn.name,
            billingModel: q.addOn.billingModel,
            durationMonths:
              q.addOn.billingModel === "RECURRING_DURATION" ? q.option.durationMonths : null,
            quantity: q.quantity,
            unitHours: q.unitHours,
            totalHoursPurchased: q.totalHoursPurchased,
            hoursUsed: 0,
            hoursRemaining: q.totalHoursPurchased,
            baseAmount: new Prisma.Decimal(q.quote.baseAmount),
            taxRate: new Prisma.Decimal(q.quote.taxRate),
            taxAmount: new Prisma.Decimal(q.quote.taxAmount),
            totalAmount: new Prisma.Decimal(q.quote.totalAmount),
            gstRegisteredAtPurchase: q.quote.gstRegistered,
            gstinSnapshot: q.quote.gstinSnapshot,
            taxTreatmentSnapshot: q.quote.taxTreatment,
            status: "PENDING_PAYMENT",
            paymentStatus: "UNPAID",
            approvalStatus: "PENDING_APPROVAL",
            requiresAdminReview: true,
            fulfillmentStatus: "NOT_SCHEDULED",
            source: "PUBLIC_CHECKOUT",
            invoiceId: invoice.id,
            idempotencyKey: pIdemKey,
            createdById: user.id,
          },
        });
        createdPurchases.push(purchase);
      }

      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "PUBLIC_CHECKOUT_ORDER_CREATED",
          entityType: "Invoice",
          entityId: invoice.id,
          metadata: {
            correlationId,
            planSlug: planPricing.planSlug,
            variantType: planPricing.variantType,
            months: planPricing.months,
            planTotal: planTax.total,
            addOnCount: createdPurchases.length,
            addOnIds: createdPurchases.map((p) => p.purchaseNumber),
            combinedTotal,
          },
        },
      });

      return { ...invoice, addOnPurchases: createdPurchases };
    });

    logger.info("PUBLIC_CHECKOUT_ORDER_CREATED", {
      correlationId,
      userId: user.id,
      invoiceId: createdInvoice.id,
      planSlug: planPricing.planSlug,
      variantType: planPricing.variantType,
      months: planPricing.months,
      addOnCount: quotedAddOns.length,
      combinedTotal,
    });

    return {
      success: true,
      reusedExisting: false,
      alreadyPaid: false,
      correlationId,
      invoice: createdInvoice,
    };
  } catch (err: any) {
    logger.error("PUBLIC_CHECKOUT_ORDER_FAILED", {
      correlationId,
      userId: input.userId,
      error: err?.message || String(err),
    });
    return {
      success: false,
      error: err?.message || "Unable to create checkout order. Please try again.",
      correlationId,
    };
  }
}
