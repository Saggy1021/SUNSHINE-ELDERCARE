"use server";

import { auth } from "@/auth";
import { AuthorizationService } from "@/lib/services/authorization";
import { RateLimitError, RateLimitService } from "@/lib/services/rate-limit";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { PayrollService } from "@/lib/services/payroll/payroll-service";
import {
  DesignationSalaryInput,
  DesignationSalaryService,
} from "@/lib/services/payroll/designation-service";
import {
  AdjustmentCategory,
  AdjustmentType,
  LwpDeductionBasis,
} from "@/lib/services/payroll/types";
import { getCurrentISTMonthYear } from "@/lib/services/payroll/attendance-integration";
import { db } from "@/lib/db";
import { parseCalendarDateToUTC } from "@/lib/utils/calendar-date";

async function requirePayrollPermission(
  permission: string,
  options?: { readOnly?: boolean }
) {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized access.");
  }
  const category = options?.readOnly ? "ADMINISTRATIVE_READ" : "ADMINISTRATIVE";
  await RateLimitService.checkLimit(category, `user:${session.user.id}`);
  await AuthorizationService.require(session.user.id, permission, session.user.email);
  return { userId: session.user.id, email: session.user.email || "" };
}

function wrapActionError(error: any, fallback: string) {
  if (error instanceof RateLimitError || error?.name === "RateLimitError") {
    const retryAfter = Number(error?.retryAfterSeconds) || 5;
    return {
      success: false as const,
      code: "RATE_LIMIT" as const,
      retryAfterSeconds: retryAfter,
      error: `Rate limit reached for rapid requests. Please wait ${retryAfter}s and try again.`,
    };
  }
  return {
    success: false as const,
    error: error?.message || fallback,
  };
}

export async function getPayrollBootstrapAction(selectedPeriodId?: string | null) {
  try {
    await requirePayrollPermission(PERMISSIONS.PAYROLL_VIEW, { readOnly: true });
    const [policy, holidays, designationSalaries, employees, periods, recentEmailLogs] =
      await Promise.all([
        PayrollService.getOrCreatePolicy(),
        PayrollService.listHolidays(),
        DesignationSalaryService.listDesignationSalaries(),
        PayrollService.listEmployeesWithSalaryStructures(),
        PayrollService.listPayrollPeriods(),
        PayrollService.getRecentEmailLogs(40),
      ]);

    const currentIST = getCurrentISTMonthYear();
    const targetPeriodId =
      selectedPeriodId === null
        ? undefined
        : selectedPeriodId && periods.some((p: any) => p.id === selectedPeriodId)
        ? selectedPeriodId
        : periods.find((p: any) => p.monthKey === currentIST.monthKey)?.id;

    const selectedPeriod = targetPeriodId
      ? await PayrollService.getPayrollPeriodDetails(targetPeriodId, {
          policy,
          holidays,
          activeEmployees: employees,
        })
      : null;

    return {
      success: true as const,
      data: {
        policy,
        holidays,
        designationSalaries,
        employees,
        periods,
        reports: { recentEmailLogs },
        selectedPeriod,
        currentIST,
      },
    };
  } catch (error: any) {
    return wrapActionError(error, "Failed to load payroll data.");
  }
}

export async function saveDesignationSalaryAction(input: DesignationSalaryInput) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_CONFIGURE_SALARY);
    const saved = await DesignationSalaryService.saveDesignationSalary(input, actor);
    return { success: true as const, designationSalary: saved };
  } catch (error: any) {
    return wrapActionError(error, "Failed to save designation salary.");
  }
}

export async function updatePayrollPolicyAction(input: {
  companyName?: string;
  companyLegalName?: string;
  companyAddress?: string;
  contactEmail?: string;
  senderEmail?: string;
  weeklyOffDays?: number[];
  lwpDeductionBasis?: LwpDeductionBasis;
  attendanceTrackingEnabled?: boolean;
  attendanceTrackingStartDateKey?: string;
  leaveTrackingEnabled?: boolean;
  defaultClPerYear?: number;
  defaultSlPerYear?: number;
  defaultElPerYear?: number;
  defaultPayslipNote?: string | null;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_CONFIGURE_SALARY);
    const policy = await PayrollService.updatePolicy(input, actor);
    return { success: true as const, policy };
  } catch (error: any) {
    return wrapActionError(error, "Failed to update payroll policy.");
  }
}

export async function upsertPayrollHolidayAction(input: {
  dateKey: string;
  name: string;
  isPaid?: boolean;
  notes?: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_CONFIGURE_SALARY);
    const holiday = await PayrollService.upsertHoliday(input, actor);
    return { success: true as const, holiday };
  } catch (error: any) {
    return wrapActionError(error, "Failed to save holiday.");
  }
}

