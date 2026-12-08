"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Briefcase, Calculator, FileText, Users } from "lucide-react";
import {
  getPayrollBootstrapAction,
  getPayrollPeriodDetailsAction,
} from "@/app/actions/payroll";
import { DesignationSalaryTab } from "./DesignationSalaryTab";
import { SalarySetupTab } from "./SalarySetupTab";
import { PayrollPrepareTab } from "./PayrollPrepareTab";
import { PayslipsPaymentsTab } from "./PayslipsPaymentsTab";

type PayrollTabKey = "designation" | "salaries" | "prepare" | "payslips_payments";

interface PayrollClientProps {
  initialData: {
    policy: any;
    holidays: any[];
    designationSalaries: any[];
    employees: any[];
    periods: any[];
    reports: any;
    selectedPeriod: any | null;
    currentIST?: {
      year: number;
      month: number;
      monthKey: string;
      periodLabel: string;
    };
  };
  permissions: {
    isOwner: boolean;
    canConfigureSalary: boolean;
    canPrepare: boolean;
    canApprove: boolean;
    canGeneratePayslip: boolean;
    canEmail: boolean;
    canRecordPayment: boolean;
    canViewReports: boolean;
    canEditEmployee: boolean;
  };
}

export function PayrollClient({ initialData, permissions }: PayrollClientProps) {
  const [activeTab, setActiveTab] = useState<PayrollTabKey>("designation");
  const [policy, setPolicy] = useState(initialData.policy);
  const [holidays, setHolidays] = useState(initialData.holidays);
  const [designationSalaries, setDesignationSalaries] = useState(initialData.designationSalaries);
  const [employees, setEmployees] = useState(initialData.employees);
  const [periods, setPeriods] = useState(initialData.periods);
  const [reports, setReports] = useState(initialData.reports);
  const [selectedPeriod, setSelectedPeriod] = useState<any | null>(initialData.selectedPeriod);
  const [currentIST, setCurrentIST] = useState(initialData.currentIST);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const refreshInFlightRef = useRef<Map<string, Promise<void>>>(new Map());
  const selectSeqRef = useRef(0);
  const selectInFlightRef = useRef<Map<string, Promise<void>>>(new Map());

  const runReadWithBackoff = async <T extends { success: boolean; code?: string; retryAfterSeconds?: number; error?: string }>(
    fn: () => Promise<T>,
    maxAttempts = 3
  ): Promise<T> => {
    let attempt = 0;
    while (true) {
      const res = await fn();
      attempt++;
      const isRateLimited =
        !res?.success &&
        (res?.code === "RATE_LIMIT" || /too many requests|rate limit/i.test(res?.error || ""));
      if (!isRateLimited || attempt >= maxAttempts) {
        return res;
      }
      const delayMs = Math.min(2000, Math.max(400, 400 * Math.pow(2, attempt - 1)));
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  };

  useEffect(() => {
    setPolicy(initialData.policy);
    setHolidays(initialData.holidays);
    setDesignationSalaries(initialData.designationSalaries);
    setEmployees(initialData.employees);
    setPeriods(initialData.periods);
    setReports(initialData.reports);
    setSelectedPeriod(initialData.selectedPeriod);
    if (initialData.currentIST) setCurrentIST(initialData.currentIST);
  }, [initialData]);

  const handleRefreshAll = async (periodIdOverride?: string | null): Promise<void> => {
    const targetId =
      periodIdOverride !== undefined ? periodIdOverride : selectedPeriod?.id || undefined;
    const dedupeKey = targetId ?? "__default__";
    const existing = refreshInFlightRef.current.get(dedupeKey);
    if (existing) {
      return existing;
    }

    const reqPromise = (async () => {
      setRefreshError(null);
      try {
        const boot = await runReadWithBackoff(() => getPayrollBootstrapAction(targetId));
        if (!boot || !boot.success) {
          const msg = boot?.error || "Failed to refresh payroll data.";
          setRefreshError(msg);
          throw new Error(msg);
        }
        setPolicy(boot.data.policy);
        setHolidays(boot.data.holidays);
        setDesignationSalaries(boot.data.designationSalaries);
        setEmployees(boot.data.employees);
        setPeriods(boot.data.periods);
        setReports(boot.data.reports);
        setSelectedPeriod(boot.data.selectedPeriod || null);
        if (boot.data.currentIST) setCurrentIST(boot.data.currentIST);
      } catch (err: any) {
        const msg = err?.message || "Failed to refresh payroll data from server.";
        setRefreshError(msg);
        throw new Error(msg);
      } finally {
        refreshInFlightRef.current.delete(dedupeKey);
      }
    })();

    refreshInFlightRef.current.set(dedupeKey, reqPromise);
    return reqPromise;
  };

  const handleSelectPeriod = async (periodId: string | null) => {
    setRefreshError(null);
    if (!periodId) {
      selectSeqRef.current++;
      setSelectedPeriod(null);
      return;
    }
    if (selectedPeriod?.id === periodId) {
      return;
    }
    const existing = selectInFlightRef.current.get(periodId);
    if (existing) {
      return existing;
    }

    const seq = ++selectSeqRef.current;
    const reqPromise = (async () => {
      try {
        const detail = await runReadWithBackoff(() => getPayrollPeriodDetailsAction(periodId));
        if (seq !== selectSeqRef.current) return;
        if (detail.success) {
          setSelectedPeriod(detail.period);
        } else {
          setRefreshError(detail.error || "Failed to load selected period.");
        }
      } catch (err: any) {
        if (seq === selectSeqRef.current) {
          setRefreshError(err?.message || "Failed to load selected period.");
        }
      } finally {
        selectInFlightRef.current.delete(periodId);
      }
    })();

    selectInFlightRef.current.set(periodId, reqPromise);
    return reqPromise;
  };

  const handleTabChange = (tabKey: PayrollTabKey) => {
    setActiveTab(tabKey);
    if (tabKey === "payslips_payments" && !selectedPeriod && periods.length > 0) {
      void handleSelectPeriod(periods[0].id);
    }
  };

  const tabs: Array<{ key: PayrollTabKey; label: string; icon: React.ReactNode }> = [
    { key: "designation", label: "Designation Salary", icon: <Briefcase className="h-4 w-4" /> },
    { key: "salaries", label: "Salary Setup", icon: <Users className="h-4 w-4" /> },
    { key: "prepare", label: "Prepare & Approve", icon: <Calculator className="h-4 w-4" /> },
    {
      key: "payslips_payments",
      label: "Payslips, Emails & Salary Payments",
      icon: <FileText className="h-4 w-4" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Four Main Navigation Sections */}
      <div className="border-b border-slate-200 overflow-x-auto">
        <nav className="flex gap-1 min-w-max">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleTabChange(tab.key)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                  active
                    ? "border-[#091329] text-[#091329] bg-slate-50/80"
                    : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50/40"
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {refreshError && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{refreshError}</span>
        </div>
      )}

      {activeTab === "designation" && (
        <DesignationSalaryTab
          designationSalaries={designationSalaries}
          canConfigureSalary={permissions.canConfigureSalary || permissions.isOwner}
          onRefresh={() => handleRefreshAll()}
        />
      )}

      {activeTab === "salaries" && (
        <SalarySetupTab
          employees={employees}
          designationSalaries={designationSalaries}
          policy={policy}
          holidays={holidays}
          canConfigureSalary={permissions.canConfigureSalary || permissions.isOwner}
          canEditEmployee={permissions.canEditEmployee || permissions.isOwner}
          onRefresh={() => handleRefreshAll()}
        />
      )}

      {activeTab === "prepare" && (
        <PayrollPrepareTab
          periods={periods}
          selectedPeriod={selectedPeriod}
          employees={employees}
          policy={policy}
          currentIST={currentIST}
          canPrepare={permissions.canPrepare || permissions.isOwner}
          canApprove={permissions.canApprove || permissions.isOwner}
          onSelectPeriod={handleSelectPeriod}
          onRefresh={handleRefreshAll}
          onGoToPayslips={() => handleTabChange("payslips_payments")}
        />
      )}

      {activeTab === "payslips_payments" && (
        <PayslipsPaymentsTab
          periods={periods}
          selectedPeriod={selectedPeriod}
          reports={reports}
          canGeneratePayslip={permissions.canGeneratePayslip || permissions.isOwner}
          canEmail={permissions.canEmail || permissions.isOwner}
          canRecordPayment={permissions.canRecordPayment || permissions.isOwner}
          onSelectPeriod={handleSelectPeriod}
          onRefresh={handleRefreshAll}
        />
      )}
    </div>
  );
}
