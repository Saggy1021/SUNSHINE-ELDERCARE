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
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] dark:text-white">
            Salary Structures & Compensation
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage employee remuneration packages, banking coordinates, and compensation revisions.
          </p>
        </div>
      </div>

      {/* Summary KPI Badges */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-card p-4 rounded-xl border border-border/60 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Total Staff</p>
            <p className="text-2xl font-bold text-foreground mt-1">{initialCounts.total}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300">
            <UserCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-card p-4 rounded-xl border border-border/60 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Configured</p>
            <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{initialCounts.configured}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-card p-4 rounded-xl border border-border/60 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Pending Compensation Setup</p>
            <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{initialCounts.pendingSetup}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-amber-50 dark:bg-amber-950/40 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Search and Filter Tabs */}
      <div className="bg-card rounded-xl border border-border/60 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-border/40 bg-muted/20 flex flex-col sm:flex-row gap-4 items-stretch sm:items-center justify-between">
          {/* Tabs */}
          <div className="flex gap-1.5 p-1 bg-muted/40 rounded-lg border border-border/40 self-start sm:self-auto">
            <button
              onClick={() => setActiveTab("all")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === "all"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              All ({initialCounts.total})
            </button>
            <button
              onClick={() => setActiveTab("configured")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === "configured"
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Configured ({initialCounts.configured})
            </button>
            <button
              onClick={() => setActiveTab("pending_setup")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
                activeTab === "pending_setup"
                  ? "bg-background text-amber-600 dark:text-amber-400 shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Pending Setup ({initialCounts.pendingSetup})
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              placeholder="Search staff by name, ID, role..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-background border border-border/60 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted/30 text-muted-foreground font-semibold uppercase tracking-wider border-b border-border/40">
              <tr>
                <th className="px-5 py-3.5">Employee</th>
                <th className="px-5 py-3.5">Designation</th>
                <th className="px-5 py-3.5">Base Monthly Pay</th>
                <th className="px-5 py-3.5">Effective Since</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">
                    No employees matching the selected criteria.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-muted/10 transition-colors">
                    <td className="px-5 py-4">
                      <div className="font-semibold text-foreground">
                        {emp.firstName} {emp.lastName}
                      </div>
                      <div className="text-muted-foreground font-mono text-[11px] mt-0.5">
                        {emp.employeeId}
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <span className="font-medium text-foreground">{emp.designation}</span>
                    </td>

                    <td className="px-5 py-4">
                      {emp.hasStructure ? (
                        emp.canViewCompensation ? (
                          <div>
                            <span className="font-semibold text-foreground font-mono">
                              {formatCurrency(emp.baseSalary)}
                            </span>
                            {emp.bankAccountLast4 && (
                              <span className="text-[11px] text-muted-foreground block font-mono">
                                A/C: ••••{emp.bankAccountLast4}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground italic flex items-center gap-1">
                            <ShieldAlert className="h-3 w-3" /> Restricted
                          </span>
                        )
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      {emp.effectiveFrom ? (
                        <span className="text-muted-foreground font-mono">{emp.effectiveFrom}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>

                    <td className="px-5 py-4">
                      {emp.hasStructure ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                          <CheckCircle2 className="h-3 w-3" /> Active Structure
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
                          <Clock className="h-3 w-3" /> Pending Setup
                        </span>
                      )}
                    </td>

                    <td className="px-5 py-4 text-right">
                      <Link
                        href={`/admin/payroll/salaries/${emp.id}`}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          emp.hasStructure
                            ? "bg-muted/50 hover:bg-muted text-foreground"
                            : "bg-[#091329] hover:bg-[#162850] text-white shadow-xs"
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