export async function deletePayrollHolidayAction(holidayId: string) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_CONFIGURE_SALARY);
    await PayrollService.deleteHoliday(holidayId, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to delete holiday.");
  }
}

/**
 * Updates the canonical Employee.joiningDate on Employee Management directly
 * when an employee record lacks a joining date. Strictly gated on EMPLOYEE_EDIT.
 */
export async function updateEmployeeJoiningDateFromPayrollAction(input: {
  employeeId: string;
  joiningDate: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.EMPLOYEE_EDIT);
    const jdStr = (input.joiningDate || "").trim();
    if (!jdStr) {
      throw new Error("Please select a valid Joining Date.");
    }
    const parsed = parseCalendarDateToUTC(jdStr);
    if (!parsed) {
      throw new Error("Invalid Joining Date format.");
    }

    const updated = await db.$transaction(async (tx) => {
      const emp = await tx.employee.update({
        where: { id: input.employeeId },
        data: { joiningDate: parsed },
        select: { id: true, employeeId: true, joiningDate: true },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          action: "EMPLOYEE_UPDATED",
          entityType: "Employee",
          entityId: input.employeeId,
          metadata: {
            employeeId: emp.employeeId,
            updatedFields: ["joiningDate"],
            joiningDate: emp.joiningDate ? emp.joiningDate.toISOString() : null,
            source: "payroll_joining_date_update",
          },
        },
      });

      return emp;
    });

    return {
      success: true as const,
      employee: {
        id: updated.id,
        employeeId: updated.employeeId,
        joiningDate: updated.joiningDate ? updated.joiningDate.toISOString() : null,
      },
    };
  } catch (error: any) {
    return wrapActionError(error, "Failed to update employee joining date.");
  }
}

export async function saveEmployeeSalaryStructureAction(input: {
  employeeId: string;
  department?: string | null;
  bankName?: string | null;
  accountHolderName?: string | null;
  accountNumber?: string | null;
  ifscCode?: string | null;
  upiId?: string | null;
  panNumber?: string | null;
  uanNumber?: string | null;
  aadhaarNumber?: string | null;
  epfNumber?: string | null;
  esicNumber?: string | null;
  paymentPreference?: string;
  basicSalary: number;
  hra?: number;
  conveyanceAllowance?: number;
  mobileAllowance?: number;
  raincoatAllowance?: number;
  medicalAllowance?: number;
  specialAllowance?: number;
  otherAllowance?: number;
  pfApplicable?: boolean;
  pfEmployeeAmount?: number;
  pfEmployerAmount?: number;
  esiApplicable?: boolean;
  esiEmployeeAmount?: number;
  esiEmployerAmount?: number;
  ptApplicable?: boolean;
  ptAmount?: number;
  tdsApplicable?: boolean;
  tdsAmount?: number;
  paidLeaveQuotaAnnual?: number;
  effectiveFrom?: string;
  revisionReason?: string;
  isActive?: boolean;
  notes?: string | null;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_CONFIGURE_SALARY);
    await PayrollService.saveEmployeeSalaryStructure(input, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to save employee salary structure.");
  }
}

export async function prepareOrRefreshPayrollPeriodAction(year: number, month: number) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    const period = await PayrollService.prepareOrRefreshPayrollPeriod({ year, month }, actor);
    return { success: true as const, period };
  } catch (error: any) {
    return wrapActionError(error, "Failed to prepare monthly payroll.");
  }
}

export async function getPayrollPeriodDetailsAction(periodId: string) {
  try {
    await requirePayrollPermission(PERMISSIONS.PAYROLL_VIEW, { readOnly: true });
    const period = await PayrollService.getPayrollPeriodDetails(periodId);
    if (!period) {
      return { success: false as const, error: "Payroll period not found." };
    }
    return { success: true as const, period };
  } catch (error: any) {
    return wrapActionError(error, "Failed to load payroll period details.");
  }
}

