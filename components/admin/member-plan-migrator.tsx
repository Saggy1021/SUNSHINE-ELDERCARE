"use client";

import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  CalendarDays,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  X,
  Info,
} from "lucide-react";
import {
  MIGRATION_REASON_CATEGORIES,
  type MigrationCatalogDuration,
  type MigrationCatalogVariant,
  type MigrationCatalogPlan,
} from "@/lib/constants/plan-migration";

export type {
  MigrationCatalogDuration,
  MigrationCatalogVariant,
  MigrationCatalogPlan,
};

export interface CurrentSubscriptionForMigration {
  id: string;
  planName: string;
  carePlanId: string | null;
  variantType: string | null;
  durationMonths: number | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
}

interface MemberPlanMigratorProps {
  memberUserId: string;
  memberName: string;
  hasSpouse: boolean;
  spouseName?: string | null;
  currentSubscription: CurrentSubscriptionForMigration;
  catalog: MigrationCatalogPlan[];
  onMigrated?: (result: {
    targetPlanId: string;
    newDurationMonths: number;
    effectiveDate: string;
    newEndDate: string;
    newTier: "SINGLE" | "COUPLE";
  }) => void;
}

function getTodayIsoIST(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function calculateEndIso(startDateStr: string, durationMonths: number): string {
  if (!startDateStr || !durationMonths) return "";
  const parts = startDateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return "";
  const [year, monthOneBased, day] = parts;
  const totalMonths = monthOneBased - 1 + durationMonths;
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const daysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(day, daysInMonth);
  return new Date(Date.UTC(targetYear, targetMonth, targetDay)).toISOString().split("T")[0];
}

function formatDisplayDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export function MemberPlanMigrator({
  memberUserId,
  memberName,
  hasSpouse,
  spouseName,
  currentSubscription,
  catalog,
  onMigrated,
}: MemberPlanMigratorProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);

  const defaultPlan =
    catalog.find((p) => p.id === currentSubscription.carePlanId) || catalog[0];
  const initialTier: "SINGLE" | "COUPLE" =
    currentSubscription.variantType?.toUpperCase() === "COUPLE" ? "COUPLE" : "SINGLE";
  const initialMonths = ([1, 3, 6, 12] as const).includes(
    (currentSubscription.durationMonths || 12) as any
  )
    ? ((currentSubscription.durationMonths || 12) as 1 | 3 | 6 | 12)
    : 12;

  const todayIso = getTodayIsoIST();
  const existingEndIso = currentSubscription.endDate
    ? new Date(currentSubscription.endDate).toISOString().split("T")[0]
    : "";

  const [targetPlanId, setTargetPlanId] = useState<string>(defaultPlan?.id || "");
  const [targetTier, setTargetTier] = useState<"SINGLE" | "COUPLE">(initialTier);
  const [targetDurationMonths, setTargetDurationMonths] = useState<1 | 3 | 6 | 12>(initialMonths);
  const [effectiveDate, setEffectiveDate] = useState<string>(todayIso);
  const [keepExistingEndDate, setKeepExistingEndDate] = useState<boolean>(false);
  const [newEndDate, setNewEndDate] = useState<string>(
    calculateEndIso(todayIso, initialMonths)
  );
  const [reasonCategory, setReasonCategory] = useState<string>(
    initialTier === "COUPLE" ? "BEREAVEMENT" : "PLAN_UPGRADE"
  );
  const [reasonDetails, setReasonDetails] = useState<string>("");
  const [financialAdjustmentNote, setFinancialAdjustmentNote] = useState<string>("");
  const [markSpouseInactive, setMarkSpouseInactive] = useState<boolean>(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPlan = useMemo(
    () => catalog.find((p) => p.id === targetPlanId) || catalog[0],
    [catalog, targetPlanId]
  );

  const selectedVariant = useMemo(() => {
    if (!selectedPlan) return undefined;
    return (
      selectedPlan.variants.find((v) => v.variantType === targetTier) ||
      selectedPlan.variants[0]
    );
  }, [selectedPlan, targetTier]);

  const selectedDuration = useMemo(() => {
    if (!selectedVariant) return undefined;
    return (
      selectedVariant.durations.find((d) => d.months === targetDurationMonths) ||
      selectedVariant.durations[0]
    );
  }, [selectedVariant, targetDurationMonths]);

  const isCoupleToSingle =
    currentSubscription.variantType?.toUpperCase() === "COUPLE" &&
    targetTier === "SINGLE";

  const handleOpen = () => {
    const tIso = getTodayIsoIST();
    setTargetPlanId(defaultPlan?.id || "");
    setTargetTier(initialTier);
    setTargetDurationMonths(initialMonths);
    setEffectiveDate(tIso);
    setKeepExistingEndDate(false);
    setNewEndDate(calculateEndIso(tIso, initialMonths));
    setReasonCategory(initialTier === "COUPLE" ? "BEREAVEMENT" : "PLAN_UPGRADE");
    setReasonDetails("");
    setFinancialAdjustmentNote("");
    setMarkSpouseInactive(false);
    setError(null);
    setIsOpen(true);
  };

  const handleDurationChange = (months: 1 | 3 | 6 | 12) => {
    setTargetDurationMonths(months);
    if (!keepExistingEndDate) {
      setNewEndDate(calculateEndIso(effectiveDate, months));
    }
  };

  const handleEffectiveDateChange = (val: string) => {
    setEffectiveDate(val);
    if (!keepExistingEndDate && val) {
      setNewEndDate(calculateEndIso(val, targetDurationMonths));
    }
  };

  const handleEndModeChange = (keepExisting: boolean) => {
    setKeepExistingEndDate(keepExisting);
    if (keepExisting && existingEndIso) {
      setNewEndDate(existingEndIso);
    } else {
      setNewEndDate(calculateEndIso(effectiveDate, targetDurationMonths));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!targetPlanId) {
      setError("Please select a target service plan.");
      return;
    }
    if (!effectiveDate) {
      setError("Effective start date is required.");
      return;
    }
    const finalEnd = keepExistingEndDate ? existingEndIso : newEndDate;
    if (!finalEnd) {
      setError("New end date is required.");
      return;
    }
    if (finalEnd < effectiveDate) {
      setError("New end date cannot be earlier than effective date.");
      return;
    }
    if (reasonDetails.trim().length < 5) {
      setError("Mandatory migration reason must be at least 5 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/admin/members/${memberUserId}/migrate-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentSubscriptionId: currentSubscription.id,
          targetPlanId,
          targetTier,
          targetDurationMonths,
          effectiveDate,
          keepExistingEndDate,
          newEndDate: finalEnd,
          reasonCategory,
          reasonDetails: reasonDetails.trim(),
          financialAdjustmentNote: financialAdjustmentNote.trim() || null,
          markSpouseInactive: isCoupleToSingle && hasSpouse ? markSpouseInactive : false,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to migrate membership plan.");
        return;
      }

      setIsOpen(false);
      if (onMigrated) {
        onMigrated({
          targetPlanId,
          newDurationMonths: data.newDurationMonths ?? targetDurationMonths,
          effectiveDate: data.effectiveDate ?? effectiveDate,
          newEndDate: data.newEndDate ?? finalEnd,
          newTier: data.newTier ?? targetTier,
        });
      }
      router.refresh();
    } catch (err: any) {
      setError(err?.message || "Network error while migrating plan.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (catalog.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#091329] hover:text-white bg-amber-100/90 hover:bg-[#091329] border border-amber-300 hover:border-[#091329] px-2.5 py-1 rounded transition-colors cursor-pointer"
        title="Migrate Member Subscription Plan"
      >
        <ArrowRightLeft className="h-3 w-3" /> Migrate Plan
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="migrate-plan-modal-title"
        >
          <div className="relative w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-2xl my-8 overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#091329] px-6 py-4 text-white">
              <div>
                <h2
                  id="migrate-plan-modal-title"
                  className="text-base font-bold flex items-center gap-2"
                >
                  <ArrowRightLeft className="h-4 w-4 text-[#B08A4A]" />
                  Migrate Membership Plan
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Member: <span className="font-semibold text-white">{memberName}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isSubmitting && setIsOpen(false)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
              {/* Current Plan Summary */}
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs">
                <p className="font-bold uppercase tracking-wider text-amber-900 mb-1.5">
                  Current Active Subscription
                </p>
                <div className="grid sm:grid-cols-3 gap-2 text-slate-700">
                  <div>
                    <span className="text-slate-500 block">Plan &amp; Tier</span>
                    <span className="font-semibold text-slate-900">
                      {currentSubscription.planName} ({currentSubscription.variantType || "CUSTOM"})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Period</span>
                    <span className="font-semibold text-slate-900">
                      {currentSubscription.durationMonths || "—"} Months ({currentSubscription.status})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Validity</span>
                    <span className="font-semibold text-slate-900">
                      {formatDisplayDate(currentSubscription.startDate)} –{" "}
                      {formatDisplayDate(currentSubscription.endDate)}
                    </span>
                  </div>
                </div>
              </div>

              {/* New Plan Configuration */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-100 pb-1.5">
                  New Plan Configuration
                </h3>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Target Service Plan *
                    </label>
                    <select
                      value={targetPlanId}
                      onChange={(e) => setTargetPlanId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-[#091329] focus:outline-none"
                    >
                      {catalog.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Plan Type *
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(["SINGLE", "COUPLE"] as const).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setTargetTier(tier)}
                          className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                            targetTier === tier
                              ? "border-[#091329] bg-[#091329] text-white"
                              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {tier === "SINGLE" ? "Single" : "Couple"}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Duration selector */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Duration *
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {([1, 3, 6, 12] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleDurationChange(m)}
                        className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          targetDurationMonths === m
                            ? "border-[#091329] bg-[#091329] text-white"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {m} {m === 1 ? "Month" : "Months"}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dynamic Database Catalogue Reference Price */}
                {selectedDuration && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="text-slate-600 flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5 text-[#B08A4A]" />
                      Catalogue Reference Price ({selectedPlan?.name} · {targetTier === "SINGLE" ? "Single" : "Couple"} · {targetDurationMonths}M)
                    </span>
                    <span className="font-mono font-bold text-[#091329] text-sm">
                      ₹{Number(selectedDuration.documentedTotal || 0).toLocaleString("en-IN")}
                      {selectedDuration.discountNote ? (
                        <span className="ml-1.5 text-[11px] font-sans font-normal text-emerald-700">
                          ({selectedDuration.discountNote})
                        </span>
                      ) : null}
                    </span>
                  </div>
                )}

                {/* Dates */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Effective Date *
                    </label>
                    <input
                      type="date"
                      value={effectiveDate}
                      onChange={(e) => handleEffectiveDateChange(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#091329] focus:outline-none"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        New End Date *
                      </label>
                      {existingEndIso && (
                        <label className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={keepExistingEndDate}
                            onChange={(e) => handleEndModeChange(e.target.checked)}
                            className="rounded border-slate-300"
                          />
                          Keep existing end date
                        </label>
                      )}
                    </div>
                    <input
                      type="date"
                      value={keepExistingEndDate && existingEndIso ? existingEndIso : newEndDate}
                      onChange={(e) => {
                        setKeepExistingEndDate(false);
                        setNewEndDate(e.target.value);
                      }}
                      min={effectiveDate}
                      disabled={keepExistingEndDate && Boolean(existingEndIso)}
                      required
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#091329] focus:outline-none disabled:bg-slate-100"
                    />
                  </div>
                </div>

                {/* Optional Spouse Inactivation when Couple -> Single */}
                {isCoupleToSingle && hasSpouse && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-xs">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={markSpouseInactive}
                        onChange={(e) => setMarkSpouseInactive(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300"
                      />
                      <span className="text-slate-700 leading-relaxed">
                        <strong className="text-slate-900">
                          Mark secondary member ({spouseName || "Spouse"}) as Inactive in active coverage
                        </strong>{" "}
                        — All historical spouse identity, document, and visit records are strictly preserved.
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {/* Mandatory Reason */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 border-b border-slate-100 pb-1.5">
                  Mandatory Audit Reason
                </h3>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Migration Reason Category *
                  </label>
                  <select
                    value={reasonCategory}
                    onChange={(e) => setReasonCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#091329] focus:outline-none"
                  >
                    {MIGRATION_REASON_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Reason / Remarks * <span className="text-rose-600 font-normal">(Required)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={reasonDetails}
                    onChange={(e) => setReasonDetails(e.target.value)}
                    required
                    minLength={5}
                    placeholder="Enter specific reason for migration (e.g., Bereavement of spouse — member continuing on Single Shield Shine plan)..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#091329] focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Permanently recorded on the subscription lineage and Admin Audit Log.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Billing / Financial Adjustment Note <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={financialAdjustmentNote}
                    onChange={(e) => setFinancialAdjustmentNote(e.target.value)}
                    placeholder="e.g., Offline pro-rata credit adjusted toward renewal / invoice INV-..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#091329] focus:outline-none"
                  />
                </div>
              </div>

              {/* Confirmation Summary */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                <p className="font-bold text-[#091329] flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5 text-[#B08A4A]" />
                  Migration Summary
                </p>
                <p className="text-slate-700">
                  <span className="font-semibold">From:</span> {currentSubscription.planName} (
                  {currentSubscription.variantType || "CUSTOM"} ·{" "}
                  {currentSubscription.durationMonths || "—"}M) &rarr;{" "}
                  <span className="font-semibold text-emerald-700">
                    To: {selectedPlan?.name || "—"} ({targetTier === "SINGLE" ? "Single" : "Couple"} ·{" "}
                    {targetDurationMonths}M)
                  </span>
                </p>
                <p className="text-slate-600">
                  New validity: <span className="font-medium text-slate-900">{formatDisplayDate(effectiveDate)}</span>{" "}
                  to{" "}
                  <span className="font-medium text-slate-900">
                    {formatDisplayDate(keepExistingEndDate && existingEndIso ? existingEndIso : newEndDate)}
                  </span>
                  . Previous subscription, invoices, payments, and completed visits will be preserved.
                </p>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || reasonDetails.trim().length < 5}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#091329] hover:bg-[#162850] text-xs font-semibold text-white shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Migrating Plan...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#B08A4A]" /> Confirm &amp; Migrate Plan
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
