import { db as defaultDb } from "@/lib/db";
import { unstable_cache } from "next/cache";
import {
  calculateAddOnLineAmounts,
  COMPANY_TAX_SETTING_KEY,
  DEFAULT_COMPANY_TAX_CONFIG,
  getCompanyTaxConfig,
  roundCurrency,
  STANDARD_GST_TAX_CODE,
  type AddOnPriceCalculation,
  type CompanyTaxConfig,
} from "./tax-config";

export interface AddOnSeedSpec {
  slug: string;
  name: string;
  description: string;
  price: number;
  pricingType: "RECURRING" | "ONE_TIME";
  billingModel: "RECURRING_DURATION" | "HOUR_PACKAGE" | "ADHOC_HOURLY";
  taxMode: "STANDARD_GST" | "EXEMPT" | "ZERO_RATED";
  defaultHours: number | null;
  requiresScheduling: boolean;
  allowMultipleActive: boolean;
  sortOrder: number;
  options: Array<{
    durationMonths: number;
    hoursIncluded: number | null;
    baseAmount: number;
    taxRate: number;
    taxAmount: number;
    totalAmount: number;
  }>;
}

export const PUBLIC_MEMBERSHIP_ADDON_SLUGS = new Set(["oha-lite", "oha"]);
export const ADMIN_ONLY_ADDON_SLUGS = new Set(["oha-10-hours", "adhoc-oha-1-hour"]);

/**
 * Identifies add-on services restricted strictly to Administrator assignment
 * (excluded from all public membership pages, signup, and customer checkout flows).
 */
export function isAdminOnlyAddOn(addon: {
  slug?: string | null;
  billingModel?: string | null;
} | null | undefined): boolean {
  if (!addon) return false;
  const slug = String(addon.slug || "").toLowerCase().trim();
  if (ADMIN_ONLY_ADDON_SLUGS.has(slug)) return true;
  if (PUBLIC_MEMBERSHIP_ADDON_SLUGS.has(slug)) return false;
  return addon.billingModel === "HOUR_PACKAGE" || addon.billingModel === "ADHOC_HOURLY";
}

/**
 * Resolves authoritative service-hour entitlements:
 * - OHA Lite: 5 hours per purchased month (1M=5, 3M=15, 6M=30, 12M=60)
 * - OHA: 10 hours per purchased month (1M=10, 3M=30, 6M=60, 12M=120)
 * - Hourly packages / Adhoc hourly: option.hoursIncluded (or defaultHours) * quantity
 */
export function resolveAddOnServiceHours(params: {
  addOn: {
    slug?: string | null;
    billingModel?: string | null;
    defaultHours?: number | null;
  };
  option?: {
    durationMonths?: number | null;
    hoursIncluded?: number | null;
  } | null;
  quantity?: number | null;
}): {
  unitHours: number | null;
  totalHoursPurchased: number | null;
  hoursPerMonth: number | null;
} {
  const slug = String(params.addOn?.slug || "").toLowerCase().trim();
  const billingModel = params.addOn?.billingModel || "RECURRING_DURATION";
  const qty = Math.max(1, Math.floor(Number(params.quantity || 1)));

  if (billingModel === "RECURRING_DURATION") {
    const months = Math.max(1, Math.floor(Number(params.option?.durationMonths || 1)));
    const canonicalPerMonth =
      slug === "oha-lite"
        ? 5
        : slug === "oha"
        ? 10
        : params.addOn?.defaultHours !== null && params.addOn?.defaultHours !== undefined
        ? Number(params.addOn.defaultHours)
        : null;
    const optionHours =
      params.option?.hoursIncluded !== null && params.option?.hoursIncluded !== undefined
        ? Number(params.option.hoursIncluded)
        : null;
    const totalHours =
      optionHours !== null && optionHours > 0
        ? roundCurrency(optionHours)
        : canonicalPerMonth !== null
        ? roundCurrency(canonicalPerMonth * months)
        : null;
    const hoursPerMonth =
      canonicalPerMonth !== null
        ? canonicalPerMonth
        : totalHours !== null
        ? roundCurrency(totalHours / months)
        : null;
    return {
      unitHours: hoursPerMonth,
      totalHoursPurchased: totalHours,
      hoursPerMonth,
    };
  }

  const unitHours =
    params.option?.hoursIncluded !== null && params.option?.hoursIncluded !== undefined
      ? Number(params.option.hoursIncluded)
      : params.addOn?.defaultHours !== null && params.addOn?.defaultHours !== undefined
      ? Number(params.addOn.defaultHours)
      : null;

  return {
    unitHours,
    totalHoursPurchased: unitHours !== null ? roundCurrency(unitHours * qty) : null,
    hoursPerMonth: null,
  };
}

