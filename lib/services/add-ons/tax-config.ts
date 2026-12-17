import { db as defaultDb } from "@/lib/db";

export const COMPANY_TAX_SETTING_KEY = "COMPANY_TAX_CONFIG";
export const STANDARD_GST_TAX_CODE = "STANDARD_GST_18";

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export interface CompanyTaxConfig {
  gstRegistered: boolean;
  gstin: string | null;
  gstReviewStatus: "PENDING_REVIEW" | "VERIFIED_GST_REGISTERED" | "NON_GST_EXEMPT";
  gstRatePercent: number;
  legalNotice: string;
  updatedAt?: string | null;
  updatedById?: string | null;
}

export const DEFAULT_COMPANY_TAX_CONFIG: CompanyTaxConfig = {
  gstRegistered: false,
  gstin: null,
  gstReviewStatus: "PENDING_REVIEW",
  gstRatePercent: 18,
  legalNotice:
    "Sunshine Eldercare GST registration is pending verification (no GSTIN configured). Invoices are issued as Non-GST Service Invoices without GSTIN or GST collected until GST registration is verified.",
};

export function roundCurrency(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function isValidIndianGstin(gstin: string | null | undefined): boolean {
  if (!gstin) return false;
  return GSTIN_REGEX.test(gstin.trim().toUpperCase());
}

export async function getCompanyTaxConfig(database: any = defaultDb): Promise<CompanyTaxConfig> {
  const [setting, taxRule] = await Promise.all([
    database.websiteSetting?.findUnique
      ? database.websiteSetting.findUnique({ where: { key: COMPANY_TAX_SETTING_KEY } })
      : Promise.resolve(null),
    database.taxRule?.findUnique
      ? database.taxRule.findUnique({ where: { taxCode: STANDARD_GST_TAX_CODE } })
      : Promise.resolve(null),
  ]);

  let parsed: Partial<CompanyTaxConfig> = {};
  if (setting?.value) {
    try {
      parsed = JSON.parse(setting.value);
    } catch {
      parsed = {};
    }
  }

  const gstRatePercent =
    typeof taxRule?.rate === "number" && taxRule.active
      ? taxRule.rate
      : typeof parsed.gstRatePercent === "number"
      ? parsed.gstRatePercent
      : DEFAULT_COMPANY_TAX_CONFIG.gstRatePercent;

  const cleanGstin =
    typeof parsed.gstin === "string" && parsed.gstin.trim()
      ? parsed.gstin.trim().toUpperCase()
      : null;

  const gstRegistered = Boolean(parsed.gstRegistered && cleanGstin && isValidIndianGstin(cleanGstin));

  const gstReviewStatus: CompanyTaxConfig["gstReviewStatus"] = gstRegistered
    ? "VERIFIED_GST_REGISTERED"
    : parsed.gstReviewStatus === "NON_GST_EXEMPT"
    ? "NON_GST_EXEMPT"
    : "PENDING_REVIEW";

  return {
    gstRegistered,
    gstin: gstRegistered ? cleanGstin : cleanGstin,
    gstReviewStatus,
    gstRatePercent,
    legalNotice: gstRegistered
      ? `GST Registered (${cleanGstin}). Tax Invoices will include ${gstRatePercent}% GST breakdown.`
      : DEFAULT_COMPANY_TAX_CONFIG.legalNotice,
    updatedAt: parsed.updatedAt || null,
    updatedById: parsed.updatedById || null,
  };
}

export async function updateCompanyTaxConfigCore(
  input: {
    gstRegistered: boolean;
    gstin?: string | null;
    gstReviewStatus?: "PENDING_REVIEW" | "VERIFIED_GST_REGISTERED" | "NON_GST_EXEMPT";
    gstRatePercent?: number;
  },
  actorUserId: string,
  database: any = defaultDb
): Promise<{ success: boolean; error?: string; config?: CompanyTaxConfig }> {
  const rate =
    typeof input.gstRatePercent === "number" && !Number.isNaN(input.gstRatePercent)
      ? input.gstRatePercent
      : 18;

  if (rate < 0 || rate > 28) {
    return { success: false, error: "Configured GST rate must be between 0% and 28%." };
  }

  const cleanGstin = input.gstin?.trim() ? input.gstin.trim().toUpperCase() : null;

  if (input.gstRegistered) {
    if (!cleanGstin || !isValidIndianGstin(cleanGstin)) {
      return {
        success: false,
        error:
          "A valid 15-character Indian GSTIN is required before enabling GST Tax Invoice issuance. Never invent a GSTIN.",
      };
    }
  }

  const reviewStatus: CompanyTaxConfig["gstReviewStatus"] = input.gstRegistered
    ? "VERIFIED_GST_REGISTERED"
    : input.gstReviewStatus === "NON_GST_EXEMPT"
    ? "NON_GST_EXEMPT"
    : "PENDING_REVIEW";

  const nextValue: CompanyTaxConfig = {
    gstRegistered: Boolean(input.gstRegistered),
    gstin: cleanGstin,
    gstReviewStatus: reviewStatus,
    gstRatePercent: rate,
    legalNotice: input.gstRegistered
      ? `GST Registered (${cleanGstin}). Tax Invoices will include ${rate}% GST breakdown.`
      : DEFAULT_COMPANY_TAX_CONFIG.legalNotice,
    updatedAt: new Date().toISOString(),
    updatedById: actorUserId,
  };

  await database.$transaction(async (tx: any) => {
    await tx.taxRule.upsert({
      where: { taxCode: STANDARD_GST_TAX_CODE },
      update: { rate, active: true },
      create: {
        taxCode: STANDARD_GST_TAX_CODE,
        taxName: `GST ${rate}%`,
        rate,
        taxType: "GST",
        applicability: "ALL",
        active: true,
      },
    });

    await tx.websiteSetting.upsert({
      where: { key: COMPANY_TAX_SETTING_KEY },
      update: {
        value: JSON.stringify(nextValue),
        updatedById: actorUserId,
      },
      create: {
        key: COMPANY_TAX_SETTING_KEY,
        value: JSON.stringify(nextValue),
        updatedById: actorUserId,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId,
        action: "COMPANY_TAX_CONFIG_UPDATED",
        entityType: "WebsiteSetting",
        entityId: COMPANY_TAX_SETTING_KEY,
        metadata: nextValue as any,
      },
    });
  });

  return { success: true, config: nextValue };
}

export interface AddOnPriceCalculation {
  baseAmount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  gstRegistered: boolean;
  gstinSnapshot: string | null;
  taxTreatment: "GST_TAX_INVOICE" | "NON_GST_SERVICE_INVOICE";
  isGstTaxInvoice: boolean;
  // Tariff sheet reference (always shown transparently for admin/catalogue verification)
  referenceBaseAmount: number;
  referenceGstRate: number;
  referenceGstAmount: number;
  referenceTotalWithGst: number;
}

/**
 * Authoritative add-on price & tax calculation adhering strictly to Sunshine Eldercare's
 * configured legal GST status.
 *
 * Rules:
 * - For duration-based packages (OHA Lite, OHA): the pricing sheet specifies package totals
 *   (₹2,950 / ₹8,850 / ₹17,700 / ₹35,400 and ₹5,900 / ₹17,700 / ₹35,400 / ₹70,800).
 *   When GST-registered, base + GST are split from the configured package rate at `gstRatePercent`.
 *   When NOT GST-registered, `taxAmount = 0` and `taxRate = 0` (Non-GST Service Invoice).
 * - For hourly packages (OHA 10 Hours, Adhoc OHA 1 Hour): the pricing sheet specifies Base + 18% GST.
 *   When GST-registered (`taxMode === "STANDARD_GST"`), `Total = Base * qty + (Base * qty * rate%)`.
 *   When NOT GST-registered, `GST = 0`, `Total = Base * qty`, and NO GST is collected or claimed on invoice.
 */
export function calculateAddOnLineAmounts(params: {
  billingModel: string;
  taxMode: string;
  unitBaseAmount: number;
  unitTotalAmount: number;
  quantity: number;
  taxConfig: CompanyTaxConfig;
}): AddOnPriceCalculation {
  const qty = Math.max(1, Math.floor(params.quantity || 1));
  const gstAppliesByConfig =
    params.taxConfig.gstRegistered &&
    Boolean(params.taxConfig.gstin) &&
    params.taxMode === "STANDARD_GST";

  const refRate = params.taxMode === "STANDARD_GST" ? params.taxConfig.gstRatePercent : 0;

  if (params.billingModel === "RECURRING_DURATION") {
    const pkgTotal = roundCurrency(params.unitTotalAmount * qty);
    const refBase = refRate > 0 ? roundCurrency(pkgTotal / (1 + refRate / 100)) : pkgTotal;
    const refGst = roundCurrency(pkgTotal - refBase);

    if (gstAppliesByConfig && refRate > 0) {
      return {
        baseAmount: refBase,
        taxRate: refRate,
        taxAmount: refGst,
        totalAmount: pkgTotal,
        gstRegistered: true,
        gstinSnapshot: params.taxConfig.gstin,
        taxTreatment: "GST_TAX_INVOICE",
        isGstTaxInvoice: true,
        referenceBaseAmount: refBase,
        referenceGstRate: refRate,
        referenceGstAmount: refGst,
        referenceTotalWithGst: pkgTotal,
      };
    }

    // Non-GST Service Invoice: preserve exact supplied package price, zero GST claimed
    return {
      baseAmount: pkgTotal,
      taxRate: 0,
      taxAmount: 0,
      totalAmount: pkgTotal,
      gstRegistered: false,
      gstinSnapshot: null,
      taxTreatment: "NON_GST_SERVICE_INVOICE",
      isGstTaxInvoice: false,
      referenceBaseAmount: refBase,
      referenceGstRate: refRate,
      referenceGstAmount: refGst,
      referenceTotalWithGst: pkgTotal,
    };
  }

  // HOUR_PACKAGE, ADHOC_HOURLY, or ONE_TIME: Base * qty + applicable GST
  const refBase = roundCurrency(params.unitBaseAmount * qty);
  const refGst = refRate > 0 ? roundCurrency((refBase * refRate) / 100) : 0;
  const refTotal = roundCurrency(refBase + refGst);

  if (gstAppliesByConfig && refRate > 0) {
    return {
      baseAmount: refBase,
      taxRate: refRate,
      taxAmount: refGst,
      totalAmount: refTotal,
      gstRegistered: true,
      gstinSnapshot: params.taxConfig.gstin,
      taxTreatment: "GST_TAX_INVOICE",
      isGstTaxInvoice: true,
      referenceBaseAmount: refBase,
      referenceGstRate: refRate,
      referenceGstAmount: refGst,
      referenceTotalWithGst: refTotal,
    };
  }

  return {
    baseAmount: refBase,
    taxRate: 0,
    taxAmount: 0,
    totalAmount: refBase,
    gstRegistered: false,
    gstinSnapshot: null,
    taxTreatment: "NON_GST_SERVICE_INVOICE",
    isGstTaxInvoice: false,
    referenceBaseAmount: refBase,
    referenceGstRate: refRate,
    referenceGstAmount: refGst,
    referenceTotalWithGst: refTotal,
  };
}
