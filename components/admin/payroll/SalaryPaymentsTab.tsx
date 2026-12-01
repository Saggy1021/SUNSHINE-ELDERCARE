"use client";

import React, { useState } from "react";
import { Banknote, CheckCircle2, X } from "lucide-react";
import { recordSalaryPaymentAction } from "@/app/actions/payroll";
import { formatINR, formatShortDate, getPaymentBadge } from "./formatters";

interface SalaryPaymentsTabProps {
  selectedPeriod: any | null;
  canRecordPayment: boolean;
  onRefresh: (periodId?: string) => Promise<void>;
}

export function SalaryPaymentsTab({
  selectedPeriod,
  canRecordPayment,
  onRefresh,
}: SalaryPaymentsTabProps) {
  const [targetEntry, setTargetEntry] = useState<any | null>(null);
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMode, setPaymentMode] = useState("BANK_TRANSFER");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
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

  const handleOpenModal = (entry: any) => {
    setTargetEntry(entry);
    setAmount(String(entry.balanceAmount));
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setPaymentMode(entry.paymentPreference || "BANK_TRANSFER");
    setReferenceNumber("");
    setRemarks("");
    setFeedback(null);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetEntry) return;
    setBusy(true);
    setFeedback(null);
    const res = await recordSalaryPaymentAction({
      payrollEntryId: targetEntry.id,
      amount: Number(amount) || 0,
      paymentDate,
      paymentMode,
      referenceNumber,
      remarks,
    });
    setBusy(false);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error });
    } else {
      setTargetEntry(null);
      setFeedback({ type: "ok", text: "Salary payment recorded successfully." });
      await onRefresh(selectedPeriod.id);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#091329]">
            Manual Salary Payment Tracking — {selectedPeriod.periodLabel}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            No automatic bank transfers are initiated. Record partial or full salary disbursements here after paying manually.
          </p>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-500">Total Paid / Net Payable</div>
          <div className="text-base font-bold text-[#091329]">
            {formatINR(selectedPeriod.totalPaidAmount)} / {formatINR(selectedPeriod.totalNetPay)}
          </div>
        </div>
      </div>

      {!isApproved && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-800">
          Payments can only be recorded after <strong>{selectedPeriod.periodLabel}</strong> payroll is approved and locked.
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
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3 text-right">Net Payable</th>
              <th className="px-4 py-3 text-right">Paid Amount</th>
              <th className="px-4 py-3 text-right">Balance</th>
              <th className="px-4 py-3">Payment Status</th>
              <th className="px-4 py-3">Disbursement History</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(selectedPeriod.entries || []).map((entry: any) => {
              const badge = getPaymentBadge(entry.paymentStatus);
              return (
                <tr key={entry.id} className="hover:bg-slate-50 align-top">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#091329]">{entry.employeeName}</div>
                    <div className="text-xs text-slate-500">
                      {entry.employeeCode} • {entry.maskedAccountNumber || entry.paymentPreference}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">{formatINR(entry.netPay)}</td>
                  <td className="px-4 py-3 text-right text-emerald-700 font-medium">
                    {formatINR(entry.paidAmount)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-rose-700">
                    {formatINR(entry.balanceAmount)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${badge.className}`}>
                      {badge.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {entry.payments?.length > 0 ? (
                      <div className="space-y-1">
                        {entry.payments.map((pay: any) => (
                          <div key={pay.id} className="text-[11px]">
                            <strong>{formatINR(pay.amount)}</strong> via {pay.paymentMode} on{" "}
                            {formatShortDate(pay.paymentDate)}
                            {pay.referenceNumber ? ` (Ref: ${pay.referenceNumber})` : ""}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-slate-400">No payments recorded</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {canRecordPayment && isApproved && entry.balanceAmount > 0 ? (
                      <button
                        type="button"
                        onClick={() => handleOpenModal(entry)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#091329] text-white text-xs font-medium rounded-lg hover:bg-[#162850]"
                      >
                        <Banknote className="h-3.5 w-3.5" /> Record Payment
                      </button>
                    ) : entry.paymentStatus === "PAID" ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Settled
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Record Payment Modal */}
      {targetEntry && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#091329]">Record Manual Salary Payment</h3>
                <p className="text-xs text-slate-500">
                  {targetEntry.employeeName} ({targetEntry.employeeCode}) — Remaining Balance:{" "}
                  <strong>{formatINR(targetEntry.balanceAmount)}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setTargetEntry(null)} className="p-1 hover:bg-slate-100 rounded">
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
                    max={targetEntry.balanceAmount}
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment Mode *</label>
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
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    UTR / Ref / Cheque No
                  </label>
                  <input
                    type="text"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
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
                  onClick={() => setTargetEntry(null)}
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
    </div>
  );
}
