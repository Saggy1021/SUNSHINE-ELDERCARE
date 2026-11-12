"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ChevronLeft,
  DollarSign,
  Building2,
  Calendar,
  History,
  PlusCircle,
  Edit3,
  Clock,
  Shield,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Lock,
} from "lucide-react"
import {
  EmployeeSalaryDetailView,
  createInitialSalaryStructure,
  reviseSalaryStructure,
} from "@/app/actions/payroll-salary"

export function SalaryDetailClient({ data }: { data: EmployeeSalaryDetailView }) {
  const router = useRouter()
  const { employee, currentStructure, history, canManage } = data

  const [modalMode, setModalMode] = useState<"none" | "setup" | "revise">("none")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Form State
  const todayStr = new Date().toISOString().slice(0, 10)
  const [formData, setFormData] = useState({
    effectiveFrom: todayStr,
    salaryType: "MONTHLY" as "MONTHLY" | "DAILY",
    baseSalary: currentStructure ? currentStructure.baseSalary.toString() : "",
    houseRentAllowance: currentStructure ? currentStructure.houseRentAllowance.toString() : "0",
    medicalAllowance: currentStructure ? currentStructure.medicalAllowance.toString() : "0",
    specialAllowance: currentStructure ? currentStructure.specialAllowance.toString() : "0",
    otherAllowances: currentStructure ? currentStructure.otherAllowances.toString() : "0",
    providentFundDeduction: currentStructure ? currentStructure.providentFundDeduction.toString() : "0",
    professionalTaxDeduction: currentStructure ? currentStructure.professionalTaxDeduction.toString() : "0",
    otherDeductions: currentStructure ? currentStructure.otherDeductions.toString() : "0",
    bankName: currentStructure?.bankName || "",
    bankAccountNumber: "",
    bankIfsc: currentStructure?.bankIfsc || "",
    panNumber: "",
    notes: "",
  })

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(val)
  }

  const openModal = (mode: "setup" | "revise") => {
    setError(null)
    setFormData({
      effectiveFrom: todayStr,
      salaryType: "MONTHLY",
      baseSalary: currentStructure ? currentStructure.baseSalary.toString() : "",
      houseRentAllowance: currentStructure ? currentStructure.houseRentAllowance.toString() : "0",
      medicalAllowance: currentStructure ? currentStructure.medicalAllowance.toString() : "0",
      specialAllowance: currentStructure ? currentStructure.specialAllowance.toString() : "0",
      otherAllowances: currentStructure ? currentStructure.otherAllowances.toString() : "0",
      providentFundDeduction: currentStructure ? currentStructure.providentFundDeduction.toString() : "0",
      professionalTaxDeduction: currentStructure ? currentStructure.professionalTaxDeduction.toString() : "0",
      otherDeductions: currentStructure ? currentStructure.otherDeductions.toString() : "0",
      bankName: currentStructure?.bankName || "",
      bankAccountNumber: "",
      bankIfsc: currentStructure?.bankIfsc || "",
      panNumber: "",
      notes: mode === "revise" ? "" : "Initial salary configuration",
    })
    setModalMode(mode)
  }

  const closeModal = () => {
    if (submitting) return
    setModalMode("none")
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)

    try {
      const payload: any = {
        effectiveFrom: formData.effectiveFrom,
        salaryType: formData.salaryType,
        baseSalary: Number(formData.baseSalary),
        houseRentAllowance: Number(formData.houseRentAllowance || 0),
        medicalAllowance: Number(formData.medicalAllowance || 0),
        specialAllowance: Number(formData.specialAllowance || 0),
        otherAllowances: Number(formData.otherAllowances || 0),
        providentFundDeduction: Number(formData.providentFundDeduction || 0),
        professionalTaxDeduction: Number(formData.professionalTaxDeduction || 0),
        otherDeductions: Number(formData.otherDeductions || 0),
        bankName: formData.bankName,
        bankAccountNumber: formData.bankAccountNumber,
        bankIfsc: formData.bankIfsc,
        panNumber: formData.panNumber,
        notes: formData.notes,
      }

      if (modalMode === "setup") {
        await createInitialSalaryStructure(employee.id, payload)
      } else {
        await reviseSalaryStructure(employee.id, payload)
      }

      setModalMode("none")
      router.refresh()
    } catch (err: any) {
      setError(err?.message || "Failed to save salary structure.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Back button and breadcrumb */}
      <div>
        <Link
          href="/admin/payroll/salaries"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors mb-2"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Back to Salary Directory</span>
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-[#091329] dark:text-white">
                {employee.firstName} {employee.lastName}
              </h1>
              <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 font-semibold border border-border/60">
                {employee.employeeId}
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 font-medium">
                {employee.status}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              {employee.designation} {employee.contactNumber ? `• ${employee.contactNumber}` : ""}
            </p>
          </div>

          {canManage && (
            <div>
              {currentStructure ? (
                <button
                  onClick={() => openModal("revise")}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#091329] hover:bg-[#162850] text-white shadow-xs transition-colors"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Revise Salary Package
                </button>
              ) : (
                <button
                  onClick={() => openModal("setup")}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#091329] hover:bg-[#162850] text-white shadow-xs transition-colors"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  Setup Initial Salary
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Content Grid */}
      {!currentStructure ? (
        <div className="bg-card p-8 rounded-xl border border-dashed border-amber-500/40 text-center max-w-xl mx-auto space-y-3">
          <Clock className="h-10 w-10 text-amber-500 mx-auto" />
          <h2 className="text-base font-semibold text-foreground">Pending Compensation Setup</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            This employee does not currently have an active salary structure. Once configured, their monthly remuneration, banking details, and proration baseline will appear here.
          </p>
          {canManage && (
            <div className="pt-2">
              <button
                onClick={() => openModal("setup")}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#091329] hover:bg-[#162850] text-white shadow-xs"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Configure Salary Package Now
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Card 1: Compensation Breakdown */}
          <div className="lg:col-span-2 bg-card rounded-xl border border-border/60 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-border/40 bg-muted/20 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-[#B08A4A]" />
                <h2 className="text-sm font-semibold text-foreground">Active Compensation Structure</h2>
              </div>
              <span className="text-[11px] text-muted-foreground font-mono">
                Effective since {currentStructure.effectiveFrom}
              </span>
            </div>

            <div className="p-6 space-y-6">
              {/* Gross Hero Stat */}
              <div className="p-4 rounded-xl bg-muted/30 border border-border/40 flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Gross Monthly Package</p>
                  <p className="text-3xl font-extrabold text-foreground font-mono mt-1">
                    {formatCurrency(currentStructure.grossTotal)}
                  </p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400 block font-mono">
                    Standard Type: {currentStructure.salaryType}
                  </span>
                  <span>Calculated via Actual Calendar Days</span>
                </div>
              </div>

              {/* Earnings Table */}
              <div>
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                  Earnings Breakdown
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg bg-background border border-border/40 flex justify-between items-center">
                    <span className="text-xs text-muted-foreground">Base Salary</span>
                    <span className="text-xs font-bold text-foreground font-mono">
                      {formatCurrency(currentStructure.baseSalary)}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-background border border-border/40 flex justify-between items-center">
                    <span className="text-xs text-muted-foreground">House Rent Allowance (HRA)</span>
                    <span className="text-xs font-bold text-foreground font-mono">
                      {formatCurrency(currentStructure.houseRentAllowance)}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-background border border-border/40 flex justify-between items-center">
                    <span className="text-xs text-muted-foreground">Medical Allowance</span>
                    <span className="text-xs font-bold text-foreground font-mono">
                      {formatCurrency(currentStructure.medicalAllowance)}
                    </span>
                  </div>
                  <div className="p-3 rounded-lg bg-background border border-border/40 flex justify-between items-center">
                    <span className="text-xs text-muted-foreground">Special Allowance</span>
                    <span className="text-xs font-bold text-foreground font-mono">
                      {formatCurrency(currentStructure.specialAllowance)}
                    </span>
                  </div>
                  {currentStructure.otherAllowances > 0 && (
                    <div className="p-3 rounded-lg bg-background border border-border/40 flex justify-between items-center sm:col-span-2">
                      <span className="text-xs text-muted-foreground">Other Allowances</span>
                      <span className="text-xs font-bold text-foreground font-mono">
                        {formatCurrency(currentStructure.otherAllowances)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Deductions Breakdown */}
              {(currentStructure.providentFundDeduction > 0 ||
                currentStructure.professionalTaxDeduction > 0 ||
                currentStructure.otherDeductions > 0) && (
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                    Configured Standard Deductions
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3 rounded-lg bg-background border border-border/40 flex justify-between items-center">
                      <span className="text-xs text-muted-foreground">PF</span>
                      <span className="text-xs font-bold text-foreground font-mono">
                        {formatCurrency(currentStructure.providentFundDeduction)}
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-background border border-border/40 flex justify-between items-center">
                      <span className="text-xs text-muted-foreground">PT</span>
                      <span className="text-xs font-bold text-foreground font-mono">
                        {formatCurrency(currentStructure.professionalTaxDeduction)}
                      </span>
                    </div>
                    <div className="p-3 rounded-lg bg-background border border-border/40 flex justify-between items-center">
                      <span className="text-xs text-muted-foreground">Other</span>
                      <span className="text-xs font-bold text-foreground font-mono">
                        {formatCurrency(currentStructure.otherDeductions)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Structure Notes */}
              {currentStructure.notes && (
                <div className="text-xs p-3 rounded-lg bg-muted/20 border border-border/40 text-muted-foreground">
                  <span className="font-semibold text-foreground">Revision Rationale: </span>
                  {currentStructure.notes}
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Banking & Tax Coordinates */}
          <div className="space-y-6">
            <div className="bg-card rounded-xl border border-border/60 shadow-xs overflow-hidden">
              <div className="p-5 border-b border-border/40 bg-muted/20 flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#B08A4A]" />
                <h2 className="text-sm font-semibold text-foreground">Disbursement Coordinates</h2>
              </div>
              <div className="p-5 space-y-4 text-xs">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Disbursing Bank</span>
                  <span className="font-semibold text-foreground mt-0.5 block">
                    {currentStructure.bankName || "Not configured"}
                  </span>
                </div>
                <div className="pt-2 border-t border-border/40">
                  <span className="text-muted-foreground block text-[11px]">Bank Account Number</span>
                  <span className="font-mono font-semibold text-foreground mt-0.5 flex items-center gap-1.5">
                    <Lock className="h-3 w-3 text-emerald-600" />
                    {currentStructure.bankAccountLast4
                      ? `•••• •••• ${currentStructure.bankAccountLast4}`
                      : "Not configured"}
                  </span>
                </div>
                <div className="pt-2 border-t border-border/40">
                  <span className="text-muted-foreground block text-[11px]">IFSC Code</span>
                  <span className="font-mono font-semibold text-foreground mt-0.5 block">
                    {currentStructure.bankIfsc || "Not configured"}
                  </span>
                </div>
                <div className="pt-2 border-t border-border/40">
                  <span className="text-muted-foreground block text-[11px]">Permanent Account Number (PAN)</span>
                  <span className="font-mono font-semibold text-foreground mt-0.5 flex items-center gap-1.5">
                    <Shield className="h-3 w-3 text-emerald-600" />
                    {currentStructure.panLast4 ? `•••• ${currentStructure.panLast4}` : "Not configured"}
                  </span>
                </div>
              </div>
            </div>

            {/* Revision Timeline */}
            <div className="bg-card rounded-xl border border-border/60 shadow-xs overflow-hidden">
              <div className="p-5 border-b border-border/40 bg-muted/20 flex items-center gap-2">
                <History className="h-4 w-4 text-[#B08A4A]" />
                <h2 className="text-sm font-semibold text-foreground">Historical Audit Trail</h2>
              </div>
              <div className="p-5 space-y-4">
                {history.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No historical revisions recorded.</p>
                ) : (
                  history.map((h) => (
                    <div
                      key={h.id}
                      className={`text-xs p-3 rounded-lg border ${
                        h.isCurrent
                          ? "bg-emerald-500/5 border-emerald-500/30"
                          : "bg-muted/10 border-border/40 opacity-80"
                      }`}
                    >
                      <div className="flex justify-between items-center mb-1">
                        <span className="font-bold text-foreground font-mono">
                          {formatCurrency(h.grossTotal)}
                        </span>
                        {h.isCurrent ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold">
                            Current
                          </span>
                        ) : (
                          <span className="text-[10px] text-muted-foreground font-mono">Closed</span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground font-mono">
                        {h.effectiveFrom} → {h.effectiveTo || "Present"}
                      </div>
                      {h.notes && (
                        <p className="text-[11px] text-muted-foreground mt-1.5 italic">
                          "{h.notes}"
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dialog for Setup & Revision */}
      {modalMode !== "none" && (
        <div className="fixed inset-0 z-50 bg-[#091329]/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-card rounded-2xl border border-border/80 shadow-2xl max-w-2xl w-full p-6 space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-border/40">
              <div>
                <h3 className="text-lg font-bold text-foreground">
                  {modalMode === "setup" ? "Configure Initial Salary Structure" : "Revise Compensation Package"}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Staff Member: {employee.firstName} {employee.lastName} ({employee.employeeId})
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={submitting}
                className="text-muted-foreground hover:text-foreground text-sm font-semibold p-1"
              >
                ✕
              </button>
            </div>

            {error && (
              <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Effective Date & Salary Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">
                    Effective Start Date (YYYY-MM-DD) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.effectiveFrom}
                    onChange={(e) => setFormData({ ...formData, effectiveFrom: e.target.value })}
                    className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20"
                  />
                  {modalMode === "revise" && currentStructure && (
                    <span className="text-[10px] text-muted-foreground block mt-1">
                      Must be strictly after {currentStructure.effectiveFrom}
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">Calculation Baseline</label>
                  <select
                    value={formData.salaryType}
                    onChange={(e) =>
                      setFormData({ ...formData, salaryType: e.target.value as "MONTHLY" | "DAILY" })
                    }
                    className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="MONTHLY">Monthly (Calendar-Day Proration)</option>
                    <option value="DAILY">Daily Stipend</option>
                  </select>
                </div>
              </div>

              {/* Earnings Components */}
              <div className="pt-2 border-t border-border/40">
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                  Earnings Components (INR)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">
                      Base Salary <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      step="0.01"
                      placeholder="e.g. 30000"
                      value={formData.baseSalary}
                      onChange={(e) => setFormData({ ...formData, baseSalary: e.target.value })}
                      className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">House Rent Allowance (HRA)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0"
                      value={formData.houseRentAllowance}
                      onChange={(e) => setFormData({ ...formData, houseRentAllowance: e.target.value })}
                      className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">Medical Allowance</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0"
                      value={formData.medicalAllowance}
                      onChange={(e) => setFormData({ ...formData, medicalAllowance: e.target.value })}
                      className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">Special Allowance</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0"
                      value={formData.specialAllowance}
                      onChange={(e) => setFormData({ ...formData, specialAllowance: e.target.value })}
                      className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20 font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Banking & Taxes */}
              <div className="pt-2 border-t border-border/40">
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                  Disbursement Coordinates
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">Bank Name</label>
                    <input
                      type="text"
                      placeholder="e.g. HDFC Bank"
                      value={formData.bankName}
                      onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
                      className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">
                      Account Number {modalMode === "revise" ? "(Leave blank to keep existing)" : ""}
                    </label>
                    <input
                      type="text"
                      placeholder={modalMode === "revise" ? "•••• •••• " + (currentStructure?.bankAccountLast4 || "") : "Enter bank A/C"}
                      value={formData.bankAccountNumber}
                      onChange={(e) => setFormData({ ...formData, bankAccountNumber: e.target.value })}
                      className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">IFSC Code</label>
                    <input
                      type="text"
                      placeholder="e.g. HDFC0001234"
                      value={formData.bankIfsc}
                      onChange={(e) => setFormData({ ...formData, bankIfsc: e.target.value.toUpperCase() })}
                      className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20 font-mono uppercase"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">
                      PAN Number {modalMode === "revise" ? "(Leave blank to keep existing)" : ""}
                    </label>
                    <input
                      type="text"
                      placeholder={modalMode === "revise" ? "•••• " + (currentStructure?.panLast4 || "") : "e.g. ABCDE1234F"}
                      value={formData.panNumber}
                      onChange={(e) => setFormData({ ...formData, panNumber: e.target.value.toUpperCase() })}
                      className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20 font-mono uppercase"
                    />
                  </div>
                </div>
              </div>

              {/* Revision Audit Note */}
              <div className="pt-2 border-t border-border/40">
                <label className="block text-xs font-medium text-foreground mb-1">
                  Revision Reason / Audit Note {modalMode === "revise" && <span className="text-red-500">*</span>}
                </label>
                <textarea
                  rows={2}
                  required={modalMode === "revise"}
                  placeholder={
                    modalMode === "revise"
                      ? "Explain the reason for this compensation revision (e.g. Annual performance increment, promotion)..."
                      : "Optional notes regarding initial package..."
                  }
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full text-xs px-3 py-2 bg-background border border-border/60 rounded-lg outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              {/* Submit Buttons */}
              <div className="flex justify-end gap-3 pt-3 border-t border-border/40">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={closeModal}
                  className="px-4 py-2 text-xs font-medium text-muted-foreground hover:text-foreground rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold rounded-lg bg-[#091329] hover:bg-[#162850] text-white shadow-xs transition-colors disabled:opacity-50"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{modalMode === "setup" ? "Save Initial Structure" : "Commit Salary Revision"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
