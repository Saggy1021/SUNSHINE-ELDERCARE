import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/utils";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { PayrollService } from "@/lib/services/payroll/payroll-service";
import { DesignationSalaryService } from "@/lib/services/payroll/designation-service";
import { getCurrentISTMonthYear } from "@/lib/services/payroll/attendance-integration";
import { PayrollClient } from "@/components/admin/payroll/PayrollClient";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const metadata = {
  title: "Payroll & Payslips - Sunshine Eldercare",
};

export default async function AdminPayrollPage() {
  const user = await requireAuth();
  const isOwner = user.email === "info.sunshineeldercare@gmail.com";

  let canView = isOwner;
  let canConfigureSalary = isOwner;
  let canPrepare = isOwner;
  let canApprove = isOwner;
  let canGeneratePayslip = isOwner;
  let canEmail = isOwner;
  let canRecordPayment = isOwner;
  let canViewReports = isOwner;
  let canEditEmployee = isOwner;

  if (!isOwner) {
    const perms = await AuthorizationService.getUserPermissions(user.id);
    canView = perms.has(PERMISSIONS.PAYROLL_VIEW);
    canConfigureSalary = perms.has(PERMISSIONS.PAYROLL_CONFIGURE_SALARY);
    canPrepare = perms.has(PERMISSIONS.PAYROLL_PREPARE);
    canApprove = perms.has(PERMISSIONS.PAYROLL_APPROVE);
    canGeneratePayslip = perms.has(PERMISSIONS.PAYROLL_GENERATE_PAYSLIP);
    canEmail = perms.has(PERMISSIONS.PAYROLL_EMAIL);
    canRecordPayment = perms.has(PERMISSIONS.PAYROLL_PAYMENT_RECORD);
    canViewReports = perms.has(PERMISSIONS.PAYROLL_REPORTS);
    canEditEmployee = perms.has(PERMISSIONS.EMPLOYEE_EDIT);
  }

  if (!canView && !isOwner) {
    redirect("/admin");
  }

  const [policy, holidays, designationSalaries, employees, periods, recentEmailLogs] = await Promise.all([
    PayrollService.getOrCreatePolicy(),
    PayrollService.listHolidays(),
    DesignationSalaryService.listDesignationSalaries(),
    PayrollService.listEmployeesWithSalaryStructures(),
    PayrollService.listPayrollPeriods(),
    PayrollService.getRecentEmailLogs(40),
  ]);

  const currentIST = getCurrentISTMonthYear();
  const defaultPeriod = periods.find((p: any) => p.monthKey === currentIST.monthKey) || null;
  const selectedPeriod = defaultPeriod?.id
    ? await PayrollService.getPayrollPeriodDetails(defaultPeriod.id, {
        policy,
        holidays,
        activeEmployees: employees,
      })
    : null;
  const reports = { recentEmailLogs };

  return (
    <div className="space-y-6">
      <div className="pb-2 border-b border-primary/10">
        <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">
          Payroll &amp; Payslips
        </h1>
        <p className="text-sm text-foreground/60 mt-1">
          Configure designation reference salaries and individual monthly salaries, prepare &amp;
          approve monthly payroll, generate or email PDF payslips, and record salary disbursements.
        </p>
      </div>

      <PayrollClient
        initialData={{
          policy,
          holidays,
          designationSalaries,
          employees,
          periods,
          reports,
          selectedPeriod,
          currentIST,
        }}
        permissions={{
          isOwner,
          canConfigureSalary,
          canPrepare,
          canApprove,
          canGeneratePayslip,
          canEmail,
          canRecordPayment,
          canViewReports,
          canEditEmployee,
        }}
      />
    </div>
  );
}
