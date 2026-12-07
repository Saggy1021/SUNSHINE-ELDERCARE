"use client";

import React, { useState } from "react";
import {
  Banknote,
  CheckCircle2,
  Download,
  Eye,
  FileCheck,
  History,
  Mail,
  RefreshCw,
  Send,
  X,
} from "lucide-react";
import {
  generatePayslipsAction,
  recordSalaryPaymentAction,
  sendMissingPayslipsForPeriodAction,
  sendPayslipEmailAction,
} from "@/app/actions/payroll";
import {
  formatINR,
  formatShortDate,
  getEmailStatusBadge,
  getPaymentBadge,
  getPeriodStatusBadge,
} from "./formatters";

interface PayslipsPaymentsTabProps {
  periods: any[];
  selectedPeriod: any | null;
  reports: any;
  canGeneratePayslip: boolean;
  canEmail: boolean;
  canRecordPayment: boolean;
  onSelectPeriod: (periodId: string) => Promise<void>;
  onRefresh: (periodId?: string) => Promise<void>;
}

export function PayslipsPaymentsTab({
  periods,
  selectedPeriod,
  reports,
  canGeneratePayslip,
  canEmail,
  canRecordPayment,
  onSelectPeriod,
  onRefresh,
}: PayslipsPaymentsTabProps) {
  const [busy, setBusy] = useState(false);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
    details?: string[];
  } | null>(null);

  // Email delivery logs modal & Payroll History modal
  const [showLogs, setShowLogs] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  // Record Manual Payment modal
  const [paymentTarget, setPaymentTarget] = useState<any | null>(null);
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMode, setPaymentMode] = useState("BANK_TRANSFER");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [chequeNumber, setChequeNumber] = useState("");
  const [remarks, setRemarks] = useState("");

  if (!selectedPeriod) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500 space-y-4">
        <p>
          Prepare and approve a monthly payroll period under <strong>Prepare &amp; Approve</strong> first
          {periods.length > 0 ? ", or select an existing payroll period below:" : "."}
        </p>
        {periods.length > 0 && (
          <div className="inline-flex items-center gap-2">
            <select
              value=""
              onChange={(e) => e.target.value && onSelectPeriod(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-[#091329]"
            >
              <option value="">-- Select Payroll Period --</option>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.periodLabel} ({getPeriodStatusBadge(p.status).label})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    );
  }

  const entries = selectedPeriod.entries || [];
  const activePayslipCount = entries.filter((e: any) => e.payslip && !e.payslip.isVoided).length;
  const approvedWithoutPayslipCount = entries.filter(
    (e: any) => e.isLocked && (!e.payslip || e.payslip.isVoided)
  ).length;
  const missingEmailCount = entries.filter(
    (e: any) =>
      e.payslip &&
      !e.payslip.isVoided &&
      e.payslip.emailStatus !== "SENT" &&
      Boolean(e.employee?.email)
  ).length;

  const isPeriodApprovedOrLater = [
    "APPROVED",
    "PAYSLIPS_GENERATED",
    "PAYMENT_PARTIALLY_COMPLETED",
    "PAYMENT_COMPLETED",
  ].includes(selectedPeriod.status);

  const handleBulkGenerateMissing = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await generatePayslipsAction(selectedPeriod.id);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        const failures = (res.items || [])
          .filter((i: any) => i.status === "FAILED")
          .map((i: any) => `${i.employeeCode}: ${i.error}`);
        setFeedback({
          type: failures.length > 0 ? "err" : "ok",
          text: `Generate Missing Payslips finished: ${res.createdCount} generated, ${res.skippedExistingCount} already existed${
            res.failedCount ? `, ${res.failedCount} could not be generated` : ""
          }.`,
          details: failures,
        });
        await onRefresh(selectedPeriod.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to generate payslips." });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSingle = async (entry: any) => {
    setRowBusyId(entry.id);
    setFeedback(null);
    try {
      const res = await generatePayslipsAction(selectedPeriod.id, [entry.employeeId]);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setFeedback({
          type: "ok",
          text: `Generated individual PDF payslip for ${entry.employeeName} (${entry.employeeCode}). Payment status remains unchanged until recorded.`,
        });
        await onRefresh(selectedPeriod.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to generate PDF payslip." });
    } finally {
      setRowBusyId(null);
    }
  };

  const handleBulkEmailMissing = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await sendMissingPayslipsForPeriodAction(selectedPeriod.id);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else if (res.total === 0) {
        setFeedback({
          type: "ok",
          text: "All generated payslips have already been emailed.",
        });
      } else {
        const failDetails = (res.results || [])
          .filter((r: any) => !r.success && r.error)
          .map((r: any) => `${r.payslipId}: ${r.error}`);
        setFeedback({
          type: res.failed > 0 ? "err" : "ok",
          text: `Email Missing Payslips completed: ${res.sent} sent, ${res.failed} failed.`,
          details: failDetails,
        });
        await onRefresh(selectedPeriod.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to send payslip emails." });
    } finally {
      setBusy(false);
    }
  };

  const handleSendSingleEmail = async (entry: any) => {
    if (!entry.payslip) return;
    setRowBusyId(entry.id);
    setFeedback(null);
    try {
      const res = await sendPayslipEmailAction(entry.payslip.id);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error || "Email delivery failed." });
      } else {
        setFeedback({
          type: "ok",
          text: `Payslip PDF emailed to ${entry.employee?.email || entry.employeeName}.`,
        });
        await onRefresh(selectedPeriod.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to email payslip." });
    } finally {
      setRowBusyId(null);
    }
  };

  const openPaymentModal = (entry: any) => {
    setPaymentTarget(entry);
    setAmount(String(entry.balanceAmount));
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setPaymentMode(entry.paymentPreference || "BANK_TRANSFER");
    setReferenceNumber("");
    setChequeNumber("");
    setRemarks("");
    setFeedback(null);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await recordSalaryPaymentAction({
        payrollEntryId: paymentTarget.id,
        amount: Number(amount) || 0,
        paymentDate,
        paymentMode,
        referenceNumber,
        chequeNumber,
        remarks,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setPaymentTarget(null);
        setFeedback({ type: "ok", text: "Salary payment recorded and balance updated." });
        await onRefresh(selectedPeriod.id);
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to record salary payment." });
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const header = [
      "Period",
      "Employee ID",
      "Employee Name",
      "Designation",
      "Net Payable",
      "Paid",
      "Balance",
      "Payment Status",
      "Payslip Ref",
      "Email Status",
    ];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = entries.map((e: any) =>
      [
        selectedPeriod.periodLabel,
        e.employeeCode,
        e.employeeName,
        e.designation,
        Number(e.netPay).toFixed(2),
        Number(e.paidAmount).toFixed(2),
        Number(e.balanceAmount).toFixed(2),
        e.paymentStatus,
        e.payslip?.referenceNumber || "Not Generated",
        e.payslip?.emailStatus || "NOT_GENERATED",
      ]
        .map(esc)
        .join(",")
    );
    const csv = [header.map(esc).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sunshine-payroll-${selectedPeriod.monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const periodPendingBalance = Math.max(
    0,
    Number(selectedPeriod.totalNetPay || 0) - Number(selectedPeriod.totalPaidAmount || 0)
  );

  return (
    <div className="space-y-5">
      {/* Top Toolbar with Period Switcher + Prominent Bulk Buttons */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-base sm:text-lg font-bold text-[#091329]">
                Payslips, Emails &amp; Salary Payments — {selectedPeriod.periodLabel}
              </h2>
              <span
                className={`inline-flex px-2.5 py-0.5 text-xs font-semibold rounded-full border ${
                  getPeriodStatusBadge(selectedPeriod.status).className
                }`}
              >
                {getPeriodStatusBadge(selectedPeriod.status).label}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Payslip generation &amp; email delivery are strictly independent from manual salary payment status.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {periods.length > 0 && (
              <select
                value={selectedPeriod.id}
                onChange={(e) => e.target.value && onSelectPeriod(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium"
              >
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.periodLabel}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1 px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => setShowHistory(true)}
              className="inline-flex items-center gap-1 px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50"
            >
              <History className="h-3.5 w-3.5" /> Payroll History
            </button>
            <button
              type="button"
              onClick={() => setShowLogs(true)}
              className="inline-flex items-center gap-1 px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50"
            >
              <Mail className="h-3.5 w-3.5" /> Email Logs
            </button>
          </div>
        </div>

        {/* Prominent Bulk Actions + Financial Summary */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {canGeneratePayslip && (
              <button
                type="button"
                disabled={busy}
                onClick={handleBulkGenerateMissing}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#091329] text-white text-xs font-semibold rounded-lg hover:bg-[#162850] disabled:opacity-50 shadow-sm"
              >
                <FileCheck className="h-4 w-4" />
                Generate Missing Payslips ({approvedWithoutPayslipCount})
              </button>
            )}

            {canEmail && (
              <button
                type="button"
                disabled={busy}
                onClick={handleBulkEmailMissing}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B08A4A] text-white text-xs font-semibold rounded-lg hover:bg-[#9c783d] disabled:opacity-50 shadow-sm"
              >
                <Send className="h-4 w-4" />
                Email Missing Payslips ({missingEmailCount})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span>
              Payslips: <strong>{activePayslipCount}/{entries.length}</strong>
            </span>
            <span>
              Net Payable: <strong className="text-[#091329]">{formatINR(selectedPeriod.totalNetPay)}</strong>
            </span>
            <span>
              Paid: <strong className="text-emerald-700">{formatINR(selectedPeriod.totalPaidAmount)}</strong>
            </span>
            <span>
              Balance: <strong className="text-rose-700">{formatINR(periodPendingBalance)}</strong>
            </span>
          </div>
        </div>
      </div>

      {!isPeriodApprovedOrLater && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-800">
          This payroll cycle is currently <strong>{selectedPeriod.status}</strong>. Approve &amp; lock employee entries under{" "}
          <strong>Prepare &amp; Approve</strong> to enable payslip generation and salary payment recording.
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <div className="font-medium">{feedback.text}</div>
          {feedback.details && feedback.details.length > 0 && (
            <ul className="mt-1 list-disc list-inside space-y-0.5">
              {feedback.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Combined Individual Employee Table (Section 7C) */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3 text-right">Net Payable</th>
              <th className="px-4 py-3 text-right">Paid</th>
              <th className="px-4 py-3 text-right">Balance</th>
              <th className="px-4 py-3">Payment Status</th>
              <th className="px-4 py-3">Disbursement History</th>
              <th className="px-4 py-3">Payslip Status</th>
              <th className="px-4 py-3">Email Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-slate-500 text-sm">
                  No active payroll entries found for this period.
                </td>
              </tr>
            ) : (
              entries.map((entry: any) => {
                const payslip = entry.payslip && !entry.payslip.isVoided ? entry.payslip : null;
                const payBadge = getPaymentBadge(entry.paymentStatus);
                const emailBadge = getEmailStatusBadge(payslip?.emailStatus || "NOT_GENERATED");
                const isRowBusy = rowBusyId === entry.id;

                return (
                  <tr key={entry.id} className="hover:bg-slate-50 align-top">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#091329]">{entry.employeeName}</div>
                      <div className="text-xs text-slate-500">
                        {entry.employeeCode} • {entry.designation}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {entry.employee?.email || "No email on record"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-[#091329]">
                      {formatINR(entry.netPay)}
                    </td>
                    <td className="px-4 py-3 text-right text-emerald-700 font-medium">
                      {formatINR(entry.paidAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-rose-700">
                      {formatINR(entry.balanceAmount)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${payBadge.className}`}
                      >
                        {payBadge.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {entry.payments?.length > 0 ? (
                        <div className="space-y-1">
                          {entry.payments.map((pay: any) => (
                            <div key={pay.id} className="text-[11px] leading-snug">
                              <strong>{formatINR(pay.amount)}</strong> • {pay.paymentMode} on{" "}
                              {formatShortDate(pay.paymentDate)}
                              {pay.referenceNumber ? ` • UTR/Ref: ${pay.referenceNumber}` : ""}
                              {pay.chequeNumber ? ` • Chq: ${pay.chequeNumber}` : ""}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">No disbursements</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {payslip ? (
                        <div>
                          <span className="inline-flex px-2 py-0.5 text-xs font-medium rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                            Generated
                          </span>
                          <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                            {payslip.referenceNumber}
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 text-xs font-medium rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                          Not Generated
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${emailBadge.className}`}
                      >
                        {emailBadge.label}
                      </span>
                      {payslip?.lastEmailSentAt && (
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {formatShortDate(payslip.lastEmailSentAt)} ({payslip.emailSentCount}x)
                        </div>
                      )}
                      {payslip?.lastEmailError && (
                        <div className="text-[10px] text-rose-600 mt-0.5">{payslip.lastEmailError}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-col items-end gap-1.5">
                        {/* Individual Payslip Generation & PDF */}
                        {!payslip ? (
                          canGeneratePayslip && entry.isLocked ? (
                            <button
                              type="button"
                              disabled={isRowBusy || busy}
                              onClick={() => handleGenerateSingle(entry)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#091329] text-white rounded hover:bg-[#162850] disabled:opacity-50"
                            >
                              {isRowBusy ? (
                                <RefreshCw className="h-3 w-3 animate-spin" />
                              ) : (
                                <FileCheck className="h-3 w-3" />
                              )}
                              Generate Payslip
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Needs entry approval</span>
                          )
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <a
                              href={`/api/admin/payroll/payslips/${payslip.id}/pdf?inline=1`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-300 rounded hover:bg-slate-100"
                            >
                              <Eye className="h-3 w-3" /> View
                            </a>
                            <a
                              href={`/api/admin/payroll/payslips/${payslip.id}/pdf`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-300 rounded hover:bg-slate-100"
                            >
                              <Download className="h-3 w-3" /> PDF
                            </a>
                            {canEmail && (
                              <button
                                type="button"
                                disabled={isRowBusy || busy}
                                onClick={() => handleSendSingleEmail(entry)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#B08A4A] text-white rounded hover:bg-[#9c783d] disabled:opacity-50"
                              >
                                {isRowBusy ? (
                                  <RefreshCw className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Mail className="h-3 w-3" />
                                )}
                                {payslip.emailStatus === "SENT" ? "Resend" : "Send Email"}
                              </button>
                            )}
                          </div>
                        )}

                        {/* Individual Manual Payment Recording */}
                        {canRecordPayment && entry.isLocked && entry.balanceAmount > 0 ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openPaymentModal(entry)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-[#091329] text-[#091329] rounded hover:bg-slate-50"
                          >
                            <Banknote className="h-3 w-3" /> Record Payment
                          </button>
                        ) : entry.paymentStatus === "PAID" ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                            <CheckCircle2 className="h-3 w-3" /> Settled
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Record Payment Modal (with UTR & Cheque Number) */}
      {paymentTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#091329]">Record Manual Salary Payment</h3>
                <p className="text-xs text-slate-500">
                  {paymentTarget.employeeName} ({paymentTarget.employeeCode}) — Remaining Balance:{" "}
                  <strong>{formatINR(paymentTarget.balanceAmount)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                className="p-1 hover:bg-slate-100 rounded"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleRecordPayment} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Amount Paid (INR) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={paymentTarget.balanceAmount}
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method *</label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                >
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="NEFT">NEFT</option>
                  <option value="IMPS">IMPS</option>
                  <option value="RTGS">RTGS</option>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    UTR / Transaction Ref
                  </label>
                  <input
                    type="text"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                    placeholder="Optional UTR / Txn ID"
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cheque Number
                  </label>
                  <input
                    type="text"
                    value={chequeNumber}
                    onChange={(e) => setChequeNumber(e.target.value)}
                    placeholder="If Cheque"
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Remarks</label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaymentTarget(null)}
                  className="px-3 py-2 text-xs border rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold bg-[#091329] text-white rounded-lg hover:bg-[#162850]"
                >
                  {busy ? "Recording..." : "Save Payment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payroll History Modal */}
      {showHistory && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-3xl w-full p-6 space-y-4 shadow-xl border border-slate-200 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#091329]">Payroll History Across Periods</h3>
                <p className="text-xs text-slate-500">
                  Each period retains its own payroll calculations, approved snapshots, and payment records.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="p-1 hover:bg-slate-100 rounded"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-2">Payroll Period</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Employees</th>
                    <th className="px-3 py-2 text-right">Total Earnings</th>
                    <th className="px-3 py-2 text-right">Deductions</th>
                    <th className="px-3 py-2 text-right">Net Payable</th>
                    <th className="px-3 py-2 text-right">Paid</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {periods.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-3 py-6 text-center text-slate-400">
                        No payroll periods created yet.
                      </td>
                    </tr>
                  ) : (
                    periods.map((p: any) => {
                      const badge = getPeriodStatusBadge(p.status);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-semibold text-[#091329]">{p.periodLabel}</td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex px-2 py-0.5 rounded-full border ${badge.className}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right">{p._count?.entries ?? p.totalEmployees ?? 0}</td>
                          <td className="px-3 py-2 text-right">{formatINR(p.totalGrossPay)}</td>
                          <td className="px-3 py-2 text-right text-rose-700">{formatINR(p.totalDeductions)}</td>
                          <td className="px-3 py-2 text-right font-semibold text-[#091329]">{formatINR(p.totalNetPay)}</td>
                          <td className="px-3 py-2 text-right text-emerald-700">{formatINR(p.totalPaidAmount)}</td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setShowHistory(false);
                                void onSelectPeriod(p.id);
                              }}
                              className="px-2 py-1 border border-slate-300 rounded hover:bg-slate-100 font-medium"
                            >
                              Open
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Email Logs Drawer / Modal */}
      {showLogs && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-xl border border-slate-200 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#091329]">Payslip Email Delivery Logs</h3>
                <p className="text-xs text-slate-500">
                  Tracks delivery status cleanly without logging sensitive salary numbers.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLogs(false)}
                className="p-1 hover:bg-slate-100 rounded"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Payslip Ref</th>
                    <th className="px-3 py-2">Recipient</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(reports?.recentEmailLogs || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                        No payslip emails sent yet.
                      </td>
                    </tr>
                  ) : (
                    reports.recentEmailLogs.map((log: any) => (
                      <tr key={log.id}>
                        <td className="px-3 py-2">{formatShortDate(log.createdAt)}</td>
                        <td className="px-3 py-2 font-mono">{log.payslip?.referenceNumber || "-"}</td>
                        <td className="px-3 py-2">{log.recipientEmail}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full border ${
                              getEmailStatusBadge(log.status).className
                            }`}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-500">{log.errorMessage || log.subject}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
