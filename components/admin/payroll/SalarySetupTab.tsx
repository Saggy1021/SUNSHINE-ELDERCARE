"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calendar,
  Edit2,
  ExternalLink,
  History,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  deletePayrollHolidayAction,
  saveEmployeeSalaryStructureAction,
  updateEmployeeJoiningDateFromPayrollAction,
  updatePayrollPolicyAction,
  upsertPayrollHolidayAction,
} from "@/app/actions/payroll";
import { formatINR, formatShortDate } from "./formatters";
import { parseCalendarDateToUTC } from "@/lib/utils/calendar-date";

interface SalarySetupTabProps {
  employees: any[];
  designationSalaries: any[];
  policy: any;
  holidays: any[];
  canConfigureSalary: boolean;
  canEditEmployee: boolean;
  onRefresh: () => Promise<void>;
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

export function SalarySetupTab({
  employees,
  designationSalaries,
  policy,
  holidays,
  canConfigureSalary,
  canEditEmployee,
  onRefresh,
}: SalarySetupTabProps) {
  const [search, setSearch] = useState("");
  const [editingEmployee, setEditingEmployee] = useState<any | null>(null);
  const [historyEmployee, setHistoryEmployee] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [joiningSaving, setJoiningSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tableFeedback, setTableFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Joining date quick correction on original Employee record (when missing)
  const [fixingJoiningDate, setFixingJoiningDate] = useState(false);
  const [joiningDateFixValue, setJoiningDateFixValue] = useState("");
  const [joiningDateFixMsg, setJoiningDateFixMsg] = useState<string | null>(null);

  // Company Policy & Attendance Tracking Start Date modal
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [lwpBasis, setLwpBasis] = useState<"CALENDAR_DAYS" | "FIXED_30" | "WORKING_DAYS">(
    policy?.lwpDeductionBasis || "CALENDAR_DAYS"
  );
  const [trackingStartKey, setTrackingStartKey] = useState(
    policy?.attendanceTrackingStartDateKey || "2026-11-23"
  );
  const [attendanceTrackingEnabled, setAttendanceTrackingEnabled] = useState(
    Boolean(policy?.attendanceTrackingEnabled)
  );
  const [leaveTrackingEnabled, setLeaveTrackingEnabled] = useState(
    Boolean(policy?.leaveTrackingEnabled)
  );
  const [defaultSlPerYear, setDefaultSlPerYear] = useState(String(policy?.defaultSlPerYear ?? 0));
  const [defaultElPerYear, setDefaultElPerYear] = useState(String(policy?.defaultElPerYear ?? 0));
  const [defaultClPerYear, setDefaultClPerYear] = useState(String(policy?.defaultClPerYear ?? 0));
  const [weeklyOffs, setWeeklyOffs] = useState<number[]>(
    Array.isArray(policy?.weeklyOffDays) ? policy.weeklyOffDays : [0]
  );
  const [companyLegalName, setCompanyLegalName] = useState(
    policy?.companyLegalName || "Sunshine Eldercare Private Limited"
  );
  const [companyAddress, setCompanyAddress] = useState(policy?.companyAddress || "");
  const [contactEmail, setContactEmail] = useState(
    policy?.contactEmail || "info.sunshineeldercare@gmail.com"
  );
  const [holidayDate, setHolidayDate] = useState("");
  const [holidayName, setHolidayName] = useState("");
  const [policyFeedback, setPolicyFeedback] = useState<string | null>(null);

  // Salary form states
  const [department, setDepartment] = useState("");
  const [paymentPreference, setPaymentPreference] = useState("BANK_TRANSFER");
  const [bankName, setBankName] = useState("");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [upiId, setUpiId] = useState("");
  const [panNumber, setPanNumber] = useState("");
  const [uanNumber, setUanNumber] = useState("");
  const [aadhaarNumber, setAadhaarNumber] = useState("");
  const [epfNumber, setEpfNumber] = useState("");
  const [esicNumber, setEsicNumber] = useState("");

  const [basicSalary, setBasicSalary] = useState("0");
  const [hra, setHra] = useState("0");
  const [conveyanceAllowance, setConveyanceAllowance] = useState("0");
  const [mobileAllowance, setMobileAllowance] = useState("0");
  const [raincoatAllowance, setRaincoatAllowance] = useState("0");
  const [medicalAllowance, setMedicalAllowance] = useState("0");
  const [specialAllowance, setSpecialAllowance] = useState("0");
  const [otherAllowance, setOtherAllowance] = useState("0");

  const [pfApplicable, setPfApplicable] = useState(false);
  const [pfEmployeeAmount, setPfEmployeeAmount] = useState("0");
  const [pfEmployerAmount, setPfEmployerAmount] = useState("0");
  const [esiApplicable, setEsiApplicable] = useState(false);
  const [esiEmployeeAmount, setEsiEmployeeAmount] = useState("0");
  const [esiEmployerAmount, setEsiEmployerAmount] = useState("0");
  const [ptApplicable, setPtApplicable] = useState(false);
  const [ptAmount, setPtAmount] = useState("0");
  const [tdsApplicable, setTdsApplicable] = useState(false);
  const [tdsAmount, setTdsAmount] = useState("0");

  const [paidLeaveQuotaAnnual, setPaidLeaveQuotaAnnual] = useState("0");
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [revisionReason, setRevisionReason] = useState("");

  const designationConfigByKey = new Map<string, any>();
  for (const d of designationSalaries) {
    if (d.config) designationConfigByKey.set(d.designation, d.config);
  }

  const openEditor = (emp: any) => {
    const s = emp.salaryStructure;
    setEditingEmployee(emp);
    setSaving(false);
    setJoiningSaving(false);
    setErrorMsg(null);
    setFixingJoiningDate(false);
    setJoiningDateFixValue("");
    setJoiningDateFixMsg(null);

    setDepartment(s?.department || "Care Operations");
    setPaymentPreference(s?.paymentPreference || "BANK_TRANSFER");
    setBankName(s?.bankName || "");
    setAccountHolderName(s?.accountHolderName || emp.name);
    setAccountNumber(s?.accountNumber || "");
    setIfscCode(s?.ifscCode || "");
    setUpiId(s?.upiId || "");
    setPanNumber(s?.panNumber || "");
    setUanNumber(s?.uanNumber || "");
    setAadhaarNumber(s?.aadhaarNumber || "");
    setEpfNumber(s?.epfNumber || "");
    setEsicNumber(s?.esicNumber || "");

    setBasicSalary(String(s?.basicSalary ?? "15000"));
    setHra(String(s?.hra ?? "0"));
    setConveyanceAllowance(String(s?.conveyanceAllowance ?? "0"));
    setMobileAllowance(String(s?.mobileAllowance ?? "0"));
    setRaincoatAllowance(String(s?.raincoatAllowance ?? "0"));
    setMedicalAllowance(String(s?.medicalAllowance ?? "0"));
    setSpecialAllowance(String(s?.specialAllowance ?? "0"));
    setOtherAllowance(String(s?.otherAllowance ?? "0"));

    setPfApplicable(Boolean(s?.pfApplicable));
    setPfEmployeeAmount(String(s?.pfEmployeeAmount ?? "0"));
    setPfEmployerAmount(String(s?.pfEmployerAmount ?? "0"));
    setEsiApplicable(Boolean(s?.esiApplicable));
    setEsiEmployeeAmount(String(s?.esiEmployeeAmount ?? "0"));
    setEsiEmployerAmount(String(s?.esiEmployerAmount ?? "0"));
    setPtApplicable(Boolean(s?.ptApplicable));
    setPtAmount(String(s?.ptAmount ?? "0"));
    setTdsApplicable(Boolean(s?.tdsApplicable));
    setTdsAmount(String(s?.tdsAmount ?? "0"));
    setPaidLeaveQuotaAnnual(String(s?.paidLeaveQuotaAnnual ?? "0"));
    setEffectiveFrom(new Date().toISOString().slice(0, 10));
    setRevisionReason(s ? "Salary structure revision" : "Initial salary structure setup");
  };

  const applyDesignationReference = () => {
    if (!editingEmployee) return;
    const ref = designationConfigByKey.get(editingEmployee.designation);
    if (!ref) return;
    setBasicSalary(String(ref.basicSalary));
    setHra(String(ref.hra));
    setConveyanceAllowance(String(ref.conveyanceAllowance));
    setMobileAllowance(String(ref.mobileAllowance ?? "0"));
    setRaincoatAllowance(String(ref.raincoatAllowance ?? "0"));
    setMedicalAllowance(String(ref.medicalAllowance));
    setSpecialAllowance(String(ref.specialAllowance));
    setOtherAllowance(String(ref.otherAllowance));
    setPfApplicable(Boolean(ref.pfApplicable));
    setPfEmployeeAmount(String(ref.pfEmployeeAmount || 0));
    setEsiApplicable(Boolean(ref.esiApplicable));
    setEsiEmployeeAmount(String(ref.esiEmployeeAmount || 0));
    setPtApplicable(Boolean(ref.ptApplicable));
    setPtAmount(String(ref.ptAmount || 0));
    setTdsApplicable(Boolean(ref.tdsApplicable));
    setTdsAmount(String(ref.tdsAmount || 0));
  };

  const handleCorrectEmployeeJoiningDate = async () => {
    if (!editingEmployee) return;
    if (!joiningDateFixValue.trim()) {
      setErrorMsg("Please select a valid Date of Joining before saving.");
      return;
    }
    setJoiningSaving(true);
    setErrorMsg(null);
    setJoiningDateFixMsg(null);
    try {
      const res = await updateEmployeeJoiningDateFromPayrollAction({
        employeeId: editingEmployee.id,
        joiningDate: joiningDateFixValue.trim(),
      });
      if (!res || !res.success) {
        setErrorMsg(res?.error || "Failed to save official Date of Joining.");
        return;
      }
      const persistedJoiningISO =
        res.employee?.joiningDate ||
        parseCalendarDateToUTC(joiningDateFixValue.trim())?.toISOString() ||
        null;
      setEditingEmployee((prev: any) =>
        prev ? { ...prev, joiningDate: persistedJoiningISO } : prev
      );
      setFixingJoiningDate(false);
      setJoiningDateFixValue("");
      setJoiningDateFixMsg("Official Employee Management joining date saved to database.");
      setTableFeedback({
        type: "ok",
        text: `Date of Joining updated in Employee Management for ${editingEmployee.name} (${editingEmployee.employeeId}).`,
      });
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || "Unexpected error while saving Date of Joining. Please retry.");
    } finally {
      setJoiningSaving(false);
    }
  };

  const liveGrossPreview =
    (Number(basicSalary) || 0) +
    (Number(hra) || 0) +
    (Number(conveyanceAllowance) || 0) +
    (Number(mobileAllowance) || 0) +
    (Number(raincoatAllowance) || 0) +
    (Number(medicalAllowance) || 0) +
    (Number(specialAllowance) || 0) +
    (Number(otherAllowance) || 0);

  const liveStatutoryTotal =
    (pfApplicable ? Math.max(0, Number(pfEmployeeAmount) || 0) : 0) +
    (esiApplicable ? Math.max(0, Number(esiEmployeeAmount) || 0) : 0) +
    (ptApplicable ? Math.max(0, Number(ptAmount) || 0) : 0) +
    (tdsApplicable ? Math.max(0, Number(tdsAmount) || 0) : 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee) return;
    const targetEmp = editingEmployee;
    setSaving(true);
    setErrorMsg(null);
    try {
      // If user opened the missing joining date input and chose a date without clicking
      // the inline "Save to Employee Record" button first, persist it cleanly too.
      if (!targetEmp.joiningDate && fixingJoiningDate && joiningDateFixValue.trim() && canEditEmployee) {
        const jdRes = await updateEmployeeJoiningDateFromPayrollAction({
          employeeId: targetEmp.id,
          joiningDate: joiningDateFixValue.trim(),
        });
        if (!jdRes || !jdRes.success) {
          setErrorMsg(jdRes?.error || "Failed to update employee Date of Joining.");
          return;
        }
      }

      const res = await saveEmployeeSalaryStructureAction({
        employeeId: targetEmp.id,
        department,
        paymentPreference,
        bankName,
        accountHolderName,
        accountNumber,
        ifscCode,
        upiId,
        panNumber,
        uanNumber,
        aadhaarNumber,
        epfNumber,
        esicNumber,
        basicSalary: Number(basicSalary) || 0,
        hra: Number(hra) || 0,
        conveyanceAllowance: Number(conveyanceAllowance) || 0,
        mobileAllowance: Number(mobileAllowance) || 0,
        raincoatAllowance: Number(raincoatAllowance) || 0,
        medicalAllowance: Number(medicalAllowance) || 0,
        specialAllowance: Number(specialAllowance) || 0,
        otherAllowance: Number(otherAllowance) || 0,
        pfApplicable,
        pfEmployeeAmount: Number(pfEmployeeAmount) || 0,
        pfEmployerAmount: Number(pfEmployerAmount) || 0,
        esiApplicable,
        esiEmployeeAmount: Number(esiEmployeeAmount) || 0,
        esiEmployerAmount: Number(esiEmployerAmount) || 0,
        ptApplicable,
        ptAmount: Number(ptAmount) || 0,
        tdsApplicable,
        tdsAmount: Number(tdsAmount) || 0,
        paidLeaveQuotaAnnual: Number(paidLeaveQuotaAnnual) || 0,
        effectiveFrom,
        revisionReason,
        isActive: true,
      });

      if (!res || !res.success) {
        setErrorMsg(res?.error || "Failed to save salary structure.");
        return;
      }

      await onRefresh();
      setEditingEmployee(null);
      setTableFeedback({
        type: "ok",
        text: `Salary structure saved for ${targetEmp.name} (${targetEmp.employeeId}).`,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Unexpected error while saving salary structure. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const toggleWeekday = (day: number) => {
    setWeeklyOffs((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day].sort()
    );
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setPolicyFeedback(null);
    try {
      const res = await updatePayrollPolicyAction({
        companyLegalName,
        companyAddress,
        contactEmail,
        lwpDeductionBasis: lwpBasis,
        attendanceTrackingEnabled,
        attendanceTrackingStartDateKey: trackingStartKey,
        leaveTrackingEnabled,
        defaultSlPerYear: Math.max(0, Math.round(Number(defaultSlPerYear) || 0)),
        defaultElPerYear: Math.max(0, Math.round(Number(defaultElPerYear) || 0)),
        defaultClPerYear: Math.max(0, Math.round(Number(defaultClPerYear) || 0)),
        weeklyOffDays: weeklyOffs,
      });
      if (!res || !res.success) {
        setPolicyFeedback(res?.error || "Failed to save policy settings.");
      } else {
        setPolicyFeedback("Payroll & Attendance Tracking policy saved.");
        await onRefresh();
      }
    } catch (err: any) {
      setPolicyFeedback(err?.message || "Unexpected error saving policy settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holidayDate || !holidayName.trim()) return;
    setSaving(true);
    try {
      const res = await upsertPayrollHolidayAction({
        dateKey: holidayDate,
        name: holidayName.trim(),
        isPaid: true,
      });
      if (res && res.success) {
        setHolidayDate("");
        setHolidayName("");
        await onRefresh();
      } else {
        setPolicyFeedback(res?.error || "Failed to add holiday.");
      }
    } catch (err: any) {
      setPolicyFeedback(err?.message || "Unexpected error adding holiday.");
    } finally {
      setSaving(false);
    }
  };

  const filtered = employees.filter((e) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      e.employeeId.toLowerCase().includes(q) ||
      e.name.toLowerCase().includes(q) ||
      e.designation.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm w-full">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by employee ID, name, designation..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs text-slate-500">
            Attendance Tracking Start:{" "}
            <strong className="text-[#091329]">
              {formatShortDate(policy?.attendanceTrackingStartDateKey || "2026-11-23")}
            </strong>
          </div>
          <button
            type="button"
            onClick={() => {
              setPolicyFeedback(null);
              setPolicyModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-xs font-medium text-[#091329] rounded-lg hover:bg-slate-50"
          >
            <Settings className="h-3.5 w-3.5" /> Payroll &amp; Attendance Policy
          </button>
        </div>
      </div>

      {tableFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
            tableFeedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{tableFeedback.text}</span>
          <button
            type="button"
            onClick={() => setTableFeedback(null)}
            className="p-0.5 hover:opacity-75"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Employee ID</th>
              <th className="px-4 py-3">Employee &amp; Designation</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Joining Date</th>
              <th className="px-4 py-3 text-right">Fixed Monthly Gross</th>
              <th className="px-4 py-3">Statutory Flags</th>
              <th className="px-4 py-3">Bank / Mode</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((emp) => {
              const s = emp.salaryStructure;
              return (
                <tr key={emp.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-[#091329]">
                    {emp.employeeId}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#091329]">{emp.name}</div>
                    <div className="text-xs text-slate-500">{emp.designation}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{s?.department || "-"}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {emp.joiningDate ? (
                      formatShortDate(emp.joiningDate)
                    ) : (
                      <span className="text-amber-700 font-medium">Not set</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-[#091329]">
                    {s ? (
                      formatINR(s.grossMonthlySalary)
                    ) : (
                      <span className="text-amber-700 text-xs font-normal">Not Configured</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {s ? (
                      <div className="flex flex-wrap gap-1">
                        {s.pfApplicable && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-blue-50 text-blue-700 border border-blue-200">
                            PF
                          </span>
                        )}
                        {s.esiApplicable && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-purple-50 text-purple-700 border border-purple-200">
                            ESI
                          </span>
                        )}
                        {s.ptApplicable && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-50 text-amber-700 border border-amber-200">
                            PT
                          </span>
                        )}
                        {s.tdsApplicable && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-100 text-slate-700 border border-slate-200">
                            TDS
                          </span>
                        )}
                        {!s.pfApplicable && !s.esiApplicable && !s.ptApplicable && !s.tdsApplicable && (
                          <span className="text-xs text-slate-400">None</span>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {s ? (
                      <div>
                        <div>{s.paymentPreference?.replace(/_/g, " ")}</div>
                        <div className="text-slate-400">
                          {s.bankName || ""} {s.maskedAccountNumber ? `(${s.maskedAccountNumber})` : ""}
                        </div>
                      </div>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      {s?.revisions?.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setHistoryEmployee(emp)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-slate-200 rounded-md hover:bg-slate-100 text-slate-600"
                        >
                          <History className="h-3.5 w-3.5" /> History
                        </button>
                      )}
                      {canConfigureSalary && (
                        <button
                          type="button"
                          onClick={() => openEditor(emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#091329] text-white rounded-md hover:bg-[#162850]"
                        >
                          {s ? <Edit2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          {s ? "Edit" : "Setup Salary"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Salary Setup / Edit Modal */}
      {editingEmployee && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-xl border border-slate-200">
            <div className="sticky top-0 bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#091329]">
                  {editingEmployee.name} ({editingEmployee.employeeId})
                </h3>
                <p className="text-xs text-slate-500">
                  {editingEmployee.designation} • Individual Monthly Fixed Salary Configuration
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingEmployee(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-6">
              {errorMsg && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-lg">
                  {errorMsg}
                </div>
              )}

              {joiningDateFixMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs rounded-lg">
                  {joiningDateFixMsg}
                </div>
              )}

              {/* Employment & Single-Source-of-Truth Joining Date */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Employment &amp; HR Record (Employee Management Source of Truth)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                    <input
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Date of Joining (Read-Only)
                    </label>
                    <div className="flex items-center gap-2 border border-slate-200 bg-slate-50 rounded-lg px-3 py-1.5 text-sm text-[#091329]">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      <span>
                        {editingEmployee.joiningDate
                          ? formatShortDate(editingEmployee.joiningDate)
                          : "Missing in Employee Record"}
                      </span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Annual Paid Leave Quota
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={paidLeaveQuotaAnnual}
                      onChange={(e) => setPaidLeaveQuotaAnnual(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>

                {!editingEmployee.joiningDate && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">
                          No Date of Joining is set in Employee Management for {editingEmployee.name}.
                        </p>
                        <p className="text-amber-800 mt-0.5">
                          Payroll uses Employee Management as the single source of truth and does not store a duplicate date or default to today.
                        </p>
                      </div>
                    </div>
                    {canEditEmployee ? (
                      <div className="flex flex-wrap items-center gap-2 pl-6">
                        {!fixingJoiningDate ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setFixingJoiningDate(true)}
                              className="px-2.5 py-1 bg-amber-700 text-white rounded text-xs font-medium hover:bg-amber-800"
                            >
                              Set on Employee Record
                            </button>
                            <Link
                              href={`/admin/employees?edit=${editingEmployee.id}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-amber-300 rounded text-xs font-medium text-amber-900 hover:bg-amber-100"
                            >
                              Open in Employee Management <ExternalLink className="h-3 w-3" />
                            </Link>
                          </>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="date"
                              value={joiningDateFixValue}
                              onChange={(e) => setJoiningDateFixValue(e.target.value)}
                              className="border border-amber-300 bg-white rounded px-2 py-1 text-xs"
                            />
                            <button
                              type="button"
                              disabled={!joiningDateFixValue || joiningSaving || saving}
                              onClick={handleCorrectEmployeeJoiningDate}
                              className="px-2.5 py-1 bg-[#091329] text-white rounded text-xs font-medium disabled:opacity-50"
                            >
                              {joiningSaving ? "Saving Date..." : "Save to Employee Record"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setFixingJoiningDate(false)}
                              className="px-2 py-1 text-xs text-amber-800 hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="pl-6 text-[11px] text-amber-800">
                        An administrator with Employee Edit permission must update the Date of Joining in Employee Management.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Monthly Fixed Components */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Fixed Monthly Salary Components (INR)
                  </h4>
                  <div className="flex items-center gap-3">
                    {designationConfigByKey.has(editingEmployee.designation) && (
                      <button
                        type="button"
                        onClick={applyDesignationReference}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200 rounded-md hover:bg-blue-100"
                      >
                        <Sparkles className="h-3 w-3" /> Load {editingEmployee.designation} Reference (
                        {formatINR(designationConfigByKey.get(editingEmployee.designation).grossMonthlySalary)})
                      </button>
                    )}
                    <span className="text-sm font-bold text-[#091329]">
                      Monthly Gross: {formatINR(liveGrossPreview)}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    ["Basic Pay + DA *", basicSalary, setBasicSalary],
                    ["HRA", hra, setHra],
                    ["Conveyance Allowance", conveyanceAllowance, setConveyanceAllowance],
                    ["Medical Allowance", medicalAllowance, setMedicalAllowance],
                    ["Mobile Allowance", mobileAllowance, setMobileAllowance],
                    ["Raincoat Allowance", raincoatAllowance, setRaincoatAllowance],
                    ["Special Allowance", specialAllowance, setSpecialAllowance],
                    ["Other Fixed Allowance", otherAllowance, setOtherAllowance],
                  ].map(([label, val, setter]: any) => (
                    <div key={label}>
                      <label className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={val}
                        onChange={(e) => setter(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Statutory Deductions (Debit Side) */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#091329]" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#091329]">
                      Statutory Deductions (Debit Side — Only Deducted When Checked)
                    </h4>
                  </div>
                  <span className="text-xs font-semibold text-rose-700">
                    Total Statutory Deductions: {formatINR(liveStatutoryTotal)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
                    <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={pfApplicable}
                        onChange={(e) => setPfApplicable(e.target.checked)}
                      />
                      Provident Fund (PF)
                    </label>
                    {pfApplicable && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-slate-500">Employee PF (INR)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={pfEmployeeAmount}
                            onChange={(e) => setPfEmployeeAmount(e.target.value)}
                            className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500">Employer PF (Info)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={pfEmployerAmount}
                            onChange={(e) => setPfEmployerAmount(e.target.value)}
                            className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
                    <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={esiApplicable}
                        onChange={(e) => setEsiApplicable(e.target.checked)}
                      />
                      Employee State Insurance (ESI)
                    </label>
                    {esiApplicable && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-slate-500">Employee ESI (INR)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={esiEmployeeAmount}
                            onChange={(e) => setEsiEmployeeAmount(e.target.value)}
                            className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500">Employer ESI (Info)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={esiEmployerAmount}
                            onChange={(e) => setEsiEmployerAmount(e.target.value)}
                            className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
                    <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={ptApplicable}
                        onChange={(e) => setPtApplicable(e.target.checked)}
                      />
                      Professional Tax (PT)
                    </label>
                    {ptApplicable && (
                      <div>
                        <label className="block text-[11px] text-slate-500">Monthly PT Amount (INR)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={ptAmount}
                          onChange={(e) => setPtAmount(e.target.value)}
                          className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                        />
                      </div>
                    )}
                  </div>

                  <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
                    <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={tdsApplicable}
                        onChange={(e) => setTdsApplicable(e.target.checked)}
                      />
                      Tax Deducted at Source (TDS)
                    </label>
                    {tdsApplicable && (
                      <div>
                        <label className="block text-[11px] text-slate-500">Monthly TDS Amount (INR)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={tdsAmount}
                          onChange={(e) => setTdsAmount(e.target.value)}
                          className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                        />
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs">
                  <span>Total Earnings: <strong>{formatINR(liveGrossPreview)}</strong></span>
                  <span>Total Statutory Deductions: <strong className="text-rose-700">{formatINR(liveStatutoryTotal)}</strong></span>
                  <span>Net Payable Preview: <strong className="text-[#091329]">{formatINR(Math.max(0, liveGrossPreview - liveStatutoryTotal))}</strong></span>
                </div>
              </div>

              {/* Bank & Payment Info */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                  Bank &amp; Payment Details (Restricted &amp; Masked on Payslips)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Payment Mode</label>
                    <select
                      value={paymentPreference}
                      onChange={(e) => setPaymentPreference(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                    >
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="UPI">UPI</option>
                      <option value="CASH">Cash</option>
                      <option value="CHEQUE">Cheque</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Bank Name</label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Account Holder Name</label>
                    <input
                      type="text"
                      value={accountHolderName}
                      onChange={(e) => setAccountHolderName(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Account Number</label>
                    <input
                      type="text"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">IFSC Code</label>
                    <input
                      type="text"
                      value={ifscCode}
                      onChange={(e) => setIfscCode(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">UPI ID / PAN</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        placeholder="UPI ID"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="PAN"
                        value={panNumber}
                        onChange={(e) => setPanNumber(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs uppercase"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">UAN Number</label>
                    <input
                      type="text"
                      placeholder="12-digit UAN"
                      value={uanNumber}
                      onChange={(e) => setUanNumber(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Aadhaar Number (Masked on Payslips)</label>
                    <input
                      type="text"
                      placeholder="12-digit Aadhaar"
                      value={aadhaarNumber}
                      onChange={(e) => setAadhaarNumber(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">EPF / ESIC Number</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        placeholder="EPF No."
                        value={epfNumber}
                        onChange={(e) => setEpfNumber(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs uppercase"
                      />
                      <input
                        type="text"
                        placeholder="ESIC No."
                        value={esicNumber}
                        onChange={(e) => setEsicNumber(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs uppercase"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Effective & Revision Audit */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Effective From *</label>
                  <input
                    type="date"
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                    required
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Revision Reason *</label>
                  <input
                    type="text"
                    value={revisionReason}
                    onChange={(e) => setRevisionReason(e.target.value)}
                    required
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingEmployee(null)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium bg-[#091329] text-white rounded-lg hover:bg-[#162850] disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Salary Structure"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Salary Revision History Modal */}
      {historyEmployee && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-xl w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#091329]">
                  Salary Revision History — {historyEmployee.name}
                </h3>
                <p className="text-xs text-slate-500">{historyEmployee.employeeId}</p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryEmployee(null)}
                className="p-1 hover:bg-slate-100 rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {(historyEmployee.salaryStructure?.revisions || []).map((rev: any) => (
                <div key={rev.id} className="py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#091329]">
                      {rev.previousGross !== null
                        ? `${formatINR(rev.previousGross)} → ${formatINR(rev.newGross)}`
                        : `Initial Setup: ${formatINR(rev.newGross)}`}
                    </span>
                    <span className="text-slate-400">Effective {formatShortDate(rev.effectiveFrom)}</span>
                  </div>
                  <p className="text-slate-600">{rev.reason}</p>
                  <p className="text-slate-400">
                    Updated on {formatShortDate(rev.createdAt)}{" "}
                    {rev.changedByEmail ? `by ${rev.changedByEmail}` : ""}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Company Payroll Policy & Historical Attendance Tracking Cutoff Modal */}
      {policyModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#091329]">
                  Company Payroll, LWP &amp; Attendance Tracking Policy
                </h3>
                <p className="text-xs text-slate-500">
                  Configure LWP divisor, weekly offs, public holidays, and historical attendance cutoff.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPolicyModalOpen(false)}
                className="p-1 hover:bg-slate-100 rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {policyFeedback && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-lg">
                {policyFeedback}
              </div>
            )}

            <form onSubmit={handleSavePolicy} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Attendance Tracking Start Date *
                  </label>
                  <input
                    type="date"
                    value={trackingStartKey}
                    onChange={(e) => setTrackingStartKey(e.target.value)}
                    disabled={!canConfigureSalary}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Dates before this date are treated as covered without flagging missing attendance.
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    LWP / Unpaid Absence Divisor
                  </label>
                  <select
                    value={lwpBasis}
                    onChange={(e) => setLwpBasis(e.target.value as any)}
                    disabled={!canConfigureSalary}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  >
                    <option value="CALENDAR_DAYS">Actual Calendar Days (28 / 29 / 30 / 31)</option>
                    <option value="FIXED_30">Fixed 30-Day Standard Divisor</option>
                    <option value="WORKING_DAYS">Scheduled Working Days Only</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={attendanceTrackingEnabled}
                    onChange={(e) => setAttendanceTrackingEnabled(e.target.checked)}
                    disabled={!canConfigureSalary}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    <strong className="block text-[#091329]">Activate Formal Attendance Tracking</strong>
                    When unchecked, untracked payroll periods start with 0 present, 0 unmarked, and 0 off/holiday days until edited manually.
                  </span>
                </label>
                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={leaveTrackingEnabled}
                    onChange={(e) => setLeaveTrackingEnabled(e.target.checked)}
                    disabled={!canConfigureSalary}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    <strong className="block text-[#091329]">Activate Formal Leave Tracking</strong>
                    When unchecked, Sick Leave, Earned Leave, and Casual Leave taken &amp; balances remain 0 for all employees.
                  </span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Annual Sick Leave (SL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={defaultSlPerYear}
                    onChange={(e) => setDefaultSlPerYear(e.target.value)}
                    disabled={!canConfigureSalary}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Annual Earned Leave (EL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={defaultElPerYear}
                    onChange={(e) => setDefaultElPerYear(e.target.value)}
                    disabled={!canConfigureSalary}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Annual Casual Leave (CL)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={defaultClPerYear}
                    onChange={(e) => setDefaultClPerYear(e.target.value)}
                    disabled={!canConfigureSalary}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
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
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border ${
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Legal Name (Payslip)</label>
                  <input
                    type="text"
                    value={companyLegalName}
                    onChange={(e) => setCompanyLegalName(e.target.value)}
                    disabled={!canConfigureSalary}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Reply-To Email</label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    disabled={!canConfigureSalary}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Official Address</label>
                <input
                  type="text"
                  value={companyAddress}
                  onChange={(e) => setCompanyAddress(e.target.value)}
                  disabled={!canConfigureSalary}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                />
              </div>

              {canConfigureSalary && (
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-[#091329] text-white text-xs font-semibold rounded-lg hover:bg-[#162850]"
                >
                  Save Policy Settings
                </button>
              )}
            </form>

            {/* Holidays sub-section */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Paid Public Holidays
              </h4>
              {canConfigureSalary && (
                <form onSubmit={handleAddHoliday} className="flex flex-wrap gap-2">
                  <input
                    type="date"
                    value={holidayDate}
                    onChange={(e) => setHolidayDate(e.target.value)}
                    required
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Holiday name"
                    value={holidayName}
                    onChange={(e) => setHolidayName(e.target.value)}
                    required
                    className="flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-3 py-1.5 border border-[#091329] text-[#091329] text-xs font-medium rounded-lg hover:bg-slate-50"
                  >
                    + Add Holiday
                  </button>
                </form>
              )}
              <div className="max-h-36 overflow-y-auto divide-y divide-slate-100">
                {holidays.length === 0 ? (
                  <p className="text-xs text-slate-400">No holidays configured yet.</p>
                ) : (
                  holidays.map((h) => (
                    <div key={h.id} className="py-1.5 flex items-center justify-between text-xs">
                      <span>
                        <strong>{h.name}</strong> ({formatShortDate(h.dateKey)})
                      </span>
                      {canConfigureSalary && (
                        <button
                          type="button"
                          onClick={() => deletePayrollHolidayAction(h.id).then(() => onRefresh())}
                          className="text-slate-400 hover:text-rose-600 p-1"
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
      )}
    </div>
  );
}
