"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Lock,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  addPayrollAdjustmentAction,
  approvePayrollPeriodAction,
  prepareOrRefreshPayrollPeriodAction,
  removePayrollAdjustmentAction,
  reviewEntryAttendanceAction,
  submitPayrollForApprovalAction,
} from "@/app/actions/payroll";
import { formatINR, getPeriodStatusBadge } from "./formatters";

interface PayrollPrepareTabProps {
  periods: any[];
  selectedPeriod: any | null;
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

  // Adjustment modal
  const [adjTarget, setAdjTarget] = useState<any | null>(null);
  const [adjType, setAdjType] = useState<"EARNING" | "DEDUCTION">("EARNING");
  const [adjCategory, setAdjCategory] = useState("BONUS");
  const [adjTitle, setAdjTitle] = useState("");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [adjPostApproval, setAdjPostApproval] = useState(false);

  // Approval confirmation modal
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [approvalNotes, setApprovalNotes] = useState("");

  const isPeriodLocked =
    selectedPeriod &&
    ["APPROVED", "PAYSLIPS_GENERATED", "PAYMENT_PARTIALLY_COMPLETED", "PAYMENT_COMPLETED"].includes(
      selectedPeriod.status
    );

  const handlePrepareOrRefresh = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await prepareOrRefreshPayrollPeriodAction(year, month);
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error });
    } else {
      setFeedback({ type: "ok", text: `${res.period.periodLabel} payroll calculated successfully.` });
      await onRefresh(res.period.id);
    }
  };

  const handleSaveAttendanceReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setBusy(true);
    setFeedback(null);
    const res = await reviewEntryAttendanceAction({
      payrollEntryId: reviewTarget.id,
      reviewedUnapprovedDeductDays: Number(deductDaysInput) || 0,
      attendanceReviewNotes: reviewNotes,
    });
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error });
    } else {
      setReviewTarget(null);
      await onRefresh(selectedPeriod?.id);
    }
  };

  const handleAddAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjTarget) return;
    setBusy(true);
    setFeedback(null);
    const res = await addPayrollAdjustmentAction({
      payrollEntryId: adjTarget.id,
      type: adjType,
      category: adjCategory,
      title: adjTitle,
      amount: Number(adjAmount) || 0,
      reason: adjReason,
      allowPostApproval: adjPostApproval,
    });
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error });
    } else {
      setAdjTitle("");
      setAdjAmount("");
      setAdjReason("");
      setAdjTarget(null);
      await onRefresh(selectedPeriod?.id);
    }
  };

  const handleRemoveAdjustment = async (adjustmentId: string) => {
    setBusy(true);
    const res = await removePayrollAdjustmentAction(adjustmentId);
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error });
    } else {
      await onRefresh(selectedPeriod?.id);
    }
  };

  const handleSubmitForApproval = async () => {
    if (!selectedPeriod) return;
    setBusy(true);
    setFeedback(null);
    const res = await submitPayrollForApprovalAction(selectedPeriod.id);
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error });
    } else {
      setFeedback({ type: "ok", text: "Payroll submitted for final approval." });
      await onRefresh(selectedPeriod.id);
    }
  };

  const handleApprovePeriod = async () => {
    if (!selectedPeriod) return;
    setBusy(true);
    setFeedback(null);
    const res = await approvePayrollPeriodAction(selectedPeriod.id, approvalNotes);
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error });
    } else {
      setApproveModalOpen(false);
      setApprovalNotes("");
      setFeedback({
        type: "ok",
        text: "Payroll approved and locked. You can now generate individual PDF payslips.",
      });
      await onRefresh(selectedPeriod.id);
    }
  };

  const discrepancyEntries = (selectedPeriod?.entries || []).filter(
    (e: any) => e.pendingLeaveDays > 0 || (e.unapprovedAbsenceDays > 0 && !e.attendanceReviewed)
  );

  return (
    <div className="space-y-6">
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
            <span className="text-xs text-slate-500">Load Existing:</span>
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

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm ${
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
          Select a month & year above and click <strong>Prepare / Recalculate Month</strong> to start a payroll run.
        </div>
      ) : (
        <>
          {/* Selected Period Banner & Workflow Buttons */}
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
                <strong>{formatINR(selectedPeriod.totalDeductions)}</strong> | Net Pay:{" "}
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
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Lock Payroll
                </button>
              )}

              {isPeriodLocked && (
                <button
                  type="button"
                  onClick={onGoToPayslips}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#091329] text-white text-xs font-semibold rounded-lg hover:bg-[#162850]"
                >
                  Go to Payslips & Emails →
                </button>
              )}
            </div>
          </div>

          {/* Attendance / Pending Leave Discrepancy Alert */}
          {discrepancyEntries.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Attendance & Leave Review Needed Before Approval ({discrepancyEntries.length})
              </div>
              <p className="text-xs text-amber-800">
                Pending leave requests cannot be auto-approved, and unapproved absences are not auto-deducted until reviewed.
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
                    {entry.unapprovedAbsenceDays > 0 ? `${entry.unapprovedAbsenceDays} unapproved absence` : ""}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Payroll Table */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3 text-center">Payable / Cal Days</th>
                  <th className="px-4 py-3 text-right">Fixed Salary</th>
                  <th className="px-4 py-3 text-right">Adjustments (+)</th>
                  <th className="px-4 py-3 text-right">Deductions (-)</th>
                  <th className="px-4 py-3 text-right">Net Pay</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedPeriod.entries.map((entry: any) => {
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

                  return (
                    <tr key={entry.id} className="hover:bg-slate-50 align-top">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#091329]">{entry.employeeName}</div>
                        <div className="text-xs text-slate-500">
                          {entry.employeeCode} • {entry.designation}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Present: {entry.presentDays}d | Offs: {entry.weeklyOffDays}d | Holidays: {entry.holidayDays}d | Paid Leave: {entry.paidLeaveDays}d
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="font-medium text-[#091329]">
                          {entry.totalPayableDays} / {entry.calendarDays}
                        </span>
                        {(entry.unpaidLeaveDays > 0 || entry.reviewedUnapprovedDeductDays > 0) && (
                          <div className="text-[11px] text-rose-600">
                            LWP: {entry.unpaidLeaveDays + entry.reviewedUnapprovedDeductDays}d
                          </div>
                        )}
                        {entry.pendingLeaveDays > 0 && (
                          <div className="text-[11px] text-amber-700">Pending leave: {entry.pendingLeaveDays}d</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">{formatINR(fixedMonthly)}</td>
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
                        <div className="inline-flex flex-col items-end gap-1.5">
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
                              <CalendarClock className="h-3.5 w-3.5" /> Attendance
                            </button>
                          )}
                          {(canPrepare && !entry.isLocked) || (canApprove && entry.isLocked && entry.paidAmount === 0) ? (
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
                              <Plus className="h-3.5 w-3.5" />
                              {entry.isLocked ? "Controlled Correction" : "Adjustments"}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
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
                Attendance & Leave Review — {reviewTarget.employeeName}
              </h3>
              <button type="button" onClick={() => setReviewTarget(null)} className="p-1 hover:bg-slate-100 rounded">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>Present: <strong>{reviewTarget.presentDays}d</strong></div>
              <div>Weekly Offs: <strong>{reviewTarget.weeklyOffDays}d</strong></div>
              <div>Holidays: <strong>{reviewTarget.holidayDays}d</strong></div>
              <div>Paid Leave: <strong>{reviewTarget.paidLeaveDays}d</strong></div>
              <div>Approved LWP: <strong>{reviewTarget.unpaidLeaveDays}d</strong></div>
              <div>Pending Leave: <strong className="text-amber-700">{reviewTarget.pendingLeaveDays}d</strong></div>
              <div className="col-span-3">
                Unmarked / Unapproved Absences: <strong className="text-rose-700">{reviewTarget.unapprovedAbsenceDays} day(s)</strong>
              </div>
            </div>
            <form onSubmit={handleSaveAttendanceReview} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm Unapproved Absence Days to Deduct as LWP (0 to {reviewTarget.unapprovedAbsenceDays})
                </label>
                <input
                  type="number"
                  min={0}
                  max={reviewTarget.unapprovedAbsenceDays}
                  value={deductDaysInput}
                  onChange={(e) => setDeductDaysInput(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Enter 0 if duty logs were missed or approved informally. Pending leaves must be approved/rejected in Attendance first.
                </p>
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

      {/* Adjustments Modal */}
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

      {/* Approval Lock Modal */}
      {approveModalOpen && selectedPeriod && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <h3 className="text-base font-bold text-[#091329]">
              Approve & Lock {selectedPeriod.periodLabel} Payroll?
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
