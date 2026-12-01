"use client";

import React, { useState } from "react";
import { Calendar, CheckCircle2, Plus, Settings, Trash2, Users, Wallet, AlertCircle } from "lucide-react";
import {
  deletePayrollHolidayAction,
  updatePayrollPolicyAction,
  upsertPayrollHolidayAction,
} from "@/app/actions/payroll";
import { formatINR, formatShortDate, getPeriodStatusBadge } from "./formatters";

interface PayrollOverviewTabProps {
  policy: any;
  holidays: any[];
  employees: any[];
  periods: any[];
  canConfigureSalary: boolean;
  onRefresh: () => Promise<void>;
  onSelectPeriod: (periodId: string) => void;
  onGoToTab: (tab: "overview" | "salaries" | "prepare" | "payslips" | "payments" | "reports") => void;
}

const WEEKDAYS = [
  { value: 0, label: "Sun" },
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
];

export function PayrollOverviewTab({
  policy,
  holidays,
  employees,
  periods,
  canConfigureSalary,
  onRefresh,
  onSelectPeriod,
  onGoToTab,
}: PayrollOverviewTabProps) {
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyFeedback, setPolicyFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [lwpBasis, setLwpBasis] = useState<"CALENDAR_DAYS" | "FIXED_30" | "WORKING_DAYS">(
    policy?.lwpDeductionBasis || "CALENDAR_DAYS"
  );
  const [weeklyOffs, setWeeklyOffs] = useState<number[]>(
    Array.isArray(policy?.weeklyOffDays) ? policy.weeklyOffDays : [0]
  );
  const [companyLegalName, setCompanyLegalName] = useState(policy?.companyLegalName || "Sunshine Eldercare Private Limited");
  const [companyAddress, setCompanyAddress] = useState(policy?.companyAddress || "");
  const [contactEmail, setContactEmail] = useState(policy?.contactEmail || "info.sunshineeldercare@gmail.com");

  const [holidayDate, setHolidayDate] = useState("");
  const [holidayName, setHolidayName] = useState("");
  const [savingHoliday, setSavingHoliday] = useState(false);

  const activeEmployees = employees.filter((e) => e.status === "ACTIVE");
  const configuredCount = activeEmployees.filter((e) => e.salaryStructure?.isActive).length;
  const unconfiguredCount = activeEmployees.length - configuredCount;
  const latestPeriod = periods[0] || null;
  const totalMonthlyFixed = activeEmployees.reduce(
    (sum, e) => sum + (e.salaryStructure?.isActive ? Number(e.salaryStructure.grossMonthlySalary || 0) : 0),
    0
  );

  const toggleWeekday = (day: number) => {
    setWeeklyOffs((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day].sort()
    );
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    setPolicyFeedback(null);
    const res = await updatePayrollPolicyAction({
      companyLegalName,
      companyAddress,
      contactEmail,
      lwpDeductionBasis: lwpBasis,
      weeklyOffDays: weeklyOffs,
    });
    setSavingPolicy(false);
    if (!res.success) {
      setPolicyFeedback({ type: "err", text: res.error });
    } else {
      setPolicyFeedback({ type: "ok", text: "Payroll policy settings saved." });
      await onRefresh();
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holidayDate || !holidayName.trim()) return;
    setSavingHoliday(true);
    const res = await upsertPayrollHolidayAction({
      dateKey: holidayDate,
      name: holidayName.trim(),
      isPaid: true,
    });
    setSavingHoliday(false);
    if (res.success) {
      setHolidayDate("");
      setHolidayName("");
      await onRefresh();
    } else {
      setPolicyFeedback({ type: "err", text: res.error });
    }
  };

  const handleDeleteHoliday = async (id: string) => {
    const res = await deletePayrollHolidayAction(id);
    if (res.success) await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium uppercase tracking-wider">
            <span>Salary Structures</span>
            <Users className="h-4 w-4 text-[#091329]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#091329]">
            {configuredCount} / {activeEmployees.length}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {unconfiguredCount > 0 ? (
              <button
                type="button"
                onClick={() => onGoToTab("salaries")}
                className="text-amber-700 hover:underline font-medium"
              >
                {unconfiguredCount} active employee(s) need salary setup →
              </button>
            ) : (
              "All active employees configured"
            )}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium uppercase tracking-wider">
            <span>Monthly Fixed Base</span>
            <Wallet className="h-4 w-4 text-[#B08A4A]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#091329]">{formatINR(totalMonthlyFixed)}</div>
          <p className="text-xs text-slate-500 mt-1">Monthly fixed payroll commitment</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium uppercase tracking-wider">
            <span>Latest Payroll Run</span>
            <Calendar className="h-4 w-4 text-blue-700" />
          </div>
          <div className="mt-2 text-xl font-bold text-[#091329]">
            {latestPeriod ? latestPeriod.periodLabel : "Not Prepared Yet"}
          </div>
          <div className="mt-1">
            {latestPeriod ? (
              <span
                className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full border ${
                  getPeriodStatusBadge(latestPeriod.status).className
                }`}
              >
                {getPeriodStatusBadge(latestPeriod.status).label}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onGoToTab("prepare")}
                className="text-xs text-[#091329] hover:underline font-medium"
              >
                Prepare this month&apos;s payroll →
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium uppercase tracking-wider">
            <span>Latest Net / Paid</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#091329]">
            {latestPeriod ? formatINR(latestPeriod.totalNetPay) : "₹0.00"}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Paid: {latestPeriod ? formatINR(latestPeriod.totalPaidAmount) : "₹0.00"}
          </p>
        </div>
      </div>

      {/* Policy Notice Banner */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-3">
        <AlertCircle className="h-5 w-5 text-[#091329] shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-slate-700 space-y-1">
          <p className="font-semibold text-[#091329]">Sunshine Eldercare Monthly Payroll Policy</p>
          <p>
            Employees receive fixed monthly salaries (28/29/30/31-day parity with paid weekly offs,
            paid public holidays, and approved paid leave). Pending leave requests are never auto-approved,
            unapproved absences require review before LWP deduction, and salary payments are manually recorded separately from payslip generation/emailing.
          </p>
        </div>
      </div>

      {/* Period History + Policy Config Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Payroll History */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#091329]">Monthly Payroll History</h2>
              <p className="text-xs text-slate-500">Click any period to prepare, review, approve, or manage payslips & payments.</p>
            </div>
            <button
              type="button"
              onClick={() => onGoToTab("prepare")}
              className="px-3 py-1.5 bg-[#091329] text-white text-xs font-medium rounded-lg hover:bg-[#162850]"
            >
              + Run Monthly Payroll
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Employees</th>
                  <th className="px-4 py-3 text-right">Net Payable</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {periods.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500 text-sm">
                      No monthly payroll periods have been created yet.
                    </td>
                  </tr>
                ) : (
                  periods.map((p) => {
                    const badge = getPeriodStatusBadge(p.status);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-[#091329]">
                          {p.periodLabel}
                          <div className="text-xs text-slate-400">{p.totalCalendarDays} calendar days</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${badge.className}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">{p.totalEmployees}</td>
                        <td className="px-4 py-3 text-right font-semibold text-[#091329]">
                          {formatINR(p.totalNetPay)}
                        </td>
                        <td className="px-4 py-3 text-right text-emerald-700">
                          {formatINR(p.totalPaidAmount)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectPeriod(p.id)}
                            className="text-xs font-medium text-[#091329] hover:underline"
                          >
                            Open →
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

        {/* Policy & Public Holidays */}
        <div className="space-y-6">
          <form onSubmit={handleSavePolicy} className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-[#091329]" />
              <h2 className="text-base font-semibold text-[#091329]">Company Payroll Policy</h2>
            </div>

            {policyFeedback && (
              <div
                className={`text-xs p-2.5 rounded-lg border ${
                  policyFeedback.type === "ok"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                {policyFeedback.text}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                LWP / Unpaid Absence Divisor Basis
              </label>
              <select
                value={lwpBasis}
                onChange={(e) => setLwpBasis(e.target.value as any)}
                disabled={!canConfigureSalary}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="CALENDAR_DAYS">Actual Calendar Days (28 / 29 / 30 / 31)</option>
                <option value="FIXED_30">Fixed 30-Day Standard Divisor</option>
                <option value="WORKING_DAYS">Scheduled Working Days Only</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Paid Weekly Off Day(s)</label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((wd) => {
                  const active = weeklyOffs.includes(wd.value);
                  return (
                    <button
                      key={wd.value}
                      type="button"
                      disabled={!canConfigureSalary}
                      onClick={() => toggleWeekday(wd.value)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                        active
                          ? "bg-[#091329] text-white border-[#091329]"
                          : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      {wd.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Legal Company Name (Payslip)</label>
              <input
                type="text"
                value={companyLegalName}
                onChange={(e) => setCompanyLegalName(e.target.value)}
                disabled={!canConfigureSalary}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Official Address (Payslip)</label>
              <input
                type="text"
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                disabled={!canConfigureSalary}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payroll Reply-To Email</label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                disabled={!canConfigureSalary}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            {canConfigureSalary && (
              <button
                type="submit"
                disabled={savingPolicy}
                className="w-full py-2 bg-[#091329] text-white text-xs font-medium rounded-lg hover:bg-[#162850] disabled:opacity-50"
              >
                {savingPolicy ? "Saving..." : "Save Policy Settings"}
              </button>
            )}
          </form>

          {/* Public Holidays */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3">
            <h2 className="text-base font-semibold text-[#091329]">Paid Public Holidays</h2>
            {canConfigureSalary && (
              <form onSubmit={handleAddHoliday} className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={holidayDate}
                    onChange={(e) => setHolidayDate(e.target.value)}
                    required
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Holiday name"
                    value={holidayName}
                    onChange={(e) => setHolidayName(e.target.value)}
                    required
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingHoliday}
                  className="w-full inline-flex items-center justify-center gap-1 py-1.5 border border-[#091329] text-[#091329] text-xs font-medium rounded-lg hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Paid Holiday
                </button>
              </form>
            )}
            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
              {holidays.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">No holidays configured yet.</p>
              ) : (
                holidays.map((h) => (
                  <div key={h.id} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-medium text-[#091329]">{h.name}</span>
                      <div className="text-slate-400">{formatShortDate(h.dateKey)}</div>
                    </div>
                    {canConfigureSalary && (
                      <button
                        type="button"
                        onClick={() => handleDeleteHoliday(h.id)}
                        className="text-slate-400 hover:text-rose-600 p-1"
                        title="Remove holiday"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