export const OFFICIAL_ADDON_CATALOG_SEED: AddOnSeedSpec[] = [
  {
    slug: "oha-lite",
    name: "OHA Lite",
    description:
      "Periodic Online/On-call Health Assistance (OHA Lite) subscription add-on. Includes 5 dedicated service hours per month across 1, 3, 6, and 12 month plans.",
    price: 2950,
    pricingType: "RECURRING",
    billingModel: "RECURRING_DURATION",
    taxMode: "STANDARD_GST",
    defaultHours: 5,
    requiresScheduling: true,
    allowMultipleActive: true,
    sortOrder: 1,
    options: [
      { durationMonths: 1, hoursIncluded: 5, baseAmount: 2500, taxRate: 18, taxAmount: 450, totalAmount: 2950 },
      { durationMonths: 3, hoursIncluded: 15, baseAmount: 7500, taxRate: 18, taxAmount: 1350, totalAmount: 8850 },
      { durationMonths: 6, hoursIncluded: 30, baseAmount: 15000, taxRate: 18, taxAmount: 2700, totalAmount: 17700 },
      { durationMonths: 12, hoursIncluded: 60, baseAmount: 30000, taxRate: 18, taxAmount: 5400, totalAmount: 35400 },
    ],
  },
  {
    slug: "oha",
    name: "OHA",
    description:
      "Comprehensive Health Assistance (OHA) subscription add-on. Includes 10 dedicated service hours per month across 1, 3, 6, and 12 month plans.",
    price: 5900,
    pricingType: "RECURRING",
    billingModel: "RECURRING_DURATION",
    taxMode: "STANDARD_GST",
    defaultHours: 10,
    requiresScheduling: true,
    allowMultipleActive: true,
    sortOrder: 2,
    options: [
      { durationMonths: 1, hoursIncluded: 10, baseAmount: 5000, taxRate: 18, taxAmount: 900, totalAmount: 5900 },
      { durationMonths: 3, hoursIncluded: 30, baseAmount: 15000, taxRate: 18, taxAmount: 2700, totalAmount: 17700 },
      { durationMonths: 6, hoursIncluded: 60, baseAmount: 30000, taxRate: 18, taxAmount: 5400, totalAmount: 35400 },
      { durationMonths: 12, hoursIncluded: 120, baseAmount: 60000, taxRate: 18, taxAmount: 10800, totalAmount: 70800 },
    ],
  },
  {
    slug: "oha-10-hours",
    name: "OHA – 10 Hours",
    description:
      "Prepaid 10-hour OHA service balance package. Base ₹5,000 + 18% GST (₹900) = ₹5,900. Deducted strictly per verified completed visit hours.",
    price: 5000,
    pricingType: "ONE_TIME",
    billingModel: "HOUR_PACKAGE",
    taxMode: "STANDARD_GST",
    defaultHours: 10,
    requiresScheduling: true,
    allowMultipleActive: true,
    sortOrder: 3,
    options: [
      { durationMonths: 0, hoursIncluded: 10, baseAmount: 5000, taxRate: 18, taxAmount: 900, totalAmount: 5900 },
    ],
  },
  {
    slug: "adhoc-oha-1-hour",
    name: "Adhoc OHA – 1 Hour",
    description:
      "On-demand hourly OHA assistance billed per hour. Base ₹424 + 18% GST (₹76.32) = ₹500.32 per hour.",
    price: 424,
    pricingType: "ONE_TIME",
    billingModel: "ADHOC_HOURLY",
    taxMode: "STANDARD_GST",
    defaultHours: 1,
    requiresScheduling: true,
    allowMultipleActive: true,
    sortOrder: 4,
    options: [
      { durationMonths: 0, hoursIncluded: 1, baseAmount: 424, taxRate: 18, taxAmount: 76.32, totalAmount: 500.32 },
    ],
  },
];

let seedCompletedOnce = false;

/**
 * Idempotently ensures the canonical 4 OHA Add-on Services, 18% TaxRule, and CompanyTaxConfig
 * exist in PostgreSQL without overwriting any administrator pricing or description changes.
 */
