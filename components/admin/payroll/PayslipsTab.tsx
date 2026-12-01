"use client";

import React, { useState } from "react";
import { Download, Eye, FileCheck, Mail, RefreshCw, Send } from "lucide-react";
import {
  generatePayslipsAction,
  sendBatchPayslipEmailsAction,
  sendPayslipEmailAction,
} from "@/app/actions/payroll";
import { formatINR, formatShortDate, getEmailStatusBadge, getPaymentBadge } from "./formatters";

interface PayslipsTabProps {
  selectedPeriod: any | null;
  canGeneratePayslip: boolean;
  canEmail: boolean;
  onRefresh: (periodId?: string) => Promise<void>;
}

export function PayslipsTab({
  selectedPeriod,
  canGeneratePayslip,
  canEmail,
  onRefresh,
}: PayslipsTabProps) {
  const [busy, setBusy] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  if (!selectedPeriod) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500">
        Select or prepare a payroll period first.
      </div>
    );
  }

  const isApproved = [
    "APPROVED",
    "PAYSLIPS_GENERATED",
    "PAYMENT_PARTIALLY_COMPLETED",
    "PAYMENT_COMPLETED",
  ].includes(selectedPeriod.status);

  const entries = selectedPeriod.entries || [];
  const generatedPayslips = entries.map((e: any) => e.payslip).filter(Boolean);
  const missingCount = entries.length - generatedPayslips.length;
  const pendingEmailIds = generatedPayslips
    .filter((p: any) => p.emailStatus === "NOT_SENT" || p.emailStatus === "FAILED")
    .map((p: any) => p.id);

  const handleGenerateAll = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await generatePayslipsAction(selectedPeriod.id);
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error });
    } else {
      setFeedback({
        type: "ok",
        text: `Generated ${res.createdCount} payslip(s) (${res.skippedExistingCount} already existed). Payment status remains separate.`,
      });
      await onRefresh(selectedPeriod.id);
    }
  };

  const handleSendOne = async (payslipId: string) => {
    setSendingId(payslipId);
    setFeedback(null);
    const res = await sendPayslipEmailAction(payslipId);
    setSendingId(null);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error || "Email delivery failed." });
    } else {
      setFeedback({ type: "ok", text: "Payslip PDF emailed successfully." });
    }
    await onRefresh(selectedPeriod.id);
  };

  const handleSendAll = async () => {
    if (pendingEmailIds.length === 0) return;
    setBusy(true);
    setFeedback(null);
    const res = await sendBatchPayslipEmailsAction(pendingEmailIds);
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error });
    } else {
      setFeedback({
        type: res.failed > 0 ? "err" : "ok",
        text: `Batch email complete: ${res.sent} sent, ${res.failed} failed.`,
      });
    }
    await onRefresh(selectedPeriod.id);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#091329]">
            Individual Payslips & Email Delivery — {selectedPeriod.periodLabel}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Each employee receives an individual PDF payslip. Email delivery status is tracked separately from salary payment status.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canGeneratePayslip && isApproved && missingCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateAll}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#091329] text-white text-xs font-semibold rounded-lg hover:bg-[#162850]"
            >
              <FileCheck className="h-4 w-4" />
              Generate Missing Payslips ({missingCount})
            </button>
          )}
          {canEmail && isApproved && pendingEmailIds.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleSendAll}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B08A4A] text-white text-xs font-semibold rounded-lg hover:bg-[#9c783d]"
            >
              <Send className="h-4 w-4" />
              Email All Pending ({pendingEmailIds.length})
            </button>
          )}
        </div>
      </div>

      {!isApproved && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-800">
          This payroll period is currently <strong>{selectedPeriod.status}</strong>. Approve & lock the payroll in{" "}
          <strong>Prepare & Review</strong> before generating official payslips.
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Payslip Ref</th>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3 text-right">Net Pay</th>
              <th className="px-4 py-3">Salary Payment</th>
              <th className="px-4 py-3">Email Delivery Status</th>
              <th className="px-4 py-3 text-right">PDF & Email</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((entry: any) => {
              const payslip = entry.payslip;
              const payBadge = getPaymentBadge(entry.paymentStatus);
              const emailBadge = getEmailStatusBadge(payslip?.emailStatus || "NOT_GENERATED");

              return (
                <tr key={entry.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-[#091329]">
                    {payslip ? payslip.referenceNumber : <span className="text-slate-400">Not Generated</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#091329]">{entry.employeeName}</div>
                    <div className="text-xs text-slate-500">
                      {entry.employeeCode} • {entry.employee?.email || "No email on record"}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-[#091329]">
                    {formatINR(entry.netPay)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${payBadge.className}`}>
                      {payBadge.label}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${emailBadge.className}`}>
                      {emailBadge.label}
                    </span>
                    {payslip?.lastEmailSentAt && (
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Sent {formatShortDate(payslip.lastEmailSentAt)} ({payslip.emailSentCount}x)
                      </div>
                    )}
                    {payslip?.lastEmailError && (
                      <div className="text-[11px] text-rose-600 mt-0.5">{payslip.lastEmailError}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {payslip ? (
                      <div className="inline-flex items-center gap-1.5">
                        <a
                          href={`/api/admin/payroll/payslips/${payslip.id}/pdf?inline=1`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-300 rounded hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" /> View
                        </a>
                        <a
                          href={`/api/admin/payroll/payslips/${payslip.id}/pdf`}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-300 rounded hover:bg-slate-100"
                        >
                          <Download className="h-3.5 w-3.5" /> PDF
                        </a>
                        {canEmail && (
                          <button
                            type="button"
                            disabled={sendingId === payslip.id || busy}
                            onClick={() => handleSendOne(payslip.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#091329] text-white rounded hover:bg-[#162850] disabled:opacity-50"
                          >
                            {sendingId === payslip.id ? (
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Mail className="h-3.5 w-3.5" />
                            )}
                            {payslip.emailStatus === "SENT" ? "Resend" : "Send Email"}
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Waiting generation</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
