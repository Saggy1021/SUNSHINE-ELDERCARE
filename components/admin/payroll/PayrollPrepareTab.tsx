"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  CalendarClock,
  CheckCircle2,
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
  reviewEntryAttendanceAction,
  submitPayrollForApprovalAction,
} from "@/app/actions/payroll";
import { formatINR, formatShortDate, getPeriodStatusBadge } from "./formatters";

interface PayrollPrepareTabProps {
  periods: any[];
  selectedPeriod: any | null;
  policy: any;
  canPrepare: boolean;
  canApprove: boolean;
  onSelectPeriod: (periodId: string) => Promise<void>;
  onRefresh: (periodId?: string) => Promise<void>;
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

export function PayrollPrepareTab({
  periods,
  selectedPeriod,
  policy,
  canPrepare,
  canApprove,
  onSelectPeriod,
  onRefresh,
  onGoToPayslips,
}: PayrollPrepareTabProps) {
  const now = new Date();
  const [year, setYear] = useState(selectedPeriod?.year || now.getFullYear());
  const [month, setMonth] = useState(selectedPeriod?.month || now.getMonth() + 1);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Attendance review modal
  const [reviewTarget, setReviewTarget] = useState<any | null>(null);
  const [deductDaysInput, setDeductDaysInput] = useState("0");
  const [reviewNotes, setReviewNotes] = useState("");

  // Adjustment / Controlled correction modal
  const [adjTarget, setAdjTarget] = useState<any | null>(null);
  const [adjType, setAdjType] = useState<"EARNING" | "DEDUCTION">("EARNING");
  const [adjCategory, setAdjCategory] = useState("BONUS");
  const [adjTitle, setAdjTitle] = useState("");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [adjPostApproval, setAdjPostApproval] = useState(false);

  // Delete / Void confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleteReason, setDeleteReason] = useState("");

  // Approval confirmation modal
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [approvalNotes, setApprovalNotes] = useState("");

  const isPeriodLocked =
    selectedPeriod &&
    ["APPROVED", "PAYSLIPS_GENERATED", "PAYMENT_PARTIALLY_COMPLETED", "PAYMENT_COMPLETED"].includes(
      selectedPeriod.status
    );

  // Group active employees by Designation
  const groupedEntries = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const entry of selectedPeriod?.entries || []) {
      const key = entry.designation || "Other";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(entry);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [selectedPeriod]);