export async function ensureAddOnCatalogSeeded(database: any = defaultDb, forceCheck = false) {
  if (seedCompletedOnce && !forceCheck && database === defaultDb) return;

  // Fast single-query check on production defaultDb so cold lambdas don't serialize 10 seed queries
  if (database === defaultDb && !forceCheck && typeof database.addOn?.count === "function") {
    try {
      const canonicalCount = await database.addOn.count({
        where: { slug: { in: OFFICIAL_ADDON_CATALOG_SEED.map((s) => s.slug) } },
      });
      if (canonicalCount >= OFFICIAL_ADDON_CATALOG_SEED.length) {
        seedCompletedOnce = true;
        return;
      }
    } catch {
      // Fall through to idempotent seed repair loop
    }
  }

  if (typeof database.taxRule?.upsert === "function") {
    const existingRule = await database.taxRule.findUnique({
      where: { taxCode: STANDARD_GST_TAX_CODE },
    });
    if (!existingRule) {
      await database.taxRule.create({
        data: {
          taxCode: STANDARD_GST_TAX_CODE,
          taxName: "GST 18%",
          rate: 18,
          taxType: "GST",
          applicability: "ALL",
          active: true,
        },
      }).catch(() => {});
    }
  }

  if (typeof database.websiteSetting?.findUnique === "function") {
    const existingSetting = await database.websiteSetting.findUnique({
      where: { key: COMPANY_TAX_SETTING_KEY },
    });
    if (!existingSetting) {
      await database.websiteSetting.create({
        data: {
          key: COMPANY_TAX_SETTING_KEY,
          value: JSON.stringify(DEFAULT_COMPANY_TAX_CONFIG),
        },
      }).catch(() => {});
    }
  }

  if (typeof database.addOn?.findUnique === "function") {
    for (const spec of OFFICIAL_ADDON_CATALOG_SEED) {
      let addOn = await database.addOn.findUnique({
        where: { slug: spec.slug },
        include: { durationOptions: true },
      });

      if (!addOn) {
        addOn = await database.addOn.create({
          data: {
            slug: spec.slug,
            name: spec.name,
            description: spec.description,
            price: spec.price,
            pricingType: spec.pricingType,
            billingModel: spec.billingModel,
            taxMode: spec.taxMode,
            taxClassification: STANDARD_GST_TAX_CODE,
            defaultHours: spec.defaultHours,
            requiresScheduling: spec.requiresScheduling,
            allowMultipleActive: spec.allowMultipleActive,
            sortOrder: spec.sortOrder,
            active: true,
          },
          include: { durationOptions: true },
        });
      } else if (
        spec.defaultHours !== null &&
        (addOn.defaultHours === null || addOn.defaultHours === undefined) &&
        typeof database.addOn?.update === "function"
      ) {
        addOn = await database.addOn
          .update({
            where: { id: addOn.id },
            data: { defaultHours: spec.defaultHours },
            include: { durationOptions: true },
          })
          .catch(() => addOn);
      }

      if (typeof database.addOnDurationOption?.findUnique === "function") {
        for (const opt of spec.options) {
          const existingOpt = (addOn.durationOptions || []).find(
            (o: any) => o.durationMonths === opt.durationMonths
          );
          if (!existingOpt) {
            await database.addOnDurationOption.create({
              data: {
                addOnId: addOn.id,
                durationMonths: opt.durationMonths,
                hoursIncluded: opt.hoursIncluded,
                baseAmount: opt.baseAmount,
                taxRate: opt.taxRate,
                taxAmount: opt.taxAmount,
                totalAmount: opt.totalAmount,
                active: true,
              },
            }).catch(() => {});
          } else if (
            opt.hoursIncluded !== null &&
            (existingOpt.hoursIncluded === null || existingOpt.hoursIncluded === undefined) &&
            typeof database.addOnDurationOption?.update === "function"
          ) {
            await database.addOnDurationOption
              .update({
                where: { id: existingOpt.id },
                data: { hoursIncluded: opt.hoursIncluded },
              })
              .catch(() => {});
          }
        }
      }
    }
  }

  if (database === defaultDb) {
    seedCompletedOnce = true;
  }
}

export interface AddOnCatalogOptionDto {
  id: string;
  durationMonths: number;
  hoursIncluded: number | null;
  active: boolean;
  storedBaseAmount: number;
  storedTaxRate: number;
  storedTaxAmount: number;
  storedTotalAmount: number;
  computedQuote: AddOnPriceCalculation;
}

