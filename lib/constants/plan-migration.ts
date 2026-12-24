export const MIGRATION_REASON_CATEGORIES = [
  { value: "BEREAVEMENT", label: "Bereavement / Loss of Spouse" },
  { value: "PLAN_UPGRADE", label: "Plan Upgrade" },
  { value: "PLAN_DOWNGRADE", label: "Plan Downgrade" },
  { value: "DURATION_CHANGE", label: "Duration Change" },
  { value: "MEMBER_REQUEST", label: "Member Request" },
  { value: "OTHER", label: "Other" },
] as const;

export type MigrationReasonCategory =
  (typeof MIGRATION_REASON_CATEGORIES)[number]["value"];

export interface MigrationCatalogDuration {
  months: number;
  documentedTotal: number;
  hasDiscount?: boolean;
  discountNote?: string | null;
}

export interface MigrationCatalogVariant {
  variantType: "SINGLE" | "COUPLE";
  monthlyBasePrice: number;
  monthlyGst: number;
  monthlyTotal: number;
  durations: MigrationCatalogDuration[];
}

export interface MigrationCatalogPlan {
  id: string;
  slug: string;
  name: string;
  variants: MigrationCatalogVariant[];
}

export function getMigrationReasonLabel(category?: string | null): string {
  const found = MIGRATION_REASON_CATEGORIES.find((c) => c.value === category);
  return found ? found.label : category || "Plan Migration";
}

/**
 * Normalizes carePricingService.getCatalog() output for Admin plan migration.
 * Note: getCatalog() already filters active plans in Prisma and omits the `active`
 * boolean property, so we must only exclude explicitly inactive or internal demo plans.
 */
export function buildMigrationCatalog(rawCatalog: any[] | null | undefined): MigrationCatalogPlan[] {
  return (rawCatalog || [])
    .filter((p: any) => p && p.active !== false && p.slug !== "internal-razorpay-demo")
    .map((p: any) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      variants: (p.variants || []).map((v: any) => ({
        variantType: String(v.variantType).toUpperCase() === "COUPLE" ? "COUPLE" : "SINGLE",
        monthlyBasePrice: Number(v.monthlyBasePrice || 0),
        monthlyGst: Number(v.monthlyGst || 0),
        monthlyTotal: Number(v.monthlyTotal || 0),
        durations: (v.durations || []).map((d: any) => ({
          months: Number(d.months),
          documentedTotal: Number(d.documentedTotal || 0),
          hasDiscount: Boolean(d.hasDiscount),
          discountNote: d.discountNote || null,
        })),
      })),
    }));
}
