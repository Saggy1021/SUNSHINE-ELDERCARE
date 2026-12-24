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

export function getMigrationReasonLabel(category?: string | null): string {
  const found = MIGRATION_REASON_CATEGORIES.find((c) => c.value === category);
  return found ? found.label : category || "Plan Migration";
}
