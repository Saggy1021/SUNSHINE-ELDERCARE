"use client";

import React, { useState } from "react";
import { Briefcase, Edit2, Info, Plus, ShieldCheck, X } from "lucide-react";
import { saveDesignationSalaryAction } from "@/app/actions/payroll";
import { formatINR, formatShortDate } from "./formatters";

interface DesignationSalaryTabProps {
  designationSalaries: any[];
  canConfigureSalary: boolean;
  onRefresh: () => Promise<void>;
}

export function DesignationSalaryTab({
  designationSalaries,
  canConfigureSalary,
  onRefresh,
}: DesignationSalaryTabProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [designation, setDesignation] = useState("");
  const [isCustomDesignation, setIsCustomDesignation] = useState(false);
  const [basicSalary, setBasicSalary] = useState("15000");
  const [hra, setHra] = useState("0");
  const [conveyanceAllowance, setConveyanceAllowance] = useState("0");
  const [mobileAllowance, setMobileAllowance] = useState("0");
  const [raincoatAllowance, setRaincoatAllowance] = useState("0");
  const [medicalAllowance, setMedicalAllowance] = useState("0");
  const [specialAllowance, setSpecialAllowance] = useState("0");
  const [otherAllowance, setOtherAllowance] = useState("0");
  const [pfApplicable, setPfApplicable] = useState(false);
  const [pfEmployeeAmount, setPfEmployeeAmount] = useState("0");
  const [esiApplicable, setEsiApplicable] = useState(false);
  const [esiEmployeeAmount, setEsiEmployeeAmount] = useState("0");
  const [ptApplicable, setPtApplicable] = useState(false);
  const [ptAmount, setPtAmount] = useState("0");
  const [tdsApplicable, setTdsApplicable] = useState(false);
  const [tdsAmount, setTdsAmount] = useState("0");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const openEditor = (row?: any) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (row) {
      setDesignation(row.designation);
      setIsCustomDesignation(false);
      const c = row.config;
      setBasicSalary(String(c?.basicSalary ?? "15000"));
      setHra(String(c?.hra ?? "0"));
      setConveyanceAllowance(String(c?.conveyanceAllowance ?? "0"));
      setMobileAllowance(String(c?.mobileAllowance ?? "0"));
      setRaincoatAllowance(String(c?.raincoatAllowance ?? "0"));
      setMedicalAllowance(String(c?.medicalAllowance ?? "0"));
      setSpecialAllowance(String(c?.specialAllowance ?? "0"));
      setOtherAllowance(String(c?.otherAllowance ?? "0"));
      setPfApplicable(Boolean(c?.pfApplicable));
      setPfEmployeeAmount(String(c?.pfEmployeeAmount ?? "0"));
      setEsiApplicable(Boolean(c?.esiApplicable));
      setEsiEmployeeAmount(String(c?.esiEmployeeAmount ?? "0"));
      setPtApplicable(Boolean(c?.ptApplicable));
      setPtAmount(String(c?.ptAmount ?? "0"));
      setTdsApplicable(Boolean(c?.tdsApplicable));
      setTdsAmount(String(c?.tdsAmount ?? "0"));
      setNotes(c?.notes || "");
    } else {
      const firstUnconfigured = designationSalaries.find((d) => !d.config)?.designation || "";
      setDesignation(firstUnconfigured);
      setIsCustomDesignation(!firstUnconfigured);
      setBasicSalary("15000");
      setHra("0");
      setConveyanceAllowance("0");
      setMobileAllowance("0");
      setRaincoatAllowance("0");
      setMedicalAllowance("0");
      setSpecialAllowance("0");
      setOtherAllowance("0");
      setPfApplicable(false);
      setPfEmployeeAmount("0");
      setEsiApplicable(false);
      setEsiEmployeeAmount("0");
      setPtApplicable(false);
      setPtAmount("0");
      setTdsApplicable(false);
      setTdsAmount("0");
      setNotes("");
    }
    setModalOpen(true);
  };

  const liveGross =
    (Number(basicSalary) || 0) +
    (Number(hra) || 0) +
    (Number(conveyanceAllowance) || 0) +
    (Number(mobileAllowance) || 0) +
    (Number(raincoatAllowance) || 0) +
    (Number(medicalAllowance) || 0) +
    (Number(specialAllowance) || 0) +
    (Number(otherAllowance) || 0);

  const liveStatutoryDeductions =
    (pfApplicable ? Math.max(0, Number(pfEmployeeAmount) || 0) : 0) +
    (esiApplicable ? Math.max(0, Number(esiEmployeeAmount) || 0) : 0) +
    (ptApplicable ? Math.max(0, Number(ptAmount) || 0) : 0) +
    (tdsApplicable ? Math.max(0, Number(tdsAmount) || 0) : 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await saveDesignationSalaryAction({
        designation,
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
        esiApplicable,
        esiEmployeeAmount: Number(esiEmployeeAmount) || 0,
        ptApplicable,
        ptAmount: Number(ptAmount) || 0,
        tdsApplicable,
        tdsAmount: Number(tdsAmount) || 0,
        notes,
      });
      if (!res.success) {
        setErrorMsg(res.error);
      } else {
        setModalOpen(false);
        setSuccessMsg(`Standard reference salary saved for designation "${designation}". Individual employee salaries were not overwritten.`);
        await onRefresh();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to save designation reference salary. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700">
          <Info className="h-4 w-4 text-[#091329] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-[#091329]">Standard Reference Salary by Designation</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Designations are synced from Employee Management. Saving or changing a designation salary sets a standard benchmark only and <strong>never overwrites</strong> individual employee salaries.
            </p>
          </div>
        </div>
        {canConfigureSalary && (
          <button
            type="button"
            onClick={() => openEditor()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#091329] text-white text-xs font-semibold rounded-lg hover:bg-[#162850] shrink-0"
          >
            <Plus className="h-4 w-4" /> Configure Designation Salary
          </button>
        )}
      </div>

      {successMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl">
          {successMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Designation</th>
              <th className="px-4 py-3 text-center">Employees (Active)</th>
              <th className="px-4 py-3 text-right">Basic Pay + DA</th>
              <th className="px-4 py-3 text-right">Allowances</th>
              <th className="px-4 py-3 text-right">Standard Monthly Gross</th>
              <th className="px-4 py-3">Statutory Deductions</th>
              <th className="px-4 py-3">Last Updated</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {designationSalaries.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500 text-sm">
                  No designations found yet. Add employees in Employee Management or configure a designation above.
                </td>
              </tr>
            ) : (
              designationSalaries.map((row) => {
                const c = row.config;
                const allowances = c
                  ? c.hra +
                    c.conveyanceAllowance +
                    (c.mobileAllowance || 0) +
                    (c.raincoatAllowance || 0) +
                    c.medicalAllowance +
                    c.specialAllowance +
                    c.otherAllowance
                  : 0;
                return (
                  <tr key={row.designation} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
                        <Briefcase className="h-3.5 w-3.5" />
                        {row.designation}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-slate-600">
                      {row.activeEmployees} active / {row.totalEmployees} total
                    </td>
                    <td className="px-4 py-3 text-right">
                      {c ? formatINR(c.basicSalary) : <span className="text-slate-400 text-xs">-</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {c ? formatINR(allowances) : <span className="text-slate-400 text-xs">-</span>}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[#091329]">
                      {c ? (
                        formatINR(c.grossMonthlySalary)
                      ) : (
                        <span className="text-amber-700 font-normal text-xs">Not Configured</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {c ? (
                        <div className="flex flex-wrap gap-1">
                          {c.pfApplicable && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-blue-50 text-blue-700 border border-blue-200">
                              PF ({formatINR(c.pfEmployeeAmount)})
                            </span>
                          )}
                          {c.esiApplicable && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-purple-50 text-purple-700 border border-purple-200">
                              ESI ({formatINR(c.esiEmployeeAmount)})
                            </span>
                          )}
                          {c.ptApplicable && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-50 text-amber-700 border border-amber-200">
                              PT ({formatINR(c.ptAmount)})
                            </span>
                          )}
                          {c.tdsApplicable && (
                            <span className="px-1.5 py-0.5 text-[10px] rounded bg-slate-100 text-slate-700 border border-slate-200">
                              TDS ({formatINR(c.tdsAmount)})
                            </span>
                          )}
                          {!c.pfApplicable && !c.esiApplicable && !c.ptApplicable && !c.tdsApplicable && (
                            <span className="text-xs text-slate-400">None</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {c ? formatShortDate(c.updatedAt) : "-"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canConfigureSalary && (
                        <button
                          type="button"
                          onClick={() => openEditor(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#091329] text-white rounded-md hover:bg-[#162850]"
                        >
                          {c ? <Edit2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          {c ? "Edit Salary" : "Set Salary"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Configure / Edit Designation Salary Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-2xl w-full shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#091329]">Configure Standard Designation Salary</h3>
                <p className="text-xs text-slate-500">
                  Monthly fixed reference structure. Does not modify existing individual employee salaries.
                </p>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 hover:bg-slate-100 rounded-lg">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-5">
              {errorMsg && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg">
                  {errorMsg}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700">Designation *</label>
                  <button
                    type="button"
                    onClick={() => setIsCustomDesignation(!isCustomDesignation)}
                    className="text-[11px] text-[#091329] hover:underline font-medium"
                  >
                    {isCustomDesignation ? "Pick existing designation" : "+ Enter custom designation"}
                  </button>
                </div>
                {isCustomDesignation ? (
                  <input
                    type="text"
                    required
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Caregiver, Senior Executive, Manager"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                ) : (
                  <select
                    required
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="">-- Select Designation --</option>
                    {designationSalaries.map((d) => (
                      <option key={d.designation} value={d.designation}>
                        {d.designation} ({d.activeEmployees} active)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Standard Monthly Fixed Salary (INR)
                  </span>
                  <span className="text-sm font-bold text-[#091329]">
                    Monthly Gross: {formatINR(liveGross)}
                  </span>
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

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#091329]">
                    <ShieldCheck className="h-4 w-4" /> Statutory Deductions (Debit Side — Only Deducted When Checked)
                  </div>
                  <span className="text-xs font-semibold text-rose-700">
                    Total Statutory Deductions: {formatINR(liveStatutoryDeductions)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1.5">
                    <label className="inline-flex items-center gap-1.5 font-medium">
                      <input type="checkbox" checked={pfApplicable} onChange={(e) => setPfApplicable(e.target.checked)} />
                      Provident Fund (PF)
                    </label>
                    {pfApplicable && (
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="PF INR"
                        value={pfEmployeeAmount}
                        onChange={(e) => setPfEmployeeAmount(e.target.value)}
                        className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                      />
                    )}
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1.5">
                    <label className="inline-flex items-center gap-1.5 font-medium">
                      <input type="checkbox" checked={esiApplicable} onChange={(e) => setEsiApplicable(e.target.checked)} />
                      Employee State Insurance (ESI)
                    </label>
                    {esiApplicable && (
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="ESI INR"
                        value={esiEmployeeAmount}
                        onChange={(e) => setEsiEmployeeAmount(e.target.value)}
                        className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                      />
                    )}
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1.5">
                    <label className="inline-flex items-center gap-1.5 font-medium">
                      <input type="checkbox" checked={ptApplicable} onChange={(e) => setPtApplicable(e.target.checked)} />
                      Professional Tax (PT)
                    </label>
                    {ptApplicable && (
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="PT INR"
                        value={ptAmount}
                        onChange={(e) => setPtAmount(e.target.value)}
                        className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                      />
                    )}
                  </div>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1.5">
                    <label className="inline-flex items-center gap-1.5 font-medium">
                      <input type="checkbox" checked={tdsApplicable} onChange={(e) => setTdsApplicable(e.target.checked)} />
                      Tax Deducted at Source (TDS)
                    </label>
                    {tdsApplicable && (
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="TDS INR"
                        value={tdsAmount}
                        onChange={(e) => setTdsAmount(e.target.value)}
                        className="w-full border border-slate-300 rounded px-2 py-1 text-xs"
                      />
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 text-xs">
                  <span>Total Earnings: <strong>{formatINR(liveGross)}</strong></span>
                  <span>Total Deductions: <strong className="text-rose-700">{formatINR(liveStatutoryDeductions)}</strong></span>
                  <span>Net Payable Preview: <strong className="text-[#091329]">{formatINR(Math.max(0, liveGross - liveStatutoryDeductions))}</strong></span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reference Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional pay grade or qualification notes..."
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold bg-[#091329] text-white rounded-lg hover:bg-[#162850] disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Designation Salary"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
