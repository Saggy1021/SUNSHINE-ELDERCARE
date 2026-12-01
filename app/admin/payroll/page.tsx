import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/utils";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { PayrollService } from "@/lib/services/payroll/payroll-service";
import { PayrollClient } from "@/components/admin/payroll/PayrollClient";

export const dynamic = "force-dynamic";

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
  }

  if (!canView && !isOwner) {
    redirect("/admin");
  }

  const [policy, holidays, employees, periods, reports] = await Promise.all([
    PayrollService.getOrCreatePolicy(),
    PayrollService.listHolidays(),
    PayrollService.listEmployeesWithSalaryStructures(),
    PayrollService.listPayrollPeriods(),
    PayrollService.getReportsOverview(),
  ]);

  const selectedPeriod = periods[0]?.id
    ? await PayrollService.getPayrollPeriodDetails(periods[0].id)
    : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#091329]">
          Payroll &amp; Payslips
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Configure monthly fixed salaries, integrate attendance &amp; leave, approve payroll cycles,
          generate official PDF payslips, email slips, and track manual salary disbursements.
        </p>
      </div>

      <PayrollClient
        initialData={{
          policy,
          holidays,
          employees,
          periods,
          reports,
          selectedPeriod,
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
        }}
      />
    </div>
  );
}
