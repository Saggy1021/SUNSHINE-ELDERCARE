"use client";

import React, { useState } from "react";
import { Edit2, History, Plus, Search, ShieldCheck, X } from "lucide-react";
import { saveEmployeeSalaryStructureAction } from "@/app/actions/payroll";
import { formatINR, formatShortDate } from "./formatters";

interface SalarySetupTabProps {
  employees: any[];
  canConfigureSalary: boolean;
  onRefresh: () => Promise<void>;
}

export function SalarySetupTab({ employees, canConfigureSalary, onRefresh }: SalarySetupTabProps) {
  const [search, setSearch] = useState("");
  const [editingEmployee, setEditingEmployee] = useState<any | null>(null);
  const [historyEmployee, setHistoryEmployee] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form states
  const [department, setDepartment] = useState("");
  const [dateOfJoining, setDateOfJoining] = useState("");
  const [paymentPreference, setPaymentPreference] = useState("BANK_TRANSFER");
  const [bankName, setBankName] = useState("");
  const [accountHolderName, setAccountHolderName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [upiId, setUpiId] = useState("");
  const [panNumber, setPanNumber] = useState("");

  const [basicSalary, setBasicSalary] = useState("0");
  const [hra, setHra] = useState("0");
  const [conveyanceAllowance, setConveyanceAllowance] = useState("0");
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

  const [paidLeaveQuotaAnnual, setPaidLeaveQuotaAnnual] = useState("24");
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [revisionReason, setRevisionReason] = useState("");

  const openEditor = (emp: any) => {
    const s = emp.salaryStructure;
    setEditingEmployee(emp);
    setErrorMsg(null);
    setDepartment(s?.department || "Care Operations");
    setDateOfJoining(s?.dateOfJoining ? new Date(s.dateOfJoining).toISOString().slice(0, 10) : "");
    setPaymentPreference(s?.paymentPreference || "BANK_TRANSFER");
    setBankName(s?.bankName || "");
    setAccountHolderName(s?.accountHolderName || emp.name);
    setAccountNumber(s?.accountNumber || "");
    setIfscCode(s?.ifscCode || "");
    setUpiId(s?.upiId || "");
    setPanNumber(s?.panNumber || "");

    setBasicSalary(String(s?.basicSalary ?? "15000"));
    setHra(String(s?.hra ?? "0"));
    setConveyanceAllowance(String(s?.conveyanceAllowance ?? "0"));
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
    setPaidLeaveQuotaAnnual(String(s?.paidLeaveQuotaAnnual ?? "24"));
    setEffectiveFrom(new Date().toISOString().slice(0, 10));
    setRevisionReason(s ? "Salary structure revision" : "Initial salary structure setup");
  };

  const liveGrossPreview =
    (Number(basicSalary) || 0) +
    (Number(hra) || 0) +
    (Number(conveyanceAllowance) || 0) +
    (Number(medicalAllowance) || 0) +
    (Number(specialAllowance) || 0) +
    (Number(otherAllowance) || 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee) return;
    setSaving(true);
    setErrorMsg(null);
    const res = await saveEmployeeSalaryStructureAction({
      employeeId: editingEmployee.id,
      department,
      dateOfJoining: dateOfJoining || null,
      paymentPreference,
      bankName,
      accountHolderName,
      accountNumber,
      ifscCode,
      upiId,
      panNumber,
      basicSalary: Number(basicSalary) || 0,
      hra: Number(hra) || 0,
      conveyanceAllowance: Number(conveyanceAllowance) || 0,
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
      paidLeaveQuotaAnnual: Number(paidLeaveQuotaAnnual) || 24,
      effectiveFrom,
      revisionReason,
      isActive: true,
    });
    setSaving(false);
    if (!res.success) {
      setErrorMsg(res.error);
    } else {
      setEditingEmployee(null);
      await onRefresh();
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
        <div className="text-xs text-slate-500">
          Pay Type: <strong className="text-[#091329]">Monthly Fixed Salary Only</strong>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Employee ID</th>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Department</th>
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
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {s?.department || "-"}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-[#091329]">
                    {s ? formatINR(s.grossMonthlySalary) : <span className="text-amber-700 text-xs font-normal">Not Configured</span>}
                  </td>
                  <td className="px-4 py-3">
                    {s ? (
                      <div className="flex flex-wrap gap-1">
                        {s.pfApplicable && <span className="px-1.5 py-0.5 text-[10px] rounded bg-blue-50 text-blue-700 border border-blue-200">PF</span>}
                        {s.esiApplicable && <span className="px-1.5 py-0.5 text-[10px] rounded bg-purple-50 text-purple-700 border border-purple-200">ESI</span>}
                        {s.ptApplicable && <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-50 text-amber-700 border border-amber-200">PT</span>}
                        {s.tdsApplicable && <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-100 text-slate-700 border border-slate-200">TDS</span>}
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
                <p className="text-xs text-slate-500">Monthly Fixed Salary & Payment Structure</p>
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

              {/* Employment & HR Details */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                  Employment & HR Metadata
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">Date of Joining</label>
                    <input
                      type="date"
                      value={dateOfJoining}
                      onChange={(e) => setDateOfJoining(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Annual Paid Leave Quota</label>
                    <input
                      type="number"
                      min="0"
                      value={paidLeaveQuotaAnnual}
                      onChange={(e) => setPaidLeaveQuotaAnnual(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Monthly Fixed Components */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Fixed Monthly Salary Components (INR)
                  </h4>
                  <span className="text-sm font-bold text-[#091329]">
                    Monthly Gross: {formatINR(liveGrossPreview)}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    ["Basic Salary *", basicSalary, setBasicSalary],
                    ["HRA", hra, setHra],
                    ["Conveyance Allowance", conveyanceAllowance, setConveyanceAllowance],
                    ["Medical Allowance", medicalAllowance, setMedicalAllowance],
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

              {/* Statutory Eligibility (Optional) */}
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#091329]" />
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#091329]">
                    Statutory & Tax Applicability (Only Deducted When Checked)
                  </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-2">
                    <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={pfApplicable}
                        onChange={(e) => setPfApplicable(e.target.checked)}
                      />
                      PF Applicable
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
                      ESI Applicable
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
                      TDS Applicable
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
              </div>

              {/* Bank & Payment Info */}
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                  Bank & Payment Details (Restricted & Masked on Payslips)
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">Revision Reason / Remarks *</label>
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
                    Updated on {formatShortDate(rev.createdAt)} {rev.changedByEmail ? `by ${rev.changedByEmail}` : ""}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
