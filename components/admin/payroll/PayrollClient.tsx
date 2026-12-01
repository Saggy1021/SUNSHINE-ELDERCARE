"use client";

import React, { useState } from "react";
import { Banknote, BarChart3, Calculator, FileText, LayoutDashboard, Users } from "lucide-react";
import {
  getPayrollBootstrapAction,
  getPayrollPeriodDetailsAction,
} from "@/app/actions/payroll";
import { PayrollOverviewTab } from "./PayrollOverviewTab";
import { SalarySetupTab } from "./SalarySetupTab";
import { PayrollPrepareTab } from "./PayrollPrepareTab";
import { PayslipsTab } from "./PayslipsTab";
import { SalaryPaymentsTab } from "./SalaryPaymentsTab";
import { PayrollReportsTab } from "./PayrollReportsTab";

type PayrollTabKey = "overview" | "salaries" | "prepare" | "payslips" | "payments" | "reports";

interface PayrollClientProps {
  initialData: {
    policy: any;
    holidays: any[];
    employees: any[];
    periods: any[];
    reports: any;
    selectedPeriod: any | null;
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
  };
}

export function PayrollClient({ initialData, permissions }: PayrollClientProps) {
  const [activeTab, setActiveTab] = useState<PayrollTabKey>("overview");
  const [policy, setPolicy] = useState(initialData.policy);
  const [holidays, setHolidays] = useState(initialData.holidays);
  const [employees, setEmployees] = useState(initialData.employees);
  const [periods, setPeriods] = useState(initialData.periods);
  const [reports, setReports] = useState(initialData.reports);
  const [selectedPeriod, setSelectedPeriod] = useState<any | null>(initialData.selectedPeriod);

  const handleRefreshAll = async (periodIdOverride?: string) => {
    const boot = await getPayrollBootstrapAction();
    if (boot.success) {
      setPolicy(boot.data.policy);
      setHolidays(boot.data.holidays);
      setEmployees(boot.data.employees);
      setPeriods(boot.data.periods);
      setReports(boot.data.reports);

      const targetId = periodIdOverride || selectedPeriod?.id || boot.data.periods[0]?.id;
      if (targetId) {
        const detail = await getPayrollPeriodDetailsAction(targetId);
        if (detail.success) {
          setSelectedPeriod(detail.period);
        }
      }
    }
  };

  const handleSelectPeriod = async (periodId: string, jumpToPrepare = false) => {
    const detail = await getPayrollPeriodDetailsAction(periodId);
    if (detail.success) {
      setSelectedPeriod(detail.period);
      if (jumpToPrepare) setActiveTab("prepare");
    }
  };

  const tabs: Array<{ key: PayrollTabKey; label: string; icon: React.ReactNode }> = [
    { key: "overview", label: "Overview & Policy", icon: <LayoutDashboard className="h-4 w-4" /> },
    { key: "salaries", label: "Salary Setup", icon: <Users className="h-4 w-4" /> },
    { key: "prepare", label: "Prepare & Approve", icon: <Calculator className="h-4 w-4" /> },
    { key: "payslips", label: "Payslips & Emails", icon: <FileText className="h-4 w-4" /> },
    { key: "payments", label: "Salary Payments", icon: <Banknote className="h-4 w-4" /> },
    ...(permissions.canViewReports || permissions.isOwner
      ? [{ key: "reports" as PayrollTabKey, label: "Reports & Logs", icon: <BarChart3 className="h-4 w-4" /> }]
      : []),
  ];

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
      <div className="border-b border-slate-200 overflow-x-auto">
        <nav className="flex gap-1 min-w-max">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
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

      {activeTab === "overview" && (
        <PayrollOverviewTab
          policy={policy}
          holidays={holidays}
          employees={employees}
          periods={periods}
          canConfigureSalary={permissions.canConfigureSalary || permissions.isOwner}
          onRefresh={() => handleRefreshAll()}
          onSelectPeriod={(id) => handleSelectPeriod(id, true)}
          onGoToTab={(tab) => setActiveTab(tab)}
        />
      )}

      {activeTab === "salaries" && (
        <SalarySetupTab
          employees={employees}
          canConfigureSalary={permissions.canConfigureSalary || permissions.isOwner}
          onRefresh={() => handleRefreshAll()}
        />
      )}

      {activeTab === "prepare" && (
        <PayrollPrepareTab
          periods={periods}
          selectedPeriod={selectedPeriod}
          canPrepare={permissions.canPrepare || permissions.isOwner}
          canApprove={permissions.canApprove || permissions.isOwner}
          onSelectPeriod={(id) => handleSelectPeriod(id, false)}
          onRefresh={handleRefreshAll}
          onGoToPayslips={() => setActiveTab("payslips")}
        />
      )}

      {activeTab === "payslips" && (
        <PayslipsTab
          selectedPeriod={selectedPeriod}
          canGeneratePayslip={permissions.canGeneratePayslip || permissions.isOwner}
          canEmail={permissions.canEmail || permissions.isOwner}
          onRefresh={handleRefreshAll}
        />
      )}

      {activeTab === "payments" && (
        <SalaryPaymentsTab
          selectedPeriod={selectedPeriod}
          canRecordPayment={permissions.canRecordPayment || permissions.isOwner}
          onRefresh={handleRefreshAll}
        />
      )}

      {activeTab === "reports" && (
        <PayrollReportsTab reports={reports} employees={employees} />
      )}
    </div>
  );
}
