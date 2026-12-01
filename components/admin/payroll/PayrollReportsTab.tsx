"use client";

import React, { useState } from "react";
import { Download } from "lucide-react";
import { formatINR, formatShortDate, getEmailStatusBadge, getPaymentBadge, getPeriodStatusBadge } from "./formatters";

interface PayrollReportsTabProps {
  reports: {
    monthlySummaries: any[];
    employeeHistoryRows: any[];
    recentEmailLogs: any[];
  };
  employees: any[];
}

export function PayrollReportsTab({ reports, employees }: PayrollReportsTabProps) {
  const [selectedEmpId, setSelectedEmpId] = useState<string>("ALL");

  const filteredHistory = (reports?.employeeHistoryRows || []).filter((r) =>
    selectedEmpId === "ALL" ? true : r.employeeId === selectedEmpId
  );

  const exportCsv = () => {
    const header = [
      "Period",
      "Status",
      "Employee Code",
      "Employee Name",
      "Designation",
      "Gross Salary",
      "Deductions",
      "Net Pay",
      "Paid Amount",
      "Balance",
      "Payment Status",
      "Bonus/Incentive",
      "Overtime/Extra Duty",
      "Payslip Ref",
      "Email Status",
    ];
    const escapeCell = (val: unknown) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const rows = filteredHistory.map((r) =>
      [
        r.periodLabel,
        r.periodStatus,
        r.employeeCode,
        r.employeeName,
        r.designation,
        r.grossSalary.toFixed(2),
        r.totalDeductions.toFixed(2),
        r.netPay.toFixed(2),
        r.paidAmount.toFixed(2),
        r.balanceAmount.toFixed(2),
        r.paymentStatus,
        r.bonusIncentive.toFixed(2),
        r.overtimeExtra.toFixed(2),
        r.payslipRef || "-",
        r.emailStatus,
      ]
        .map(escapeCell)
        .join(",")
    );
    const csvContent = [header.map(escapeCell).join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sunshine-payroll-register-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Month-wise Register */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#091329]">Month-wise Payroll Summary</h2>
            <p className="text-xs text-slate-500">Gross pay, deductions, bonus/overtime, net payable, and payment reconciliation.</p>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 text-xs font-medium rounded-lg hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Export Register CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Gross</th>
                <th className="px-4 py-3 text-right">Bonus/Inc</th>
                <th className="px-4 py-3 text-right">OT/Extra</th>
                <th className="px-4 py-3 text-right">Deductions</th>
                <th className="px-4 py-3 text-right">Net Pay</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(reports?.monthlySummaries || []).length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500 text-sm">
                    No monthly payroll data available yet.
                  </td>
                </tr>
              ) : (
                reports.monthlySummaries.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-[#091329]">{m.periodLabel}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${
                          getPeriodStatusBadge(m.status).className
                        }`}
                      >
                        {getPeriodStatusBadge(m.status).label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">{formatINR(m.totalGrossPay)}</td>
                    <td className="px-4 py-3 text-right">{formatINR(m.incentivesBonus)}</td>
                    <td className="px-4 py-3 text-right">{formatINR(m.overtimeExtra)}</td>
                    <td className="px-4 py-3 text-right text-rose-700">{formatINR(m.totalDeductions)}</td>
                    <td className="px-4 py-3 text-right font-bold text-[#091329]">{formatINR(m.totalNetPay)}</td>
                    <td className="px-4 py-3 text-right text-emerald-700">{formatINR(m.totalPaidAmount)}</td>
                    <td className="px-4 py-3 text-right text-amber-700">{formatINR(m.pendingBalance)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee-wise History */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#091329]">Employee-wise Salary & Payment Register</h2>
            <p className="text-xs text-slate-500">Filter salary history across months per employee.</p>
          </div>
          <select
            value={selectedEmpId}
            onChange={(e) => setSelectedEmpId(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Employees</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.employeeId} — {e.name}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
              <tr>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3 text-right">Gross</th>
                <th className="px-4 py-3 text-right">Deductions</th>
                <th className="px-4 py-3 text-right">Net Pay</th>
                <th className="px-4 py-3">Payment Status</th>
                <th className="px-4 py-3">Payslip Email</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 text-sm">
                    No salary records found for the selected filter.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((row, idx) => (
                  <tr key={`${row.monthKey}-${row.employeeId}-${idx}`} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-[#091329]">{row.periodLabel}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#091329]">{row.employeeName}</div>
                      <div className="text-xs text-slate-400">{row.employeeCode}</div>
                    </td>
                    <td className="px-4 py-3 text-right">{formatINR(row.grossSalary)}</td>
                    <td className="px-4 py-3 text-right text-rose-700">{formatINR(row.totalDeductions)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-[#091329]">{formatINR(row.netPay)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${
                          getPaymentBadge(row.paymentStatus).className
                        }`}
                      >
                        {getPaymentBadge(row.paymentStatus).label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${
                          getEmailStatusBadge(row.emailStatus).className
                        }`}
                      >
                        {getEmailStatusBadge(row.emailStatus).label}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Email Delivery Audit Log */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-[#091329]">Payslip Email Delivery Logs</h2>
          <p className="text-xs text-slate-500">Tracks email delivery attempts without exposing sensitive salary figures.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Payslip Ref</th>
                <th className="px-4 py-2.5">Recipient</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(reports?.recentEmailLogs || []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                    No payslip emails sent yet.
                  </td>
                </tr>
              ) : (
                reports.recentEmailLogs.map((log: any) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5">{formatShortDate(log.createdAt)}</td>
                    <td className="px-4 py-2.5 font-mono">{log.payslip?.referenceNumber || "-"}</td>
                    <td className="px-4 py-2.5">{log.recipientEmail}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full border ${
                          getEmailStatusBadge(log.status).className
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">{log.errorMessage || log.subject}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