export async function reviewEntryAttendanceAction(input: {
  payrollEntryId: string;
  reviewedUnapprovedDeductDays: number;
  attendanceReviewNotes?: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    await PayrollService.reviewEntryAttendance(input, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to update attendance review.");
  }
}

export async function updatePayrollEntryPaidDaysAction(input: {
  payrollEntryId: string;
  paidDays: number;
  reason: string;
  resetToDefault?: boolean;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    const parsedPaidDays = Number(input.paidDays);
    if (!input.resetToDefault && (!Number.isFinite(parsedPaidDays) || input.paidDays === null || input.paidDays === undefined)) {
      return { success: false as const, error: "Paid Days must be a valid numeric value." };
    }
    const result = await PayrollService.updateEntryPaidDays(
      {
        payrollEntryId: input.payrollEntryId,
        paidDays: parsedPaidDays,
        reason: input.reason,
        resetToDefault: Boolean(input.resetToDefault),
      },
      actor
    );
    return {
      success: true as const,
      paidDays: result.paidDays,
      paidDaysManualOverride: result.paidDaysManualOverride,
      netPay: result.netPay,
    };
  } catch (error: any) {
    return wrapActionError(error, "Failed to update Paid Days.");
  }
}

export async function voidAndRegeneratePaidDaysAction(input: {
  payrollEntryId: string;
  paidDays?: number;
  reason: string;
  resetToDefault?: boolean;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_APPROVE);
    if (
      !input.resetToDefault &&
      input.paidDays !== undefined &&
      (!Number.isFinite(Number(input.paidDays)) || input.paidDays === null)
    ) {
      return { success: false as const, error: "Paid Days must be a valid numeric value." };
    }
    const result = await PayrollService.voidAndRegenerateWithPaidDays(
      {
        payrollEntryId: input.payrollEntryId,
        paidDays: input.paidDays !== undefined ? Number(input.paidDays) : undefined,
        reason: input.reason,
        resetToDefault: Boolean(input.resetToDefault),
      },
      actor
    );
    return {
      success: true as const,
      newEntryId: result.newEntryId,
      revision: result.revision,
      paidDays: result.paidDays,
      paidDaysManualOverride: result.paidDaysManualOverride,
      netPay: result.netPay,
      voidedPrevious: result.voidedPrevious,
    };
  } catch (error: any) {
    return wrapActionError(error, "Failed to void and regenerate entry with Paid Days.");
  }
}

export async function getEntryAttendanceDetailAction(payrollEntryId: string) {
  try {
    await requirePayrollPermission(PERMISSIONS.PAYROLL_VIEW, { readOnly: true });
    const detail = await PayrollService.getEntryAttendanceDetail(payrollEntryId);
    return { success: true as const, detail };
  } catch (error: any) {
    return wrapActionError(error, "Failed to load attendance & leave detail.");
  }
}

