export type LwpDeductionBasis = "CALENDAR_DAYS" | "FIXED_30" | "WORKING_DAYS";

export type PayrollPeriodStatus =
  | "DRAFT"
  | "CALCULATED"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "PAYSLIPS_GENERATED"
  | "PAYMENT_PARTIALLY_COMPLETED"
  | "PAYMENT_COMPLETED";

export type PayrollPaymentStatus = "UNPAID" | "PARTIALLY_PAID" | "PAID";

export type PayslipEmailStatus = "NOT_SENT" | "SENT" | "FAILED" | "NO_EMAIL";

export type AdjustmentType = "EARNING" | "DEDUCTION";

export type AdjustmentCategory =
  | "OVERTIME"
  | "EXTRA_DUTY"
  | "BONUS"
  | "INCENTIVE"
  | "ARREARS"
  | "REIMBURSEMENT"
  | "OTHER_EARNING"
  | "ADVANCE_RECOVERY"
  | "LOAN_EMI"
  | "PENALTY"
  | "OTHER_DEDUCTION"
  | "POST_APPROVAL_CORRECTION";

export interface FixedSalaryComponentsInput {
  basicSalary: number;
  hra: number;
  conveyanceAllowance: number;
  mobileAllowance?: number;
  raincoatAllowance?: number;
  medicalAllowance: number;
  specialAllowance: number;
  otherAllowance: number;
}

export interface StatutoryFlagsInput {
  pfApplicable: boolean;
  pfEmployeeAmount: number;
  pfEmployerAmount: number;
  esiApplicable: boolean;
  esiEmployeeAmount: number;
  esiEmployerAmount: number;
  ptApplicable: boolean;
  ptAmount: number;
  tdsApplicable: boolean;
  tdsAmount: number;
}

export interface AttendanceSummaryInput {
  calendarDays: number;
  paidDays?: number | null;
  presentDays: number;
  preTrackingDays?: number;
  weeklyOffDays: number;
  holidayDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  pendingLeaveDays: number;
  unapprovedAbsenceDays: number;
  unmarkedDays?: number;
  reviewedUnapprovedDeductDays: number;
  attendanceReviewed?: boolean;
  totalDutyMinutes: number;
}

export interface PayrollAdjustmentItem {
  id?: string;
  type: AdjustmentType;
  category: AdjustmentCategory | string;
  title: string;
  amount: number;
  reason: string;
  isPostApproval?: boolean;
  idempotencyKey?: string | null;
}

export interface MonthlyCalculationInput {
  components: FixedSalaryComponentsInput;
  statutory: StatutoryFlagsInput;
  attendance: AttendanceSummaryInput;
  adjustments: PayrollAdjustmentItem[];
  lwpDeductionBasis: LwpDeductionBasis;
}

export interface MonthlyCalculationResult {
  fixedMonthlyGross: number;
  variableEarnings: {
    overtimeAmount: number;
    extraDutyAmount: number;
    bonusAmount: number;
    incentiveAmount: number;
    arrearsAmount: number;
    reimbursementAmount: number;
    otherEarningsAmount: number;
    totalVariableEarnings: number;
  };
  grossSalary: number;
  taxableGrossEarnings: number;
  deductions: {
    lwpDaysApplied: number;
    lwpDivisor: number;
    perDayRate: number;
    lwpDeduction: number;
    pfDeduction: number;
    esiDeduction: number;
    ptDeduction: number;
    tdsDeduction: number;
    advanceDeduction: number;
    loanDeduction: number;
    penaltyDeduction: number;
    otherDeduction: number;
    totalStatutoryDeductions: number;
    totalOtherDeductions: number;
    totalDeductions: number;
  };
  netPay: number;
  unclampedNetPay: number;
  paidDays: number;
  totalPayableDays: number;
  hasAttendanceDiscrepancy: boolean;
  discrepancyReasons: string[];
  missingStatutoryConfig: string[];
}

export interface PayslipSnapshot {
  referenceNumber: string;
  generatedAtISO: string;
  monthKey: string;
  periodLabel: string;
  periodStartISO: string;
  periodEndISO: string;
  company: {
    name: string;
    legalName: string;
    address: string;
    contactEmail: string;
  };
  employee: {
    id: string;
    employeeCode: string;
    name: string;
    designation: string;
    department: string;
    dateOfJoiningISO: string | null;
    email: string | null;
    contactNumber: string | null;
    panNumber: string | null;
    uanNumber?: string | null;
    maskedAadhaarNumber?: string | null;
    epfNumber?: string | null;
    esicNumber?: string | null;
    paymentPreference: string;
    bankName: string | null;
    maskedAccountNumber: string | null;
    ifscCode: string | null;
  };
  attendance: {
    calendarDays: number;
    paidDays?: number | null;
    presentDays: number;
    preTrackingDays?: number;
    weeklyOffDays: number;
    holidayDays: number;
    paidLeaveDays: number;
    unpaidLeaveDays: number;
    reviewedUnapprovedDeductDays: number;
    totalPayableDays: number;
    totalDutyHoursLabel: string;
    leaveSummary?: {
      sickLeaveUsed: number | null;
      earnedLeaveUsed: number | null;
      casualLeaveUsed: number | null;
      balanceSl: number | null;
      balanceEl: number | null;
      balanceCl: number | null;
    };
  };
  earnings: Array<{ label: string; amount: number }>;
  deductions: Array<{ label: string; amount: number }>;
  breakdown?: {
    incentiveAmount: number;
    advanceBonusAmount: number;
    advanceSalaryAmount: number;
  };
  totals: {
    fixedMonthlySalary: number;
    grossSalary: number;
    totalDeductions: number;
    netPay: number;
    netPayInWords: string;
  };
  notes: string | null;
}
