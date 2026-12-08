"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit2,
  Info,
  Lock,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  addPayrollAdjustmentAction,
  approvePayrollPeriodAction,
  approveSinglePayrollEntryAction,
  deleteOrVoidPayrollEntryAction,
  prepareOrRefreshPayrollPeriodAction,
  regenerateSingleEmployeeEntryAction,
  removePayrollAdjustmentAction,
  submitPayrollForApprovalAction,
  updatePayrollAdjustmentAction,
  updatePayrollEntryPaidDaysAction,
  voidAndRegeneratePaidDaysAction,
} from "@/app/actions/payroll";
import { AttendanceReviewModal } from "./AttendanceReviewModal";
import { formatINR, formatShortDate, getPeriodStatusBadge } from "./formatters";

interface PayrollPrepareTabProps {
  periods: any[];
  selectedPeriod: any | null;
  employees?: any[];
  policy: any;
  currentIST?: {
    year: number;
    month: number;
    monthKey: string;
    periodLabel: string;
  };
  canPrepare: boolean;
  canApprove: boolean;
  onSelectPeriod: (periodId: string | null) => Promise<void>;
  onRefresh: (periodId?: string | null) => Promise<void>;
  onGoToPayslips: () => void;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const VARIABLE_EARNING_CATEGORIES = [
  { value: "OVERTIME", label: "Overtime" },
  { value: "EXTRA_DUTY", label: "Extra Duty" },
  { value: "BONUS", label: "Bonus" },
  { value: "INCENTIVE", label: "Incentive" },
  { value: "ARREARS", label: "Arrears" },
  { value: "REIMBURSEMENT", label: "Reimbursement (Non-Taxable)" },
  { value: "OTHER_EARNING", label: "Other Earnings" },
] as const;

const CATEGORY_LABEL_MAP: Record<string, string> = {
  OVERTIME: "Overtime",
  EXTRA_DUTY: "Extra Duty",
  BONUS: "Bonus",
  INCENTIVE: "Incentive",
  ARREARS: "Arrears",
  REIMBURSEMENT: "Reimbursement",
  OTHER_EARNING: "Other Earnings",
  ADVANCE_RECOVERY: "Advance Recovery",
  LOAN_EMI: "Loan EMI",
  PENALTY: "Penalty",
  OTHER_DEDUCTION: "Other Deduction",
  POST_APPROVAL_CORRECTION: "Post-Approval Correction",
};

function getClientISTMonthYear(): { year: number; month: number } {
  const istKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [y, m] = istKey.split("-");
  return { year: Number(y) || 2026, month: Number(m) || 12 };
}

function makeClientKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function roundMoney(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

interface InlineDraftState {
  category: string;
  title: string;
  amount: string;
  reason: string;
  idempotencyKey: string;
}

function createEmptyDraft(): InlineDraftState {
  return {
    category: "OVERTIME",
    title: "",
    amount: "",
    reason: "",
    idempotencyKey: makeClientKey(),
  };
}

export function PayrollPrepareTab({
  periods,
  selectedPeriod,
  employees = [],
  policy,
  currentIST,
  canPrepare,
  canApprove,
  onSelectPeriod,
  onRefresh,
  onGoToPayslips,
}: PayrollPrepareTabProps) {
  const istDefault = useMemo(() => currentIST || getClientISTMonthYear(), [currentIST]);
  const [year, setYear] = useState<number>(selectedPeriod?.year || istDefault.year);
  const [month, setMonth] = useState<number>(selectedPeriod?.month || istDefault.month);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [rowSavingId, setRowSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Expanded employee breakdown rows
  const [expandedEntryIds, setExpandedEntryIds] = useState<Record<string, boolean>>({});
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, InlineDraftState>>({});
  const [editingAdj, setEditingAdj] = useState<{
    id: string;
    entryId: string;
    originalAmount: number;
    category: string;
    title: string;
    amount: string;
    reason: string;
  } | null>(null);

  // Attendance & Leave Management modal target
  const [reviewTarget, setReviewTarget] = useState<any | null>(null);

  // Editable Paid Days modal target
  const [paidDaysTarget, setPaidDaysTarget] = useState<any | null>(null);
  const [paidDaysModalValue, setPaidDaysModalValue] = useState("");
  const [paidDaysModalReason, setPaidDaysModalReason] = useState("");

  // Adjustment / Controlled Post-Approval Correction modal
  const [adjTarget, setAdjTarget] = useState<any | null>(null);
  const [adjType, setAdjType] = useState<"EARNING" | "DEDUCTION">("EARNING");
  const [adjCategory, setAdjCategory] = useState("BONUS");
  const [adjTitle, setAdjTitle] = useState("");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [adjPostApproval, setAdjPostApproval] = useState(false);
  const [adjModalKey, setAdjModalKey] = useState<string>(() => makeClientKey());

  // Delete / Void confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleteReason, setDeleteReason] = useState("");

  // Approval confirmation modal
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [approvalNotes, setApprovalNotes] = useState("");

  // Sync month/year if parent explicitly changes selectedPeriod to a different period
  useEffect(() => {
    if (selectedPeriod) {
      setYear(selectedPeriod.year);
      setMonth(selectedPeriod.month);
    }
  }, [selectedPeriod?.id]);

  // Only show selectedPeriod if it matches the selected (month, year)
  const activePeriod =
    selectedPeriod && selectedPeriod.year === year && selectedPeriod.month === month
      ? selectedPeriod
      : null;

  const existingPeriodForSelection = useMemo(
    () => periods.find((p) => p.year === year && p.month === month) || null,
    [periods, year, month]
  );

  const selectableYears = useMemo(() => {
    const set = new Set<number>();
    const minY = Math.min(2024, istDefault.year - 2);
    const maxY = Math.max(2030, istDefault.year + 2);
    for (let y = minY; y <= maxY; y++) set.add(y);
    for (const p of periods) {
      if (Number.isInteger(p.year)) set.add(p.year);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [istDefault.year, periods]);

  const activeSalariedEmployeesPreview = useMemo(() => {
    const list = employees.filter((e) => e.status === "ACTIVE" && e.salaryStructure?.isActive);
    const groups = new Map<string, any[]>();
    for (const emp of list) {
      const key = emp.designation || "Other";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(emp);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [employees]);

  const isPeriodLocked =
    activePeriod &&
    ["APPROVED", "PAYSLIPS_GENERATED", "PAYMENT_PARTIALLY_COMPLETED", "PAYMENT_COMPLETED"].includes(
      activePeriod.status
    );

  // Group active employees by Designation
  const groupedEntries = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const entry of activePeriod?.entries || []) {
      const key = entry.designation || "Other";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(entry);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [activePeriod]);

  const handlePeriodDropdownChange = async (nextMonth: number, nextYear: number) => {
    setMonth(nextMonth);
    setYear(nextYear);
    setFeedback(null);
    const matching = periods.find((p) => p.month === nextMonth && p.year === nextYear);
    if (matching) {
      if (activePeriod?.id === matching.id) return;
      await onSelectPeriod(matching.id);
    } else if (activePeriod !== null) {
      await onSelectPeriod(null);
    }
  };

  const toggleExpand = (entryId: string) => {
    setExpandedEntryIds((prev) => ({ ...prev, [entryId]: !prev[entryId] }));
    setInlineDrafts((prev) => (prev[entryId] ? prev : { ...prev, [entryId]: createEmptyDraft() }));
  };

  const updateInlineDraft = (entryId: string, patch: Partial<InlineDraftState>) => {
    setInlineDrafts((prev) => ({
      ...prev,
      [entryId]: { ...(prev[entryId] || createEmptyDraft()), ...patch },
    }));
  };

  const handlePrepareOrRefresh = async () => {
    if (busyRef.current) return;
    if (isPeriodLocked) {
      setFeedback({
        type: "err",
        text: `${MONTHS[month - 1]} ${year} is already approved/locked and cannot be overwritten.`,
      });
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await prepareOrRefreshPayrollPeriodAction(year, month);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setFeedback({ type: "ok", text: `${res.period.periodLabel} payroll calculated successfully.` });
        await onRefresh(res.period.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to prepare payroll period." });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleInlineAddVariableEarning = async (entry: any) => {
    const draft = inlineDrafts[entry.id] || createEmptyDraft();
    const numericAmt = Number(draft.amount);
    if (!draft.title.trim()) {
      setFeedback({ type: "err", text: "Please enter a description or line-item title." });
      return;
    }
    if (draft.amount === "" || !Number.isFinite(numericAmt) || numericAmt < 0) {
      setFeedback({ type: "err", text: "Please enter a valid non-negative INR amount." });
      return;
    }

    setRowSavingId(entry.id);
    setFeedback(null);
    try {
      const res = await addPayrollAdjustmentAction({
        payrollEntryId: entry.id,
        type: "EARNING",
        category: draft.category,
        title: draft.title.trim(),
        amount: numericAmt,
        reason: draft.reason.trim() || "Monthly payroll preparation entry",
        allowPostApproval: false,
        idempotencyKey: draft.idempotencyKey,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setInlineDrafts((prev) => ({ ...prev, [entry.id]: createEmptyDraft() }));
        setFeedback({
          type: "ok",
          text: `${
            (res as any).deduplicated ? "Already saved" : "Added"
          } ${CATEGORY_LABEL_MAP[draft.category] || draft.category} for ${entry.employeeName}.`,
        });
        await onRefresh(activePeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to add variable earning." });
    } finally {
      setRowSavingId(null);
    }
  };

  const handleSaveEditedAdjustment = async (entry: any) => {
    if (!editingAdj) return;
    const numericAmt = Number(editingAdj.amount);
    if (!editingAdj.title.trim()) {
      setFeedback({ type: "err", text: "Line-item title cannot be empty." });
      return;
    }
    if (editingAdj.amount === "" || !Number.isFinite(numericAmt) || numericAmt < 0) {
      setFeedback({ type: "err", text: "Please enter a valid non-negative INR amount." });
      return;
    }

    setRowSavingId(entry.id);
    setFeedback(null);
    try {
      const res = await updatePayrollAdjustmentAction({
        adjustmentId: editingAdj.id,
        category: editingAdj.category,
        title: editingAdj.title.trim(),
        amount: numericAmt,
        reason: editingAdj.reason.trim() || "Updated during payroll preparation",
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setEditingAdj(null);
        setFeedback({ type: "ok", text: `Updated variable entry for ${entry.employeeName}.` });
        await onRefresh(activePeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to update entry." });
    } finally {
      setRowSavingId(null);
    }
  };

  const handleRegenerateSingle = async (emp: any) => {
    if (!activePeriod) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await regenerateSingleEmployeeEntryAction({
        periodId: activePeriod.id,
        employeeId: emp.id,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setFeedback({
          type: "ok",
          text: `Generated payroll entry for ${emp.name} (${emp.employeeId}). Review and approve when ready.`,
        });
        await onRefresh(activePeriod.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to regenerate payroll entry." });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveSingleEntry = async (entry: any) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await approveSinglePayrollEntryAction({
        payrollEntryId: entry.id,
        approvalNotes: "Individual entry approved",
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setFeedback({
          type: "ok",
          text: `Approved & locked payroll entry for ${entry.employeeName} (${entry.employeeCode}).`,
        });
        await onRefresh(activePeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to approve payroll entry." });
    } finally {
      setBusy(false);
    }
  };

  const handleAddAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await addPayrollAdjustmentAction({
        payrollEntryId: adjTarget.id,
        type: adjType,
        category: adjCategory,
        title: adjTitle,
        amount: Number(adjAmount) || 0,
        reason: adjReason,
        allowPostApproval: adjPostApproval,
        idempotencyKey: adjModalKey,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setAdjTitle("");
        setAdjAmount("");
        setAdjReason("");
        setAdjModalKey(makeClientKey());
        setAdjTarget(null);
        await onRefresh(activePeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to add payroll adjustment." });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveAdjustment = async (adjustmentId: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await removePayrollAdjustmentAction(adjustmentId);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        await onRefresh(activePeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to remove payroll adjustment." });
    } finally {
      setBusy(false);
    }
  };

  const openPaidDaysModal = (entry: any) => {
    setFeedback(null);
    setPaidDaysTarget(entry);
    setPaidDaysModalValue(String(entry.paidDays ?? entry.calendarDays ?? 30));
    setPaidDaysModalReason("");
  };

  const handleSavePaidDaysModal = async (e: React.FormEvent, resetToDefault = false) => {
    e.preventDefault();
    if (!paidDaysTarget) return;
    const maxDays = Number(paidDaysTarget.calendarDays || 31);
    const parsed = Number(paidDaysModalValue);
    if (!resetToDefault) {
      if (paidDaysModalValue.trim() === "" || !Number.isFinite(parsed)) {
        setFeedback({ type: "err", text: "Paid Days must be a valid numeric value." });
        return;
      }
      if (parsed < 0) {
        setFeedback({ type: "err", text: "Paid Days cannot be negative." });
        return;
      }
      if (parsed > maxDays) {
        setFeedback({
          type: "err",
          text: `Paid Days (${parsed}) cannot exceed ${maxDays} calendar days for this payroll month.`,
        });
        return;
      }
    }
    if (paidDaysModalReason.trim().length < 3) {
      setFeedback({
        type: "err",
        text: "Please enter a reason (at least 3 characters) for updating Paid Days.",
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      if (paidDaysTarget.isLocked) {
        const res = await voidAndRegeneratePaidDaysAction({
          payrollEntryId: paidDaysTarget.id,
          paidDays: resetToDefault ? maxDays : parsed,
          reason: paidDaysModalReason.trim(),
          resetToDefault,
        });
        if (!res.success) {
          setFeedback({ type: "err", text: res.error });
        } else {
          setFeedback({
            type: "ok",
            text: `Controlled void & regenerate completed for ${paidDaysTarget.employeeName} (${paidDaysTarget.employeeCode}) — Rev ${res.revision} created with Paid Days = ${res.paidDays}. Audit history & prior payments preserved; click "Approve Entry" when ready to lock and generate the updated payslip.`,
          });
          setPaidDaysTarget(null);
          setPaidDaysModalReason("");
          await onRefresh(activePeriod?.id);
        }
      } else {
        const res = await updatePayrollEntryPaidDaysAction({
          payrollEntryId: paidDaysTarget.id,
          paidDays: resetToDefault ? maxDays : parsed,
          reason: paidDaysModalReason.trim(),
          resetToDefault,
        });
        if (!res.success) {
          setFeedback({ type: "err", text: res.error });
        } else {
          setFeedback({
            type: "ok",
            text: resetToDefault
              ? `Reset Paid Days for ${paidDaysTarget.employeeName} (${paidDaysTarget.employeeCode}) to ${maxDays} days and recalculated.`
              : `Saved Paid Days (${res.paidDays}) for ${paidDaysTarget.employeeName} (${paidDaysTarget.employeeCode}) and recalculated payroll.`,
          });
          setPaidDaysTarget(null);
          setPaidDaysModalReason("");
          await onRefresh(activePeriod?.id);
        }
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to update Paid Days." });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteOrVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await deleteOrVoidPayrollEntryAction({
        payrollEntryId: deleteTarget.id,
        reason: deleteReason,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setFeedback({
          type: "ok",
          text:
            res.mode === "VOIDED"
              ? `Authorised void/reversal completed for ${deleteTarget.employeeName} (${deleteTarget.employeeCode}). Financial history preserved in audit trail.`
              : `Deleted payroll entry for ${deleteTarget.employeeName} (${deleteTarget.employeeCode}). You can regenerate this employee individually anytime.`,
        });
        setDeleteTarget(null);
        setDeleteReason("");
        await onRefresh(activePeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to delete or void payroll entry." });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitForApproval = async () => {
    if (!activePeriod) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await submitPayrollForApprovalAction(activePeriod.id);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setFeedback({ type: "ok", text: "Payroll submitted for final approval." });
        await onRefresh(activePeriod.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to submit payroll for approval." });
    } finally {
      setBusy(false);
    }
  };

  const handleApprovePeriod = async () => {
    if (!activePeriod) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await approvePayrollPeriodAction(activePeriod.id, approvalNotes);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setApproveModalOpen(false);
        setApprovalNotes("");
        setFeedback({
          type: "ok",
          text: "Payroll approved and locked. Proceed to Payslips, Emails & Salary Payments.",
        });
        await onRefresh(activePeriod.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to approve payroll period." });
    } finally {
      setBusy(false);
    }
  };

  const discrepancyEntries = (activePeriod?.entries || []).filter(
    (e: any) => e.pendingLeaveDays > 0 || (e.unapprovedAbsenceDays > 0 && !e.attendanceReviewed)
  );
  const statutoryWarningEntries = (activePeriod?.entries || []).filter(
    (e: any) => Array.isArray(e.missingStatutoryConfig) && e.missingStatutoryConfig.length > 0
  );
  const missingEmployees = activePeriod?.missingEmployees || [];
  const selectedPeriodLabel = `${MONTHS[month - 1]} ${year}`;

  return (
    <div className="space-y-5">
      {/* Period Selector & Heading Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-3">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#091329]">
                Preparing Payroll — {selectedPeriodLabel}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Selected month and year represent the salary period being paid (independent of today&apos;s processing date).
                Default period uses Asia/Kolkata time.
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="payroll-month-select" className="block text-[11px] uppercase font-semibold text-slate-500 mb-1">
                  Payroll Month
                </label>
                <select
                  id="payroll-month-select"
                  value={month}
                  onChange={(e) => void handlePeriodDropdownChange(Number(e.target.value), year)}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm font-medium bg-white min-w-[150px]"
                >
                  {MONTHS.map((m, idx) => (
                    <option key={m} value={idx + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="payroll-year-select" className="block text-[11px] uppercase font-semibold text-slate-500 mb-1">
                  Payroll Year
                </label>
                <select
                  id="payroll-year-select"
                  value={year}
                  onChange={(e) => void handlePeriodDropdownChange(month, Number(e.target.value))}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm font-medium bg-white min-w-[110px]"
                >
                  {selectableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              {canPrepare && !isPeriodLocked && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePrepareOrRefresh}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#091329] text-white text-sm font-medium rounded-lg hover:bg-[#162850] disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
                  {existingPeriodForSelection ? "Recalculate Attendance & Fixed Pay" : `Prepare Payroll — ${selectedPeriodLabel}`}
                </button>
              )}

              {isPeriodLocked && (
                <span className="inline-flex items-center gap-1.5 px-3 py-2 bg-teal-50 border border-teal-200 text-teal-800 text-xs font-semibold rounded-lg">
                  <Lock className="h-3.5 w-3.5" />
                  Approved / Paid Period Preserved
                </span>
              )}
            </div>
          </div>

          {periods.length > 0 && (
            <div className="flex flex-col items-start lg:items-end gap-1">
              <span className="text-[11px] uppercase font-semibold text-slate-500">
                Payroll History ({periods.length})
              </span>
              <select
                value={activePeriod?.id || ""}
                onChange={(e) => {
                  const id = e.target.value;
                  if (!id) return;
                  const found = periods.find((p) => p.id === id);
                  if (found) {
                    setMonth(found.month);
                    setYear(found.year);
                  }
                  void onSelectPeriod(id);
                }}
                className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
              >
                <option value="">-- Jump to Existing Period --</option>
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.periodLabel} ({getPeriodStatusBadge(p.status).label})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Historical Attendance Tracking Start Date Policy Notice */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700">
        <Info className="h-4 w-4 text-[#091329] shrink-0 mt-0.5" />
        <div>
          <strong>Historical Attendance Rule:</strong> Digital attendance tracking began on{" "}
          <strong>{formatShortDate(policy?.attendanceTrackingStartDateKey || "2026-11-23")}</strong>. Days before that date are automatically covered without absence flags or LWP deductions; only post-tracking days use digital Attendance &amp; Leave logs.
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-0.5 hover:opacity-75">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {!activePeriod ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-[#091329]">
                {selectedPeriodLabel} Payroll Not Yet Prepared
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Click <strong>Prepare Payroll — {selectedPeriodLabel}</strong> above to initialize attendance, fixed salary components, variable earnings, and deductions for this month.
              </p>
            </div>
            {canPrepare && (
              <button
                type="button"
                disabled={busy}
                onClick={handlePrepareOrRefresh}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#091329] text-white text-xs font-semibold rounded-lg hover:bg-[#162850] disabled:opacity-50 shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} />
                Prepare Payroll — {selectedPeriodLabel}
              </button>
            )}
          </div>

          {activeSalariedEmployeesPreview.length > 0 ? (
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Active Configured Employees Ready for {selectedPeriodLabel}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {activeSalariedEmployeesPreview.map(([designation, emps]) => (
                  <div key={designation} className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-1.5">
                    <div className="text-xs font-bold text-[#091329] flex items-center gap-1.5">
                      <Briefcase className="h-3.5 w-3.5" />
                      {designation} ({emps.length})
                    </div>
                    <div className="divide-y divide-slate-100">
                      {emps.map((emp: any) => (
                        <div key={emp.id} className="py-1 flex items-center justify-between text-xs">
                          <span>
                            <span className="font-medium text-slate-800">{emp.name}</span>{" "}
                            <span className="font-mono text-slate-400">({emp.employeeId})</span>
                          </span>
                          <span className="font-semibold text-[#091329]">
                            {formatINR(emp.salaryStructure?.grossMonthlySalary || 0)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-center text-sm text-slate-500 py-4">
              No active employees have a salary structure configured under Salary Setup yet.
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Selected Period Summary & Workflow Buttons */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h3 className="text-lg font-bold text-[#091329]">{activePeriod.periodLabel} Payroll</h3>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold rounded-full border ${
                    getPeriodStatusBadge(activePeriod.status).className
                  }`}
                >
                  {isPeriodLocked && <Lock className="h-3 w-3" />}
                  {getPeriodStatusBadge(activePeriod.status).label}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {activePeriod.totalCalendarDays} calendar days | Employees:{" "}
                <strong>{activePeriod.entries?.length || 0}</strong> | Total Earnings:{" "}
                <strong>{formatINR(activePeriod.totalGrossPay)}</strong> | Total Deductions:{" "}
                <strong>{formatINR(activePeriod.totalDeductions)}</strong> | Net Payable:{" "}
                <strong className="text-[#091329]">{formatINR(activePeriod.totalNetPay)}</strong>
              </p>
              {isPeriodLocked && (
                <p className="text-[11px] text-teal-700 mt-1">
                  This period is locked and preserved. To make exceptional post-approval adjustments, use{" "}
                  <strong>Controlled Correction</strong> on an unpaid employee row.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isPeriodLocked && canPrepare && activePeriod.status !== "PENDING_APPROVAL" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSubmitForApproval}
                  className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#091329] text-[#091329] text-xs font-semibold rounded-lg hover:bg-slate-50"
                >
                  <Send className="h-3.5 w-3.5" /> Submit for Approval
                </button>
              )}

              {!isPeriodLocked && canApprove && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setApproveModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Lock Payroll
                </button>
              )}

              {isPeriodLocked && (
                <button
                  type="button"
                  onClick={onGoToPayslips}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#091329] text-white text-xs font-semibold rounded-lg hover:bg-[#162850]"
                >
                  Payslips, Emails &amp; Payments →
                </button>
              )}
            </div>
          </div>

          {/* Missing / Deleted / Mid-Month Joiners Panel */}
          {canPrepare && missingEmployees.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-blue-900 font-semibold text-xs sm:text-sm">
                <UserPlus className="h-4 w-4 text-blue-700" />
                Salaried Employees Not Yet Included in {activePeriod.periodLabel} ({missingEmployees.length})
              </div>
              <p className="text-xs text-blue-800">
                Generate an individual payroll entry for a newly configured, mid-month joined, or individually deleted employee without modifying anyone else&apos;s records:
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {missingEmployees.map((emp: any) => (
                  <button
                    key={emp.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handleRegenerateSingle(emp)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-blue-300 rounded-lg text-xs font-medium text-blue-900 hover:bg-blue-100"
                  >
                    <Plus className="h-3.5 w-3.5" /> Generate {emp.name} ({emp.employeeId} • {emp.designation})
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Missing Statutory Configuration Warning */}
          {statutoryWarningEntries.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs sm:text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Statutory Deduction Configuration Missing ({statutoryWarningEntries.length} employee
                {statutoryWarningEntries.length === 1 ? "" : "s"})
              </div>
              <p className="text-xs text-amber-800">
                One or more employees have PF, ESI, PT, or TDS enabled in Salary Setup with a ₹0 monthly amount. No statutory percentage rates are assumed—configure exact monthly amounts in Salary Setup if deductions should apply.
              </p>
            </div>
          )}

          {/* Attendance / Pending Leave Discrepancy Alert */}
          {discrepancyEntries.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Attendance &amp; Leave Review Needed ({discrepancyEntries.length})
              </div>
              <p className="text-xs text-amber-800">
                Pending leaves are never auto-approved, and post-tracking unapproved absences are not auto-deducted until reviewed.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {discrepancyEntries.map((entry: any) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setReviewTarget(entry)}
                    className="px-3 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-medium text-amber-900 hover:bg-amber-100"
                  >
                    {entry.employeeCode} ({entry.employeeName}) —{" "}
                    {entry.pendingLeaveDays > 0 ? `${entry.pendingLeaveDays} pending leave` : ""}{" "}
                    {entry.unapprovedAbsenceDays > 0 ? `${entry.unapprovedAbsenceDays} post-tracking absence` : ""}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Employee Table Organized by Designation with Expandable Breakdown */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
            {(activePeriod?.entries?.length || 0) > 0 && (
              <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">
                  Expand any employee row to enter <strong>Overtime, Extra Duty, Bonus, Incentive, Arrears, Reimbursement, Other Earnings</strong> &amp; deductions before approval.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const all: Record<string, boolean> = {};
                      for (const e of activePeriod.entries) all[e.id] = true;
                      setExpandedEntryIds(all);
                    }}
                    className="px-2.5 py-1 border border-slate-300 bg-white rounded text-xs font-medium text-[#091329] hover:bg-slate-100"
                  >
                    Expand All
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedEntryIds({})}
                    className="px-2.5 py-1 border border-slate-300 bg-white rounded text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Collapse All
                  </button>
                </div>
              </div>
            )}
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3 text-right">Fixed Salary</th>
                  <th className="px-4 py-3 text-right">Variable Earnings</th>
                  <th className="px-4 py-3 text-center">Attendance / Leave</th>
                  <th className="px-4 py-3 text-right">Total Earnings</th>
                  <th className="px-4 py-3 text-right">Deductions</th>
                  <th className="px-4 py-3 text-right">Net Payable</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedEntries.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500 text-sm">
                      No active employee entries in this period. Use the Generate panel above or Prepare Payroll.
                    </td>
                  </tr>
                ) : (
                  groupedEntries.map(([designation, entries]) => (
                    <React.Fragment key={designation}>
                      <tr className="bg-slate-100/80 border-y border-slate-200">
                        <td colSpan={8} className="px-4 py-2 text-xs font-bold text-[#091329]">
                          <span className="inline-flex items-center gap-1.5">
                            <Briefcase className="h-3.5 w-3.5 text-[#091329]" />
                            {designation} ({entries.length} employee{entries.length === 1 ? "" : "s"})
                          </span>
                        </td>
                      </tr>
                      {entries.map((entry: any) => {
                        const isExpanded = Boolean(expandedEntryIds[entry.id]);
                        const fixedMonthly = roundMoney(
                          entry.basicSalary +
                            entry.hra +
                            entry.conveyanceAllowance +
                            (entry.mobileAllowance || 0) +
                            (entry.raincoatAllowance || 0) +
                            entry.medicalAllowance +
                            entry.specialAllowance +
                            entry.otherAllowance
                        );
                        const variableEarnings = roundMoney(
                          entry.overtimeAmount +
                            entry.extraDutyAmount +
                            entry.bonusAmount +
                            entry.incentiveAmount +
                            entry.arrearsAmount +
                            entry.reimbursementAmount +
                            entry.otherEarningsAmount
                        );
                        const coveredPresent = entry.presentDays || 0;
                        const unpaidTotal =
                          (entry.unpaidLeaveDays || 0) + (entry.reviewedUnapprovedDeductDays || 0);
                        const earningAdjustments = (entry.adjustments || []).filter(
                          (a: any) => a.type === "EARNING"
                        );
                        const deductionAdjustments = (entry.adjustments || []).filter(
                          (a: any) => a.type === "DEDUCTION"
                        );
                        const draft = inlineDrafts[entry.id] || createEmptyDraft();
                        const unsavedAddAmount =
                          !entry.isLocked && draft.amount !== "" && Number(draft.amount) > 0
                            ? roundMoney(Number(draft.amount))
                            : 0;
                        const unsavedAddReimb =
                          !entry.isLocked && draft.category === "REIMBURSEMENT" ? unsavedAddAmount : 0;
                        const editDelta =
                          editingAdj && editingAdj.entryId === entry.id
                            ? roundMoney((Number(editingAdj.amount) || 0) - editingAdj.originalAmount)
                            : 0;
                        const editReimbDelta =
                          editingAdj && editingAdj.entryId === entry.id && editingAdj.category === "REIMBURSEMENT"
                            ? editDelta
                            : 0;
                        const liveVariableTotal = roundMoney(
                          Math.max(0, variableEarnings + unsavedAddAmount + editDelta)
                        );
                        const liveReimbTotal = roundMoney(
                          Math.max(0, (entry.reimbursementAmount || 0) + unsavedAddReimb + editReimbDelta)
                        );
                        const liveGrossEarnings = roundMoney(fixedMonthly + liveVariableTotal);
                        const liveTaxableEarnings = roundMoney(Math.max(0, liveGrossEarnings - liveReimbTotal));
                        const liveNetPayable = roundMoney(Math.max(0, liveGrossEarnings - entry.totalDeductions));
                        const hasUnsavedPreview = unsavedAddAmount > 0 || (editingAdj?.entryId === entry.id && editDelta !== 0);
                        const isRowBusy = rowSavingId === entry.id;

                        return (
                          <React.Fragment key={entry.id}>
                            <tr className={`hover:bg-slate-50 align-top ${isExpanded ? "bg-slate-50/60" : ""}`}>
                              <td className="px-4 py-3">
                                <div className="flex items-start gap-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleExpand(entry.id)}
                                    aria-label={isExpanded ? `Collapse ${entry.employeeName}` : `Expand ${entry.employeeName}`}
                                    className="mt-0.5 p-1 rounded hover:bg-slate-200/70 text-slate-600"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="h-4 w-4" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4" />
                                    )}
                                  </button>
                                  <div>
                                    <div className="flex items-center gap-1.5 font-semibold text-[#091329]">
                                      <span>{entry.employeeName}</span>
                                      {entry.isLocked && (
                                        <span title="Approved & Locked" className="text-emerald-700">
                                          <Lock className="h-3 w-3" />
                                        </span>
                                      )}
                                      {entry.missingStatutoryConfig?.length > 0 && (
                                        <span
                                          title={entry.missingStatutoryConfig.join("; ")}
                                          className="text-amber-600"
                                        >
                                          <AlertTriangle className="h-3.5 w-3.5" />
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-xs font-mono text-slate-500">
                                      {entry.employeeCode} • {entry.designation}
                                    </div>
                                    {earningAdjustments.length > 0 && (
                                      <div className="text-[11px] text-emerald-700 mt-0.5">
                                        {earningAdjustments.length} variable earning item
                                        {earningAdjustments.length === 1 ? "" : "s"}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right font-medium text-slate-800">
                                {formatINR(fixedMonthly)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className={variableEarnings > 0 ? "text-emerald-700 font-medium" : "text-slate-400"}>
                                  {variableEarnings > 0 ? `+${formatINR(variableEarnings)}` : "₹0.00"}
                                </div>
                                {(entry.reimbursementAmount || 0) > 0 && (
                                  <div className="text-[10px] text-slate-500">
                                    Incl. {formatINR(entry.reimbursementAmount)} reimb.
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-center text-xs">
                                <div className="font-semibold text-[#091329]">
                                  Paid Days: {entry.paidDays ?? entry.calendarDays}
                                  {entry.paidDaysManualOverride && (
                                    <span className="ml-1 text-[10px] font-medium text-amber-700">
                                      (Edited / {entry.calendarDays}d)
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-600">
                                  Present {coveredPresent}d • Paid Leave {entry.paidLeaveDays}d • Off {entry.weeklyOffDays}d • Hol {entry.holidayDays}d •{" "}
                                  <span className={unpaidTotal > 0 ? "text-rose-700 font-semibold" : ""}>
                                    LWP {unpaidTotal}d
                                  </span>
                                </div>
                                {entry.pendingLeaveDays > 0 && (
                                  <div className="text-[10px] text-amber-700 font-medium">
                                    +{entry.pendingLeaveDays}d pending leave
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right font-medium text-[#091329]">
                                {formatINR(entry.grossSalary)}
                              </td>
                              <td className="px-4 py-3 text-right text-rose-700">
                                {entry.totalDeductions > 0 ? `-${formatINR(entry.totalDeductions)}` : "₹0.00"}
                              </td>
                              <td className="px-4 py-3 text-right font-bold text-[#091329]">
                                {formatINR(entry.netPay)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex flex-wrap justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleExpand(entry.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-[#091329]/30 text-[#091329] rounded hover:bg-slate-100"
                                  >
                                    {isExpanded ? "Hide Breakdown" : "Breakdown & Earnings"}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setReviewTarget(entry)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-200 rounded hover:bg-slate-100"
                                  >
                                    <CalendarClock className="h-3 w-3" /> Attendance
                                  </button>

                                  {((!entry.isLocked && canPrepare) || (entry.isLocked && canApprove)) && (
                                    <button
                                      type="button"
                                      onClick={() => openPaidDaysModal(entry)}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-[#091329]/25 text-[#091329] rounded hover:bg-slate-100"
                                      title={
                                        entry.isLocked
                                          ? "Void & Regenerate with updated Paid Days (preserves audit history)"
                                          : "Edit Paid Days"
                                      }
                                    >
                                      <Edit2 className="h-3 w-3" /> Paid Days
                                    </button>
                                  )}

                                  {canApprove && entry.isLocked && entry.paidAmount === 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAdjTarget(entry);
                                        setAdjPostApproval(true);
                                        setAdjType("EARNING");
                                        setAdjCategory("POST_APPROVAL_CORRECTION");
                                        setAdjModalKey(makeClientKey());
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-amber-300 text-amber-800 bg-amber-50 rounded hover:bg-amber-100"
                                    >
                                      <Plus className="h-3 w-3" /> Controlled Correction
                                    </button>
                                  )}

                                  {!entry.isLocked && isPeriodLocked && canApprove && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleApproveSingleEntry(entry)}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-xs bg-emerald-700 text-white rounded hover:bg-emerald-800"
                                    >
                                      <CheckCircle2 className="h-3 w-3" /> Approve Entry
                                    </button>
                                  )}

                                  {((canPrepare && !entry.isLocked && !entry.payslip && entry.payments?.length === 0) ||
                                    (canApprove && (entry.isLocked || entry.payslip || entry.payments?.length > 0))) && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        setDeleteTarget(entry);
                                        setDeleteReason("");
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-rose-200 text-rose-700 rounded hover:bg-rose-50"
                                      title={entry.isLocked ? "Authorised Void / Reversal" : "Delete Payroll Entry"}
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      {entry.isLocked || entry.payslip || entry.payments?.length > 0 ? "Void" : "Delete"}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>

                            {/* Expanded Employee-Wise Payroll Breakdown */}
                            {isExpanded && (
                              <tr className="bg-slate-50/90 border-b border-slate-200">
                                <td colSpan={8} className="px-6 py-4">
                                  <div className="space-y-4">
                                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                                      {/* 1. Fixed Monthly Salary Components */}
                                      <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-2">
                                        <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                          Fixed Monthly Salary Components
                                        </div>
                                        <div className="space-y-1 text-xs">
                                          {[
                                            ["Basic Pay + DA", entry.basicSalary],
                                            ["HRA", entry.hra],
                                            ["Conveyance Allowance", entry.conveyanceAllowance],
                                            ["Medical Allowance", entry.medicalAllowance],
                                            ["Mobile Allowance", entry.mobileAllowance || 0],
                                            ["Raincoat Allowance", entry.raincoatAllowance || 0],
                                            ["Special Allowance", entry.specialAllowance],
                                            ["Other Fixed Allowance", entry.otherAllowance],
                                          ].map(([label, amt]: any) => (
                                            <div key={label} className="flex items-center justify-between py-0.5">
                                              <span className="text-slate-600">{label}</span>
                                              <span className="font-medium text-slate-900">{formatINR(amt)}</span>
                                            </div>
                                          ))}
                                          <div className="border-t border-slate-200 pt-1.5 mt-1 flex items-center justify-between font-bold text-[#091329]">
                                            <span>Fixed Earnings Total</span>
                                            <span>{formatINR(fixedMonthly)}</span>
                                          </div>
                                        </div>
                                      </div>

                                      {/* 2. Attendance, Leave & Deductions */}
                                      <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
                                        <div>
                                          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                                            Attendance &amp; Leave ({activePeriod.periodLabel})
                                          </div>
                                          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                                            <div className="text-slate-600 flex items-center gap-1.5">
                                              <span>
                                                Paid Days: <strong className="text-[#091329]">{entry.paidDays ?? entry.calendarDays}</strong>
                                              </span>
                                              {((!entry.isLocked && canPrepare) || (entry.isLocked && canApprove)) && (
                                                <button
                                                  type="button"
                                                  onClick={() => openPaidDaysModal(entry)}
                                                  className="text-[11px] font-semibold text-[#091329] underline hover:no-underline"
                                                >
                                                  {entry.isLocked ? "Void & Edit" : "Edit"}
                                                </button>
                                              )}
                                            </div>
                                            <div className="text-slate-600">Month Days: <strong>{entry.calendarDays}</strong></div>
                                            <div className="text-slate-600">Present (+Pre): <strong>{coveredPresent}</strong></div>
                                            <div className="text-slate-600">Att. Payable Days: <strong>{entry.totalPayableDays}</strong></div>
                                            <div className="text-slate-600">Weekly Off / Hol: <strong>{entry.weeklyOffDays} / {entry.holidayDays}</strong></div>
                                            <div className="text-slate-600">Paid Leave / LWP: <strong>{entry.paidLeaveDays} / {unpaidTotal}</strong></div>
                                          </div>
                                          <div className="text-[11px] text-slate-500 mt-1">
                                            Per-Day Rate: {formatINR(entry.perDayRate)}
                                          </div>
                                        </div>

                                        <div className="border-t border-slate-100 pt-2 space-y-2">
                                          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                            Statutory Deductions (Debit Side)
                                          </div>
                                          <div className="space-y-1 text-xs">
                                            <div className="flex justify-between">
                                              <span className="text-slate-600">
                                                Provident Fund (PF) {entry.statutoryConfig?.pfApplicable ? "(Applicable)" : "(Disabled)"}
                                              </span>
                                              <span className={entry.pfDeduction > 0 ? "text-rose-700 font-medium" : "text-slate-400"}>
                                                {formatINR(entry.pfDeduction)}
                                              </span>
                                            </div>
                                            <div className="flex justify-between">
                                              <span className="text-slate-600">
                                                Employee State Insurance (ESI) {entry.statutoryConfig?.esiApplicable ? "(Applicable)" : "(Disabled)"}
                                              </span>
                                              <span className={entry.esiDeduction > 0 ? "text-rose-700 font-medium" : "text-slate-400"}>
                                                {formatINR(entry.esiDeduction)}
                                              </span>
                                            </div>
                                            <div className="flex justify-between">
                                              <span className="text-slate-600">
                                                Professional Tax (PT) {entry.statutoryConfig?.ptApplicable ? "(Applicable)" : "(Disabled)"}
                                              </span>
                                              <span className={entry.ptDeduction > 0 ? "text-rose-700 font-medium" : "text-slate-400"}>
                                                {formatINR(entry.ptDeduction)}
                                              </span>
                                            </div>
                                            <div className="flex justify-between">
                                              <span className="text-slate-600">
                                                TDS {entry.statutoryConfig?.tdsApplicable ? "(Applicable)" : "(Disabled)"}
                                              </span>
                                              <span className={entry.tdsDeduction > 0 ? "text-rose-700 font-medium" : "text-slate-400"}>
                                                {formatINR(entry.tdsDeduction)}
                                              </span>
                                            </div>
                                            <div className="flex justify-between font-semibold text-rose-700 pt-0.5">
                                              <span>Total Statutory Deductions</span>
                                              <span>
                                                {formatINR(
                                                  entry.totalStatutoryDeductions ??
                                                    roundMoney(entry.pfDeduction + entry.esiDeduction + entry.ptDeduction + entry.tdsDeduction)
                                                )}
                                              </span>
                                            </div>
                                          </div>

                                          <div className="border-t border-slate-100 pt-2 space-y-1 text-xs">
                                            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                              Other Deductions
                                            </div>
                                            {entry.lwpDeduction > 0 && (
                                              <div className="flex justify-between">
                                                <span className="text-slate-600">Leave Without Pay ({unpaidTotal}d)</span>
                                                <span className="text-rose-700 font-medium">{formatINR(entry.lwpDeduction)}</span>
                                              </div>
                                            )}
                                            {deductionAdjustments.map((adj: any) => (
                                              <div key={adj.id} className="flex items-center justify-between">
                                                <span className="text-slate-600">
                                                  {CATEGORY_LABEL_MAP[adj.category] || adj.category}: {adj.title}
                                                </span>
                                                <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                                                  {formatINR(adj.amount)}
                                                  {!entry.isLocked && canPrepare && (
                                                    <button
                                                      type="button"
                                                      disabled={busy}
                                                      onClick={() => handleRemoveAdjustment(adj.id)}
                                                      className="text-slate-400 hover:text-rose-600"
                                                      title="Remove deduction"
                                                    >
                                                      <Trash2 className="h-3 w-3" />
                                                    </button>
                                                  )}
                                                </span>
                                              </div>
                                            ))}
                                            <div className="flex justify-between font-semibold text-rose-700">
                                              <span>Total Other Deductions</span>
                                              <span>
                                                {formatINR(
                                                  entry.totalOtherDeductions ??
                                                    roundMoney(
                                                      entry.lwpDeduction +
                                                        entry.advanceDeduction +
                                                        entry.loanDeduction +
                                                        entry.penaltyDeduction +
                                                        entry.otherDeduction
                                                    )
                                                )}
                                              </span>
                                            </div>
                                            <div className="border-t border-slate-200 pt-1.5 mt-1 flex justify-between font-bold text-rose-800">
                                              <span>Total Deductions</span>
                                              <span>{formatINR(entry.totalDeductions)}</span>
                                            </div>
                                          </div>
                                          {entry.missingStatutoryConfig?.length > 0 && (
                                            <div className="mt-2 p-2 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                                              {entry.missingStatutoryConfig.map((w: string, i: number) => (
                                                <div key={i}>• {w}</div>
                                              ))}
                                            </div>
                                          )}
                                          {!entry.isLocked && canPrepare && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setAdjTarget(entry);
                                                setAdjPostApproval(false);
                                                setAdjType("DEDUCTION");
                                                setAdjCategory("ADVANCE_RECOVERY");
                                                setAdjModalKey(makeClientKey());
                                              }}
                                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#091329] hover:underline"
                                            >
                                              <Plus className="h-3 w-3" /> Add Advance / Loan / Other Deduction
                                            </button>
                                          )}
                                        </div>
                                      </div>

                                      {/* 3. Variable Earnings (Pre-Approval Inline Editor) */}
                                      <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
                                        <div className="flex items-center justify-between">
                                          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                                            Variable Earnings
                                          </div>
                                          <span className="text-xs font-bold text-emerald-700">
                                            +{formatINR(variableEarnings)}
                                          </span>
                                        </div>

                                        {earningAdjustments.length === 0 ? (
                                          <p className="text-xs text-slate-400">
                                            No variable earnings added for {entry.employeeName} yet.
                                          </p>
                                        ) : (
                                          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                                            {earningAdjustments.map((adj: any) => {
                                              const isEditingThis = editingAdj?.id === adj.id;
                                              if (isEditingThis && editingAdj) {
                                                return (
                                                  <div key={adj.id} className="p-2 border border-blue-200 bg-blue-50/40 rounded-lg space-y-2 text-xs">
                                                    <div className="grid grid-cols-2 gap-1.5">
                                                      <select
                                                        value={editingAdj.category}
                                                        onChange={(e) =>
                                                          setEditingAdj({ ...editingAdj, category: e.target.value })
                                                        }
                                                        className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                                                      >
                                                        {VARIABLE_EARNING_CATEGORIES.map((c) => (
                                                          <option key={c.value} value={c.value}>
                                                            {c.label}
                                                          </option>
                                                        ))}
                                                      </select>
                                                      <input
                                                        type="number"
                                                        step="0.01"
                                                        min="0"
                                                        value={editingAdj.amount}
                                                        onChange={(e) =>
                                                          setEditingAdj({ ...editingAdj, amount: e.target.value })
                                                        }
                                                        placeholder="Amount INR"
                                                        className="border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                                                      />
                                                    </div>
                                                    <input
                                                      type="text"
                                                      value={editingAdj.title}
                                                      onChange={(e) =>
                                                        setEditingAdj({ ...editingAdj, title: e.target.value })
                                                      }
                                                      placeholder="Description / Title"
                                                      className="w-full border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                                                    />
                                                    <input
                                                      type="text"
                                                      value={editingAdj.reason}
                                                      onChange={(e) =>
                                                        setEditingAdj({ ...editingAdj, reason: e.target.value })
                                                      }
                                                      placeholder="Notes / Reason"
                                                      className="w-full border border-slate-300 rounded px-2 py-1 text-xs bg-white"
                                                    />
                                                    <div className="flex justify-end gap-1.5">
                                                      <button
                                                        type="button"
                                                        onClick={() => setEditingAdj(null)}
                                                        className="px-2 py-1 border border-slate-300 rounded text-[11px] bg-white"
                                                      >
                                                        Cancel
                                                      </button>
                                                      <button
                                                        type="button"
                                                        disabled={isRowBusy}
                                                        onClick={() => handleSaveEditedAdjustment(entry)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#091329] text-white rounded text-[11px] font-medium disabled:opacity-50"
                                                      >
                                                        <Check className="h-3 w-3" /> Save
                                                      </button>
                                                    </div>
                                                  </div>
                                                );
                                              }

                                              return (
                                                <div
                                                  key={adj.id}
                                                  className="p-2 border border-slate-200 rounded-lg flex items-start justify-between gap-2 text-xs bg-slate-50/40"
                                                >
                                                  <div>
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                      <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                                        {CATEGORY_LABEL_MAP[adj.category] || adj.category}
                                                      </span>
                                                      <span className="font-semibold text-[#091329]">{adj.title}</span>
                                                      {adj.isPostApproval && (
                                                        <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-50 text-amber-800 border border-amber-200">
                                                          Post-Approval
                                                        </span>
                                                      )}
                                                    </div>
                                                    {adj.reason && (
                                                      <div className="text-[11px] text-slate-500 mt-0.5">{adj.reason}</div>
                                                    )}
                                                  </div>
                                                  <div className="flex items-center gap-1.5 shrink-0">
                                                    <span className="font-semibold text-emerald-700">
                                                      +{formatINR(adj.amount)}
                                                    </span>
                                                    {!entry.isLocked && canPrepare && (
                                                      <>
                                                        <button
                                                          type="button"
                                                          disabled={isRowBusy || busy}
                                                          onClick={() =>
                                                            setEditingAdj({
                                                              id: adj.id,
                                                              entryId: entry.id,
                                                              originalAmount: Number(adj.amount) || 0,
                                                              category: adj.category,
                                                              title: adj.title,
                                                              amount: String(adj.amount),
                                                              reason: adj.reason || "",
                                                            })
                                                          }
                                                          className="p-1 text-slate-400 hover:text-[#091329]"
                                                          title="Edit variable earning"
                                                        >
                                                          <Edit2 className="h-3 w-3" />
                                                        </button>
                                                        <button
                                                          type="button"
                                                          disabled={isRowBusy || busy}
                                                          onClick={() => handleRemoveAdjustment(adj.id)}
                                                          className="p-1 text-slate-400 hover:text-rose-600"
                                                          title="Delete variable earning"
                                                        >
                                                          <Trash2 className="h-3 w-3" />
                                                        </button>
                                                      </>
                                                    )}
                                                  </div>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}

                                        {/* Inline Add Variable Earning Form (Before Approval) */}
                                        {!entry.isLocked && canPrepare && (
                                          <div className="pt-2 border-t border-slate-200 space-y-2">
                                            <div className="text-[11px] font-semibold text-[#091329]">
                                              + Add Variable Earning
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                              <select
                                                value={draft.category}
                                                onChange={(e) =>
                                                  updateInlineDraft(entry.id, { category: e.target.value })
                                                }
                                                className="border border-slate-300 rounded-md px-2 py-1.5 text-xs bg-white"
                                              >
                                                {VARIABLE_EARNING_CATEGORIES.map((c) => (
                                                  <option key={c.value} value={c.value}>
                                                    {c.label}
                                                  </option>
                                                ))}
                                              </select>
                                              <input
                                                type="number"
                                                step="0.01"
                                                min="0"
                                                placeholder="Amount (INR)"
                                                value={draft.amount}
                                                onChange={(e) =>
                                                  updateInlineDraft(entry.id, { amount: e.target.value })
                                                }
                                                className="border border-slate-300 rounded-md px-2 py-1.5 text-xs bg-white"
                                              />
                                            </div>
                                            <input
                                              type="text"
                                              placeholder="Description / Line-item title (e.g. Sunday Shift, Travel Reimb.)"
                                              value={draft.title}
                                              onChange={(e) =>
                                                updateInlineDraft(entry.id, { title: e.target.value })
                                              }
                                              className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-xs bg-white"
                                            />
                                            <input
                                              type="text"
                                              placeholder="Reason / Notes (optional)"
                                              value={draft.reason}
                                              onChange={(e) =>
                                                updateInlineDraft(entry.id, { reason: e.target.value })
                                              }
                                              className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-xs bg-white"
                                            />
                                            <button
                                              type="button"
                                              disabled={isRowBusy || busy}
                                              onClick={() => handleInlineAddVariableEarning(entry)}
                                              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#091329] text-white text-xs font-semibold rounded-md hover:bg-[#162850] disabled:opacity-50"
                                            >
                                              <Plus className="h-3.5 w-3.5" />
                                              {isRowBusy ? "Saving..." : "Save Variable Earning"}
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {/* Transparent Employee-Wise Calculation Summary Bar */}
                                    <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                                      <div className="flex flex-wrap items-center gap-4">
                                        <span>
                                          Fixed: <strong>{formatINR(fixedMonthly)}</strong>
                                        </span>
                                        <span>
                                          + Variable: <strong className="text-emerald-700">{formatINR(liveVariableTotal)}</strong>
                                          {liveReimbTotal > 0 && (
                                            <span className="text-slate-500 ml-1">
                                              (Taxable Gross: {formatINR(liveTaxableEarnings)} | Reimb. Non-Taxable:{" "}
                                              {formatINR(liveReimbTotal)})
                                            </span>
                                          )}
                                        </span>
                                        <span>
                                          = Total Earnings: <strong>{formatINR(liveGrossEarnings)}</strong>
                                        </span>
                                        <span>
                                          − Statutory:{" "}
                                          <strong className="text-rose-700">
                                            {formatINR(
                                              entry.totalStatutoryDeductions ??
                                                roundMoney(entry.pfDeduction + entry.esiDeduction + entry.ptDeduction + entry.tdsDeduction)
                                            )}
                                          </strong>
                                        </span>
                                        <span>
                                          − Other Deductions:{" "}
                                          <strong className="text-rose-700">
                                            {formatINR(
                                              entry.totalOtherDeductions ??
                                                roundMoney(
                                                  entry.lwpDeduction +
                                                    entry.advanceDeduction +
                                                    entry.loanDeduction +
                                                    entry.penaltyDeduction +
                                                    entry.otherDeduction
                                                )
                                            )}
                                          </strong>
                                        </span>
                                        <span>
                                          = Total Deductions: <strong className="text-rose-700">{formatINR(entry.totalDeductions)}</strong>
                                        </span>
                                      </div>
                                      <div className="text-sm font-bold text-[#091329]">
                                        Net Payable: {formatINR(liveNetPayable)}
                                        {hasUnsavedPreview && (
                                          <span className="ml-2 text-[10px] font-semibold uppercase px-1.5 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded">
                                            Live Preview
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Admin-Controlled Attendance & Leave Management Modal */}
      {reviewTarget && (
        <AttendanceReviewModal
          entry={
            activePeriod?.entries?.find(
              (e: any) =>
                e.id === reviewTarget.id || (e.employeeId === reviewTarget.employeeId && !e.isVoided)
            ) || reviewTarget
          }
          canPrepare={canPrepare}
          canApprove={canApprove}
          onClose={() => setReviewTarget(null)}
          onUpdated={() => onRefresh(activePeriod?.id)}
        />
      )}

      {/* Adjustments / Controlled Post-Approval Correction Modal */}
      {adjTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#091329]">
                  {adjPostApproval ? "Controlled Post-Approval Correction" : "Monthly Adjustments"} — {adjTarget.employeeName}
                </h3>
                <p className="text-xs text-slate-500">{adjTarget.employeeCode}</p>
              </div>
              <button type="button" onClick={() => setAdjTarget(null)} className="p-1 hover:bg-slate-100 rounded">
                <X className="h-4 w-4" />
              </button>
            </div>

            {adjTarget.adjustments?.length > 0 && (
              <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg px-3">
                {adjTarget.adjustments.map((adj: any) => (
                  <div key={adj.id} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-[#091329]">{adj.title}</span>{" "}
                      <span className={adj.type === "EARNING" ? "text-emerald-700" : "text-rose-700"}>
                        ({adj.type === "EARNING" ? "+" : "-"}
                        {formatINR(adj.amount)})
                      </span>
                      <div className="text-slate-400">{adj.reason}</div>
                    </div>
                    {!adjTarget.isLocked && (
                      <button
                        type="button"
                        onClick={() => handleRemoveAdjustment(adj.id)}
                        className="text-slate-400 hover:text-rose-600 p-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddAdjustment} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                  <select
                    value={adjType}
                    onChange={(e) => {
                      const nextType = e.target.value as "EARNING" | "DEDUCTION";
                      setAdjType(nextType);
                      setAdjCategory(nextType === "EARNING" ? "BONUS" : "ADVANCE_RECOVERY");
                    }}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
                  >
                    <option value="EARNING">Earning (+)</option>
                    <option value="DEDUCTION">Deduction (-)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={adjCategory}
                    onChange={(e) => setAdjCategory(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
                  >
                    {adjType === "EARNING" ? (
                      <>
                        <option value="OVERTIME">Overtime</option>
                        <option value="EXTRA_DUTY">Extra Duty</option>
                        <option value="BONUS">Bonus</option>
                        <option value="INCENTIVE">Incentive</option>
                        <option value="ARREARS">Arrears</option>
                        <option value="REIMBURSEMENT">Reimbursement</option>
                        <option value="POST_APPROVAL_CORRECTION">Post-Approval Correction</option>
                        <option value="OTHER_EARNING">Other Earnings</option>
                      </>
                    ) : (
                      <>
                        <option value="ADVANCE_RECOVERY">Advance Recovery</option>
                        <option value="LOAN_EMI">Loan EMI</option>
                        <option value="PENALTY">Penalty</option>
                        <option value="POST_APPROVAL_CORRECTION">Post-Approval Correction</option>
                        <option value="OTHER_DEDUCTION">Other Deduction</option>
                      </>
                    )}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Line Title *</label>
                  <input
                    type="text"
                    required
                    value={adjTitle}
                    onChange={(e) => setAdjTitle(e.target.value)}
                    placeholder="e.g. Festival Bonus"
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Amount (INR) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Audit Reason *</label>
                <input
                  type="text"
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="Reason logged in payroll audit trail..."
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAdjTarget(null)} className="px-3 py-1.5 text-xs border rounded-lg">
                  Close
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 text-xs font-semibold bg-[#091329] text-white rounded-lg"
                >
                  Apply Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Editable Paid Days Modal */}
      {paidDaysTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#091329]">
                  {paidDaysTarget.isLocked
                    ? `Edit Paid Days (Void & Regenerate) — ${paidDaysTarget.employeeName}`
                    : `Edit Paid Days — ${paidDaysTarget.employeeName}`}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {paidDaysTarget.employeeCode} • {activePeriod?.periodLabel} (Month Days:{" "}
                  {paidDaysTarget.calendarDays})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaidDaysTarget(null)}
                className="p-1 rounded hover:bg-slate-100 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {paidDaysTarget.isLocked && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  This entry (Rev {paidDaysTarget.revision || 1}) is approved &amp; locked. Saving will perform a controlled void of the locked revision (preserving all payslip &amp; payment audit history) and regenerate a new editable revision with your Paid Days so you can re-approve and generate the updated PDF payslip.
                </span>
              </div>
            )}
            <form onSubmit={(e) => handleSavePaidDaysModal(e, false)} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Paid Days (0 to {paidDaysTarget.calendarDays}) *
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  max={paidDaysTarget.calendarDays}
                  required
                  value={paidDaysModalValue}
                  onChange={(e) => setPaidDaysModalValue(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-semibold"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Defaults to the month&apos;s calendar days ({paidDaysTarget.calendarDays}). Saved per employee &amp; period and preserved across attendance recalculation.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Reason (Recorded in Audit Trail) *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={paidDaysModalReason}
                  onChange={(e) => setPaidDaysModalReason(e.target.value)}
                  placeholder="e.g. Approved 28 paid days for December 2026"
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex flex-wrap justify-between items-center gap-2 pt-1">
                {paidDaysTarget.paidDaysManualOverride ? (
                  <button
                    type="button"
                    disabled={busy || paidDaysModalReason.trim().length < 3}
                    onClick={(e) => handleSavePaidDaysModal(e as any, true)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Reset to {paidDaysTarget.calendarDays}
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPaidDaysTarget(null)}
                    className="px-3 py-2 text-xs border rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy || paidDaysModalReason.trim().length < 3}
                    className="px-4 py-2 text-xs font-semibold bg-[#091329] text-white rounded-lg hover:bg-[#162850] disabled:opacity-50"
                  >
                    {busy
                      ? "Processing..."
                      : paidDaysTarget.isLocked
                      ? "Void, Regenerate & Save Paid Days"
                      : "Save Paid Days"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete / Void Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-start gap-3">
              <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-[#091329]">
                  {deleteTarget.isLocked || deleteTarget.payslip || deleteTarget.payments?.length > 0
                    ? `Void & Reverse ${deleteTarget.employeeName}'s Payroll Entry?`
                    : `Delete ${deleteTarget.employeeName}'s Payroll Entry?`}
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  {deleteTarget.isLocked || deleteTarget.payslip || deleteTarget.payments?.length > 0
                    ? "Because this entry is approved or has payslip/payment records, it will be voided in an audited reversal (preserving financial history) so you can regenerate a corrected entry."
                    : `Only ${deleteTarget.employeeCode}'s draft payroll entry will be deleted. All other employees remain unaffected and you can regenerate this entry individually anytime.`}
                </p>
              </div>
            </div>
            <form onSubmit={handleConfirmDeleteOrVoid} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Reason (Recorded in Audit Trail) *
                </label>
                <input
                  type="text"
                  required
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="e.g. Salary updated after draft generation"
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-3 py-2 text-xs border rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !deleteReason.trim()}
                  className="px-4 py-2 text-xs font-semibold bg-rose-700 text-white rounded-lg hover:bg-rose-800 disabled:opacity-50"
                >
                  {busy
                    ? "Processing..."
                    : deleteTarget.isLocked || deleteTarget.payslip || deleteTarget.payments?.length > 0
                    ? "Confirm Void & Reverse"
                    : "Confirm Delete"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Approval Lock Modal */}
      {approveModalOpen && activePeriod && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h3 className="text-base font-bold text-[#091329]">
              Approve &amp; Lock {activePeriod.periodLabel} Payroll?
            </h3>
            <p className="text-xs text-slate-600">
              This will lock all employee calculations, freeze immutable approval snapshots, and enable
              individual PDF payslip generation. Net Total:{" "}
              <strong className="text-[#091329]">{formatINR(activePeriod.totalNetPay)}</strong>.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Approval Remarks (Optional)</label>
              <textarea
                rows={2}
                value={approvalNotes}
                onChange={(e) => setApprovalNotes(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setApproveModalOpen(false)}
                className="px-3 py-2 text-xs border rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleApprovePeriod}
                className="px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
              >
                {busy ? "Approving..." : "Confirm Approve & Lock"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