export interface AddOnCatalogItemDto {
  id: string;
  slug: string | null;
  name: string;
  description: string | null;
  price: number;
  pricingType: string;
  billingModel: string;
  taxMode: string;
  defaultHours: number | null;
  requiresScheduling: boolean;
  allowMultipleActive: boolean;
  sortOrder: number;
  active: boolean;
  options: AddOnCatalogOptionDto[];
}

async function queryAddOnCatalogRaw(
  options?: { includeInactive?: boolean; publicOnly?: boolean },
  database: any = defaultDb
): Promise<{ taxConfig: CompanyTaxConfig; addOns: AddOnCatalogItemDto[] }> {
  await ensureAddOnCatalogSeeded(database);

  const [taxConfig, rows] = await Promise.all([
    getCompanyTaxConfig(database),
    database.addOn.findMany({
      where: options?.includeInactive ? undefined : { active: true },
      include: {
        durationOptions: {
          where: options?.includeInactive ? undefined : { active: true },
          orderBy: { durationMonths: "asc" },
        },
      },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const filteredRows = options?.publicOnly
    ? (rows || []).filter((r: any) => !isAdminOnlyAddOn(r))
    : rows || [];

  const addOns: AddOnCatalogItemDto[] = filteredRows.map((row: any) => {
    const rowSlug = String(row.slug || "").toLowerCase().trim();
    const resolvedDefaultHours =
      row.defaultHours !== null && row.defaultHours !== undefined
        ? Number(row.defaultHours)
        : rowSlug === "oha-lite"
        ? 5
        : rowSlug === "oha"
        ? 10
        : null;
    return {
      id: row.id,
      slug: row.slug || null,
      name: row.name,
      description: row.description || null,
      price: Number(row.price),
      pricingType: row.pricingType,
      billingModel: row.billingModel || "RECURRING_DURATION",
      taxMode: row.taxMode || "STANDARD_GST",
      defaultHours: resolvedDefaultHours,
      requiresScheduling: row.requiresScheduling ?? true,
      allowMultipleActive: row.allowMultipleActive ?? true,
      sortOrder: row.sortOrder ?? 0,
      active: Boolean(row.active),
      options: (row.durationOptions || []).map((opt: any) => {
        const storedBase = Number(opt.baseAmount);
        const storedTotal = Number(opt.totalAmount);
        const computedQuote = calculateAddOnLineAmounts({
          billingModel: row.billingModel || "RECURRING_DURATION",
          taxMode: row.taxMode || "STANDARD_GST",
          unitBaseAmount: storedBase,
          unitTotalAmount: storedTotal,
          quantity: 1,
          taxConfig,
        });
        const hrs = resolveAddOnServiceHours({
          addOn: { ...row, defaultHours: resolvedDefaultHours },
          option: opt,
          quantity: 1,
        });
        return {
          id: opt.id,
          durationMonths: opt.durationMonths,
          hoursIncluded: hrs.totalHoursPurchased,
          active: Boolean(opt.active),
          storedBaseAmount: storedBase,
          storedTaxRate: Number(opt.taxRate),
          storedTaxAmount: Number(opt.taxAmount),
          storedTotalAmount: storedTotal,
          computedQuote,
        };
      }),
    };
  });

  return { taxConfig, addOns };
}

const getNextCachedPublicAddOnCatalog = unstable_cache(
  async () => queryAddOnCatalogRaw({ includeInactive: false, publicOnly: true }, defaultDb),
  ["public-addon-catalog-v1"],
  { revalidate: 300, tags: ["addon-catalog"] }
);

export async function getAddOnCatalogCore(
  options?: { includeInactive?: boolean; publicOnly?: boolean },
  database: any = defaultDb
): Promise<{ taxConfig: CompanyTaxConfig; addOns: AddOnCatalogItemDto[] }> {
  if (database === defaultDb && options?.publicOnly && !options?.includeInactive) {
    try {
      return await getNextCachedPublicAddOnCatalog();
    } catch {
      // Fallback when executed outside Next.js incrementalCache
    }
  }
  return queryAddOnCatalogRaw(options, database);
}

export async function getCachedPublicAddOnCatalog() {
  return getAddOnCatalogCore({ includeInactive: false, publicOnly: true }, defaultDb);
}

export async function adminUpdateAddOnServiceCore(
  params: {
    addOnId: string;
    name?: string;
    description?: string | null;
    active?: boolean;
    taxMode?: "STANDARD_GST" | "EXEMPT" | "ZERO_RATED";
    requiresScheduling?: boolean;
    allowMultipleActive?: boolean;
  },
  actorUserId: string,
  database: any = defaultDb
) {
  const existing = await database.addOn.findUnique({ where: { id: params.addOnId } });
  if (!existing) {
    return { success: false, error: "Add-on service not found." };
  }

  const updated = await database.$transaction(async (tx: any) => {
    const row = await tx.addOn.update({
      where: { id: existing.id },
      data: {
        name: params.name !== undefined ? params.name.trim() : existing.name,
        description:
          params.description !== undefined ? params.description?.trim() || null : existing.description,
        active: params.active !== undefined ? Boolean(params.active) : existing.active,
        taxMode: params.taxMode !== undefined ? params.taxMode : existing.taxMode,
        requiresScheduling:
          params.requiresScheduling !== undefined
            ? Boolean(params.requiresScheduling)
            : existing.requiresScheduling,
        allowMultipleActive:
          params.allowMultipleActive !== undefined
            ? Boolean(params.allowMultipleActive)
            : existing.allowMultipleActive,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId,
        action: "ADDON_SERVICE_UPDATED",
        entityType: "AddOn",
        entityId: existing.id,
        metadata: {
          previous: {
            name: existing.name,
            description: existing.description,
            active: existing.active,
            taxMode: existing.taxMode,
          },
          updated: {
            name: row.name,
            description: row.description,
            active: row.active,
            taxMode: row.taxMode,
          },
        },
      },
    });

    return row;
  });

  return { success: true, addOn: updated };
}

export async function adminUpdateAddOnOptionPricingCore(
  params: {
    optionId: string;
    baseAmount: number;
    taxRate?: number;
    active?: boolean;
    reason?: string;
  },
  actorUserId: string,
  database: any = defaultDb
) {
  if (typeof params.baseAmount !== "number" || Number.isNaN(params.baseAmount) || params.baseAmount <= 0) {
    return { success: false, error: "Base amount must be greater than zero." };
  }

  const option = await database.addOnDurationOption.findUnique({
    where: { id: params.optionId },
    include: { addOn: true },
  });

  if (!option) {
    return { success: false, error: "Add-on pricing option not found." };
  }

  const taxConfig = await getCompanyTaxConfig(database);
  const taxRate =
    params.taxRate !== undefined && !Number.isNaN(params.taxRate)
      ? params.taxRate
      : option.addOn?.taxMode === "STANDARD_GST"
      ? taxConfig.gstRatePercent
      : 0;

  const baseAmount = roundCurrency(params.baseAmount);
  const taxAmount = roundCurrency((baseAmount * taxRate) / 100);
  const totalAmount = roundCurrency(baseAmount + taxAmount);

  const updated = await database.$transaction(async (tx: any) => {
    const row = await tx.addOnDurationOption.update({
      where: { id: option.id },
      data: {
        baseAmount,
        taxRate,
        taxAmount,
        totalAmount,
        active: params.active !== undefined ? Boolean(params.active) : option.active,
      },
    });

    // Keep base AddOn.price synchronized with 1-month or default option
    if (option.durationMonths === 0 || option.durationMonths === 1) {
      await tx.addOn.update({
        where: { id: option.addOnId },
        data: {
          price: option.addOn.billingModel === "RECURRING_DURATION" ? totalAmount : baseAmount,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId,
        action: "ADDON_OPTION_PRICING_UPDATED",
        entityType: "AddOnDurationOption",
        entityId: option.id,
        metadata: {
          addOnId: option.addOnId,
          addOnName: option.addOn?.name,
          durationMonths: option.durationMonths,
          previous: {
            baseAmount: Number(option.baseAmount),
            taxRate: Number(option.taxRate),
            taxAmount: Number(option.taxAmount),
            totalAmount: Number(option.totalAmount),
            active: option.active,
          },
          updated: {
            baseAmount,
            taxRate,
            taxAmount,
            totalAmount,
            active: row.active,
          },
          reason: params.reason?.trim() || "Admin pricing adjustment",
        },
      },
    });

    return row;
  });

  return { success: true, option: updated };
}