  const handlePrepareOrRefresh = async () => {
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
      setBusy(false);
    }
  };

  const handleRegenerateSingle = async (emp: any) => {
    if (!selectedPeriod) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await regenerateSingleEmployeeEntryAction({
        periodId: selectedPeriod.id,
        employeeId: emp.id,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setFeedback({
          type: "ok",
          text: `Generated payroll entry for ${emp.name} (${emp.employeeId}). Review and approve when ready.`,
        });
        await onRefresh(selectedPeriod.id);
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
        await onRefresh(selectedPeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to approve payroll entry." });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAttendanceReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await reviewEntryAttendanceAction({
        payrollEntryId: reviewTarget.id,
        reviewedUnapprovedDeductDays: Number(deductDaysInput) || 0,
        attendanceReviewNotes: reviewNotes,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setReviewTarget(null);
        await onRefresh(selectedPeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to save attendance review." });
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
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setAdjTitle("");
        setAdjAmount("");
        setAdjReason("");
        setAdjTarget(null);
        await onRefresh(selectedPeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to add payroll adjustment." });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveAdjustment = async (adjustmentId: string) => {
    setBusy(true);
    try {
      const res = await removePayrollAdjustmentAction(adjustmentId);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        await onRefresh(selectedPeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to remove payroll adjustment." });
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
        await onRefresh(selectedPeriod?.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to delete or void payroll entry." });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitForApproval = async () => {
    if (!selectedPeriod) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await submitPayrollForApprovalAction(selectedPeriod.id);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setFeedback({ type: "ok", text: "Payroll submitted for final approval." });
        await onRefresh(selectedPeriod.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to submit payroll for approval." });
    } finally {
      setBusy(false);
    }
  };

  const handleApprovePeriod = async () => {
    if (!selectedPeriod) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await approvePayrollPeriodAction(selectedPeriod.id, approvalNotes);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setApproveModalOpen(false);
        setApprovalNotes("");
        setFeedback({
          type: "ok",
          text: "Payroll approved and locked. Proceed to Payslips, Emails & Salary Payments.",
        });
        await onRefresh(selectedPeriod.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to approve payroll period." });
    } finally {
      setBusy(false);
    }
  };

  const discrepancyEntries = (selectedPeriod?.entries || []).filter(
    (e: any) => e.pendingLeaveDays > 0 || (e.unapprovedAbsenceDays > 0 && !e.attendanceReviewed)
  );
  const missingEmployees = selectedPeriod?.missingEmployees || [];

  return (
    <div className="space-y-5">
      {/* Period Selector & Actions Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] uppercase font-semibold text-slate-500 mb-1">Month</label>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              {MONTHS.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] uppercase font-semibold text-slate-500 mb-1">Year</label>
            <input
              type="number"
              min={2024}
              max={2040}
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-24"
            />
          </div>
          {canPrepare && (
            <div className="pt-5">
              <button
                type="button"
                disabled={busy}
                onClick={handlePrepareOrRefresh}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#091329] text-white text-sm font-medium rounded-lg hover:bg-[#162850] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
                Prepare / Recalculate Month
              </button>
            </div>
          )}
        </div>

        {periods.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Existing Period:</span>
            <select
              value={selectedPeriod?.id || ""}
              onChange={(e) => e.target.value && onSelectPeriod(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.periodLabel} ({getPeriodStatusBadge(p.status).label})
                </option>
              ))}
            </select>
          </div>
        )}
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
          className={`p-3.5 rounded-xl border text-xs sm:text-sm ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!selectedPeriod ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500">
          Select a month &amp; year above and click <strong>Prepare / Recalculate Month</strong> to prepare monthly payroll.
        </div>
      ) : (
        <>
          {/* Selected Period Summary & Workflow Buttons */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-bold text-[#091329]">{selectedPeriod.periodLabel} Payroll</h2>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold rounded-full border ${
                    getPeriodStatusBadge(selectedPeriod.status).className
                  }`}
                >
                  {isPeriodLocked && <Lock className="h-3 w-3" />}
                  {getPeriodStatusBadge(selectedPeriod.status).label}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {selectedPeriod.totalCalendarDays} calendar days | Gross:{" "}
                <strong>{formatINR(selectedPeriod.totalGrossPay)}</strong> | Deductions:{" "}
                <strong>{formatINR(selectedPeriod.totalDeductions)}</strong> | Net Payable:{" "}
                <strong className="text-[#091329]">{formatINR(selectedPeriod.totalNetPay)}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isPeriodLocked && canPrepare && selectedPeriod.status !== "PENDING_APPROVAL" && (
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
                Salaried Employees Not Yet Included in {selectedPeriod.periodLabel} ({missingEmployees.length})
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
                    onClick={() => {
                      setReviewTarget(entry);
                      setDeductDaysInput(String(entry.reviewedUnapprovedDeductDays || 0));
                      setReviewNotes(entry.attendanceReviewNotes || "");
                    }}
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

          {/* Employee Table Organized by Designation */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Employee Name</th>
                  <th className="px-4 py-3">Employee ID</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3 text-right">Monthly Fixed</th>
                  <th className="px-4 py-3 text-center">Present Days</th>
                  <th className="px-4 py-3 text-center">Paid Leave</th>
                  <th className="px-4 py-3 text-center">Unpaid Leave</th>
                  <th className="px-4 py-3 text-right">Incentives / Adj</th>
                  <th className="px-4 py-3 text-right">Deductions</th>
                  <th className="px-4 py-3 text-right">Net Payable</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedEntries.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-slate-500 text-sm">
                      No active employee entries in this period. Use the Generate panel above or Prepare Month.
                    </td>
                  </tr>
                ) : (
                  groupedEntries.map(([designation, entries]) => (
                    <React.Fragment key={designation}>
                      <tr className="bg-slate-100/80 border-y border-slate-200">
                        <td colSpan={11} className="px-4 py-2 text-xs font-bold text-[#091329]">
                          <span className="inline-flex items-center gap-1.5">
                            <Briefcase className="h-3.5 w-3.5 text-[#091329]" />
                            {designation} ({entries.length} employee{entries.length === 1 ? "" : "s"})
                          </span>
                        </td>
                      </tr>
                      {entries.map((entry: any) => {
                        const fixedMonthly =
                          entry.basicSalary +
                          entry.hra +
                          entry.conveyanceAllowance +
                          entry.medicalAllowance +
                          entry.specialAllowance +
                          entry.otherAllowance;
                        const variableEarnings =
                          entry.overtimeAmount +
                          entry.extraDutyAmount +
                          entry.bonusAmount +
                          entry.incentiveAmount +
                          entry.arrearsAmount +
                          entry.reimbursementAmount +
                          entry.otherEarningsAmount;
                        const coveredPresent =
                          (entry.presentDays || 0) + (entry.preTrackingDays || 0);
                        const unpaidTotal =
                          (entry.unpaidLeaveDays || 0) + (entry.reviewedUnapprovedDeductDays || 0);

                        return (
                          <tr key={entry.id} className="hover:bg-slate-50 align-top">
                            <td className="px-4 py-3 font-semibold text-[#091329]">
                              <div className="flex items-center gap-1.5">
                                <span>{entry.employeeName}</span>
                                {entry.isLocked && (
                                  <span title="Approved & Locked" className="text-emerald-700">
                                    <Lock className="h-3 w-3" />
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-700">
                              {entry.employeeCode}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">{entry.designation}</td>
                            <td className="px-4 py-3 text-right">{formatINR(fixedMonthly)}</td>
                            <td className="px-4 py-3 text-center text-xs">
                              <span className="font-medium text-[#091329]">{coveredPresent}d</span>
                              <div className="text-[10px] text-slate-400">
                                Off {entry.weeklyOffDays}d • Hol {entry.holidayDays}d
                              </div>
                              {(entry.preTrackingDays || 0) > 0 && (
                                <div className="text-[10px] text-slate-400">
                                  ({entry.preTrackingDays}d pre-tracking)
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center text-xs text-emerald-700">
                              {entry.paidLeaveDays}d
                              {entry.pendingLeaveDays > 0 && (
                                <div className="text-[10px] text-amber-700">+{entry.pendingLeaveDays}d pending</div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-center text-xs text-rose-700">
                              {unpaidTotal}d
                            </td>
                            <td className="px-4 py-3 text-right text-emerald-700">
                              {variableEarnings > 0 ? `+${formatINR(variableEarnings)}` : "₹0.00"}
                            </td>
                            <td className="px-4 py-3 text-right text-rose-700">
                              {entry.totalDeductions > 0 ? `-${formatINR(entry.totalDeductions)}` : "₹0.00"}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-[#091329]">
                              {formatINR(entry.netPay)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex flex-wrap justify-end gap-1.5">
                                {!entry.isLocked && canPrepare && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewTarget(entry);
                                      setDeductDaysInput(String(entry.reviewedUnapprovedDeductDays || 0));
                                      setReviewNotes(entry.attendanceReviewNotes || "");
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-200 rounded hover:bg-slate-100"
                                  >
                                    <CalendarClock className="h-3 w-3" /> Attendance
                                  </button>
                                )}
                                {(canPrepare && !entry.isLocked) ||
                                (canApprove && entry.isLocked && entry.paidAmount === 0) ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAdjTarget(entry);
                                      setAdjPostApproval(Boolean(entry.isLocked));
                                      setAdjType("EARNING");
                                      setAdjCategory(entry.isLocked ? "POST_APPROVAL_CORRECTION" : "BONUS");
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-[#091329]/30 text-[#091329] rounded hover:bg-slate-50"
                                  >
                                    <Plus className="h-3 w-3" />
                                    {entry.isLocked ? "Controlled Correction" : "Adjust"}
                                  </button>
                                ) : null}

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

                                {(canPrepare && !entry.isLocked && !entry.payslip && entry.payments?.length === 0) ||
                                (canApprove && (entry.isLocked || entry.payslip || entry.payments?.length > 0)) ? (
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
                                    {entry.isLocked || entry.payslip || entry.payments?.length > 0
                                      ? "Void"
                                      : "Delete"}
                                  </button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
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

      {/* Attendance Review Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#091329]">
                Attendance &amp; Leave Review — {reviewTarget.employeeName}
              </h3>
              <button type="button" onClick={() => setReviewTarget(null)} className="p-1 hover:bg-slate-100 rounded">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>Present: <strong>{reviewTarget.presentDays}d</strong></div>
              <div>Pre-Tracking: <strong>{reviewTarget.preTrackingDays || 0}d</strong></div>
              <div>Weekly Offs: <strong>{reviewTarget.weeklyOffDays}d</strong></div>
              <div>Holidays: <strong>{reviewTarget.holidayDays}d</strong></div>
              <div>Paid Leave: <strong>{reviewTarget.paidLeaveDays}d</strong></div>
              <div>Approved LWP: <strong>{reviewTarget.unpaidLeaveDays}d</strong></div>
              <div className="col-span-3">
                Pending Leave: <strong className="text-amber-700">{reviewTarget.pendingLeaveDays}d</strong> •
                Post-Tracking Unmarked Absences: <strong className="text-rose-700">{reviewTarget.unapprovedAbsenceDays}d</strong>
              </div>
            </div>
            <form onSubmit={handleSaveAttendanceReview} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm Post-Tracking Unapproved Absence Days to Deduct as LWP (0 to {reviewTarget.unapprovedAbsenceDays})
                </label>
                <input
                  type="number"
                  min={0}
                  max={reviewTarget.unapprovedAbsenceDays}
                  value={deductDaysInput}
                  onChange={(e) => setDeductDaysInput(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Review Notes</label>
                <textarea
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  placeholder="Optional explanation for audit log..."
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReviewTarget(null)} className="px-3 py-1.5 text-xs border rounded-lg">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-1.5 text-xs font-semibold bg-[#091329] text-white rounded-lg"
                >
                  Save Review
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Adjustments / Controlled Correction Modal */}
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
                        <option value="OTHER_EARNING">Other Earning</option>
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
      {approveModalOpen && selectedPeriod && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h3 className="text-base font-bold text-[#091329]">
              Approve &amp; Lock {selectedPeriod.periodLabel} Payroll?
            </h3>
            <p className="text-xs text-slate-600">
              This will lock all employee calculations, freeze immutable approval snapshots, and enable
              individual PDF payslip generation. Net Total:{" "}
              <strong className="text-[#091329]">{formatINR(selectedPeriod.totalNetPay)}</strong>.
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
