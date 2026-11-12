"use client"

import { useState, useMemo } from "react"
import Link from "next/link"
import { Search, ShieldAlert, CheckCircle2, Clock, ArrowRight, UserCheck, AlertTriangle } from "lucide-react"
import type { SalaryStructureListItem } from "@/app/actions/payroll-salary"

interface SalariesClientProps {
  initialEmployees: SalaryStructureListItem[]
  initialCounts: {
    total: number
    configured: number
    pendingSetup: number
  }
}

export function SalariesClient({ initialEmployees, initialCounts }: SalariesClientProps) {
  const [search, setSearch] = useState("")
  const [activeTab, setActiveTab] = useState<"all" | "configured" | "pending_setup">("all")

  const filteredEmployees = useMemo(() => {
    return initialEmployees.filter((emp) => {
      // Tab filter
      if (activeTab === "configured" && !emp.hasStructure) return false
      if (activeTab === "pending_setup" && emp.hasStructure) return false

      // Search filter
      if (!search.trim()) return true
      const q = search.toLowerCase().trim()
      return (
        emp.firstName.toLowerCase().includes(q) ||
        emp.lastName.toLowerCase().includes(q) ||
        emp.employeeId.toLowerCase().includes(q) ||
        emp.designation.toLowerCase().includes(q)
      )
    })
  }, [initialEmployees, activeTab, search])

  const formatCurrency = (val: number | null) => {
    if (val === null) return "—"
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(val)
  }

  return (
    <div className="space-y-6">
      {/* Header and Summary Cards */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-primary">
            Salary Structures & Compensation
          </h1>
          <p className="text-sm text-foreground/60 mt-1">
            Manage employee remuneration packages, banking coordinates, and compensation revisions.
          </p>
        </div>
      </div>

      {/* Summary KPI Badges */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-card p-5 rounded-md border-2 border-primary/20 shadow-[3px_3px_0_#162850] flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-foreground/60 uppercase tracking-wider">Total Staff</p>
            <p className="text-3xl font-bold font-mono tabular-nums text-primary mt-1">{initialCounts.total}</p>
          </div>
          <div className="h-10 w-10 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
            <UserCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-card p-5 rounded-md border-2 border-primary/20 shadow-[3px_3px_0_#162850] flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-foreground/60 uppercase tracking-wider">Configured</p>
            <p className="text-3xl font-bold font-mono tabular-nums text-emerald-800 mt-1">{initialCounts.configured}</p>
          </div>
          <div className="h-10 w-10 rounded-md bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-card p-5 rounded-md border-2 border-primary/20 shadow-[3px_3px_0_#162850] flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-foreground/60 uppercase tracking-wider">Pending Setup</p>
            <p className="text-3xl font-bold font-mono tabular-nums text-amber-800 mt-1">{initialCounts.pendingSetup}</p>
          </div>
          <div className="h-10 w-10 rounded-md bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
            <AlertTriangle className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Search and Filter Tabs */}
      <div className="bg-card rounded-md border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
        <div className="p-4 border-b-2 border-primary/10 bg-primary/5 flex flex-col sm:flex-row gap-4 items-stretch sm:items-center justify-between">
          {/* Tabs */}
          <div className="flex gap-1.5 p-1 bg-background rounded-md border border-primary/20 self-start sm:self-auto">
            <button
              onClick={() => setActiveTab("all")}
              className={`px-3 py-1.5 rounded-xs text-xs font-bold transition-colors ${
                activeTab === "all"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-foreground/70 hover:text-primary"
              }`}
            >
              All ({initialCounts.total})
            </button>
            <button
              onClick={() => setActiveTab("configured")}
              className={`px-3 py-1.5 rounded-xs text-xs font-bold transition-colors ${
                activeTab === "configured"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-foreground/70 hover:text-primary"
              }`}
            >
              Configured ({initialCounts.configured})
            </button>
            <button
              onClick={() => setActiveTab("pending_setup")}
              className={`px-3 py-1.5 rounded-xs text-xs font-bold transition-colors flex items-center gap-1.5 ${
                activeTab === "pending_setup"
                  ? "bg-amber-100 text-amber-900 border border-amber-300 shadow-xs"
                  : "text-foreground/70 hover:text-primary"
              }`}
            >
              Pending Setup ({initialCounts.pendingSetup})
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-foreground/50 pointer-events-none" />
            <input
              type="text"
              placeholder="Search staff by name, ID, role..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs bg-background border-2 border-primary/20 rounded-md focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold text-foreground font-sans"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-primary/5 text-primary font-bold uppercase tracking-wider border-b-2 border-primary/15">
              <tr>
                <th className="px-5 py-3.5">Employee</th>
                <th className="px-5 py-3.5">Designation</th>
                <th className="px-5 py-3.5">Base Monthly Pay</th>
                <th className="px-5 py-3.5">Effective Since</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-primary/10">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-foreground/60">
                    No employees matching the selected criteria.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-primary/5 transition-colors">
                    <td className="px-5 py-4">
                      <div className="font-semibold text-primary">
                        {emp.firstName} {emp.lastName}
                      </div>
                      <div className="text-foreground/60 font-mono text-[11px] mt-0.5">
                        {emp.employeeId}
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <span className="font-medium text-foreground/85">{emp.designation}</span>
                    </td>

                    <td className="px-5 py-4">
                      {emp.hasStructure ? (
                        emp.canViewCompensation ? (
                          <div>
                            <span className="font-bold text-primary font-mono tabular-nums text-sm">
                              {formatCurrency(emp.baseSalary)}
                            </span>
                            {emp.bankAccountLast4 && (
                              <span className="text-[11px] text-foreground/60 block font-mono">
                                A/C: ••••{emp.bankAccountLast4}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-foreground/50 italic flex items-center gap-1">
                            <ShieldAlert className="h-3 w-3 text-gold" /> Restricted
                          </span>
                        )
                      ) : (
                        <span className="text-foreground/40 font-mono">—</span>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      {emp.effectiveFrom ? (
                        <span className="text-foreground/70 font-mono">{emp.effectiveFrom}</span>
                      ) : (
                        <span className="text-foreground/40 font-mono">—</span>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      {emp.hasStructure ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xs text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> Active Structure
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xs text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
                          <Clock className="h-3 w-3" /> Pending Setup
                        </span>
                      )}
                    </td>

                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`/admin/payroll/salaries/${emp.id}`}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all duration-150 ${
                          emp.hasStructure
                            ? "bg-card hover:bg-primary/5 text-primary border border-primary/20 shadow-2xs"
                            : "bg-primary hover:bg-primary/90 text-primary-foreground shadow-[2px_2px_0_#B08A4A]"
                        }`}
                      >
                        {emp.hasStructure ? "View Details" : "Setup Salary"}
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