export async function correctDailyAttendanceAction(input: {
  payrollEntryId: string;
  dateKey: string;
  status:
    | "PRESENT"
    | "ABSENT"
    | "UNMARKED"
    | "WEEKLY_OFF"
    | "HOLIDAY"
    | "PAID_LEAVE"
    | "UNPAID_LEAVE";
  leaveCategory?: "CASUAL" | "SICK" | "EARNED" | "LWP";
  checkInTime?: string;
  checkOutTime?: string;
  reason: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    await PayrollService.correctDailyAttendance(input, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to save attendance correction.");
  }
}

export async function correctLeaveRequestFromPayrollAction(input: {
  payrollEntryId: string;
  leaveRequestId: string;
  leaveCategory: "CASUAL" | "SICK" | "EARNED" | "LWP";
  status: "APPROVED" | "REJECTED" | "CANCELLED";
  startDate?: string;
  endDate?: string;
  reason: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    await PayrollService.correctLeaveRequestFromPayroll(input, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to update leave record.");
  }
}

export async function updateEmployeeWeeklyOffFromPayrollAction(input: {
  payrollEntryId: string;
  useCompanyDefault: boolean;
  weeklyOffDays?: number[];
  reason: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    await PayrollService.updateEmployeeWeeklyOffFromPayroll(input, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to update Weekly Off schedule.");
  }
}

export async function managePayrollHolidayFromPayrollAction(input: {
  payrollEntryId: string;
  mode: "UPSERT" | "DELETE";
  holidayId?: string;
  dateKey: string;
  name?: string;
  isPaid?: boolean;
  reason: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    await PayrollService.managePayrollHolidayFromPayroll(input, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to update Holiday record.");
  }
}

export async function updateLeaveCategoryAction(input: {
  leaveRequestId: string;
  leaveCategory: "CASUAL" | "SICK" | "EARNED" | "LWP";
}) {
  try {
    await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    await db.employeeLeaveRequest.update({
      where: { id: input.leaveRequestId },
      data: { leaveCategory: input.leaveCategory },
    });
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to update leave category.");
  }
}

export async function addPayrollAdjustmentAction(input: {
  payrollEntryId: string;
  type: AdjustmentType;
  category: AdjustmentCategory | string;
  title: string;
  amount: number;
  reason: string;
  allowPostApproval?: boolean;
  idempotencyKey?: string | null;
}) {
  try {
    const perm = input.allowPostApproval
      ? PERMISSIONS.PAYROLL_APPROVE
      : PERMISSIONS.PAYROLL_PREPARE;
    const actor = await requirePayrollPermission(perm);
    const res = await PayrollService.addAdjustment(input, actor);
    return {
      success: true as const,
      deduplicated: Boolean((res as any).deduplicated),
      adjustmentId: res.adjustmentId,
    };
  } catch (error: any) {
    return wrapActionError(error, "Failed to add payroll adjustment.");
  }
}

export async function updatePayrollAdjustmentAction(input: {
  adjustmentId: string;
  category?: AdjustmentCategory | string;
  title: string;
  amount: number;
  reason?: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    await PayrollService.updateAdjustment(input, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to update payroll adjustment.");
  }
}

export async function removePayrollAdjustmentAction(adjustmentId: string) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    await PayrollService.removeAdjustment(adjustmentId, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to remove payroll adjustment.");
  }
}

export async function deleteOrVoidPayrollEntryAction(input: {
  payrollEntryId: string;
  reason: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    const canApprove = await AuthorizationService.can(
      actor.userId,
      PERMISSIONS.PAYROLL_APPROVE,
      actor.email
    );
    const res = await PayrollService.deleteOrVoidPayrollEntry(
      { payrollEntryId: input.payrollEntryId, reason: input.reason, canApprove },
      actor
    );
    return { success: true as const, mode: res.mode };
  } catch (error: any) {
    return wrapActionError(error, "Failed to delete or void payroll entry.");
  }
}

export async function regenerateSingleEmployeeEntryAction(input: {
  periodId: string;
  employeeId: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    const res = await PayrollService.regenerateSingleEmployeeEntry(input, actor);
    return { success: true as const, entryId: res.entryId };
  } catch (error: any) {
    return wrapActionError(error, "Failed to generate individual payroll entry.");
  }
}

export async function approveSinglePayrollEntryAction(input: {
  payrollEntryId: string;
  approvalNotes?: string | null;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_APPROVE);
    await PayrollService.approveSinglePayrollEntry(
      input.payrollEntryId,
      input.approvalNotes || null,
      actor
    );
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to approve employee payroll entry.");
  }
}

export async function submitPayrollForApprovalAction(periodId: string) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE);
    await PayrollService.submitForApproval(periodId, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to submit payroll for approval.");
  }
}

export async function approvePayrollPeriodAction(periodId: string, approvalNotes?: string | null) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_APPROVE);
    await PayrollService.approvePayrollPeriod(periodId, approvalNotes || null, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to approve payroll.");
  }
}

export async function generatePayslipsAction(periodId: string, employeeIds?: string[]) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_GENERATE_PAYSLIP);
    const res = await PayrollService.generatePayslipsForPeriod({ periodId, employeeIds }, actor);
    return { ...res, success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to generate payslips.");
  }
}

export async function sendPayslipEmailAction(payslipId: string) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_EMAIL);
    const res = await PayrollService.sendPayslipEmail(payslipId, actor);
    return res;
  } catch (error: any) {
    return wrapActionError(error, "Failed to send payslip email.");
  }
}

export async function sendBatchPayslipEmailsAction(payslipIds: string[]) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_EMAIL);
    const res = await PayrollService.sendBatchPayslipEmails(payslipIds, actor);
    return { success: true as const, ...res };
  } catch (error: any) {
    return wrapActionError(error, "Failed to send batch payslip emails.");
  }
}

export async function sendMissingPayslipsForPeriodAction(periodId: string) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_EMAIL);
    const res = await PayrollService.sendMissingPayslipsForPeriod(periodId, actor);
    return { success: true as const, ...res };
  } catch (error: any) {
    return wrapActionError(error, "Failed to email missing payslips.");
  }
}

export async function recordSalaryPaymentAction(input: {
  payrollEntryId: string;
  amount: number;
  paymentDate: string;
  paymentMode: string;
  referenceNumber?: string;
  chequeNumber?: string;
  remarks?: string;
}) {
  try {
    const actor = await requirePayrollPermission(PERMISSIONS.PAYROLL_PAYMENT_RECORD);
    await PayrollService.recordSalaryPayment(input, actor);
    return { success: true as const };
  } catch (error: any) {
    return wrapActionError(error, "Failed to record salary payment.");
  }
}

export async function getPayrollReportsAction(filters?: { year?: number; employeeId?: string }) {
  try {
    await requirePayrollPermission(PERMISSIONS.PAYROLL_REPORTS, { readOnly: true });
    const reports = await PayrollService.getReportsOverview(filters);
    return { success: true as const, reports };
  } catch (error: any) {
    return wrapActionError(error, "Failed to load payroll reports.");
  }
}
