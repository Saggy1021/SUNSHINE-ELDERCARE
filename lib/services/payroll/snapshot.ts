import {
  amountToIndianWords,
  formatINRCurrency,
  maskBankAccount,
  roundINR,
  toNumber,
} from "./calculator";
import { PayslipSnapshot } from "./types";
import { parseCalendarDateToUTC } from "../../utils/calendar-date";

function formatDurationMinutesLabel(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m}m`;
}

/**
 * Builds the canonical immutable PayslipSnapshot JSON structure used for both
 * approval snapshot locking (`PayrollEntry.approvedSnapshot`) and individual
 * official PDF payslip rendering (`Payslip.snapshotData`).
 */
export function buildPayslipSnapshot(params: {
  referenceNumber: string;
  generatedAtISO: string;
  period: {
    monthKey: string;
    periodLabel: string;
    periodStart: Date;
    periodEnd: Date;
  };
  policy: {
    companyName: string;
    companyLegalName: string;
    companyAddress: string;
    contactEmail: string;
  };
  employee: {
    id: string;
    employeeId: string;
    firstName: string;
    lastName: string;
    designation: string;
    joiningDate?: Date | string | null;
    email?: string | null;
    contactNumber?: string | null;
  };
  salaryStructure: {
    department?: string | null;
    panNumber?: string | null;
    paymentPreference?: string | null;
    bankName?: string | null;
    accountNumber?: string | null;
    ifscCode?: string | null;
  } | null;
  entry: any;
  adjustments?: Array<{
    type: string;
    category: string;
    title: string;
    amount: unknown;
  }>;
}): PayslipSnapshot {
  const { entry, employee, salaryStructure, period, policy } = params;

  const earnings: Array<{ label: string; amount: number }> = [];
  const pushEarning = (label: string, val: unknown, alwaysShow = false) => {
    const amt = roundINR(toNumber(val));
    if (amt > 0 || alwaysShow) {
      earnings.push({ label, amount: amt });
    }
  };

  pushEarning("Basic Salary", entry.basicSalary, true);
  pushEarning("House Rent Allowance (HRA)", entry.hra);
  pushEarning("Conveyance Allowance", entry.conveyanceAllowance);
  pushEarning("Medical Allowance", entry.medicalAllowance);
  pushEarning("Special Allowance", entry.specialAllowance);
  pushEarning("Other Fixed Allowance", entry.otherAllowance);

  // Itemize variable adjustments clearly if provided, else use aggregate columns
  const variableAdjustments = (params.adjustments || []).filter((a) => a.type === "EARNING");
  if (variableAdjustments.length > 0) {
    for (const adj of variableAdjustments) {
      pushEarning(`${adj.title} (${adj.category.replace(/_/g, " ")})`, adj.amount);
    }
  } else {
    pushEarning("Overtime", entry.overtimeAmount);
    pushEarning("Extra Duty Allowance", entry.extraDutyAmount);
    pushEarning("Bonus", entry.bonusAmount);
    pushEarning("Performance Incentive", entry.incentiveAmount);
    pushEarning("Arrears", entry.arrearsAmount);
    pushEarning("Reimbursements", entry.reimbursementAmount);
    pushEarning("Other Earnings", entry.otherEarningsAmount);
  }

  const deductions: Array<{ label: string; amount: number }> = [];
  const pushDeduction = (label: string, val: unknown) => {
    const amt = roundINR(toNumber(val));
    if (amt > 0) {
      deductions.push({ label, amount: amt });
    }
  };

  const lwpDays = (entry.unpaidLeaveDays || 0) + (entry.reviewedUnapprovedDeductDays || 0);
  if (toNumber(entry.lwpDeduction) > 0) {
    pushDeduction(
      `Leave Without Pay (${lwpDays} day${lwpDays === 1 ? "" : "s"} @ ${formatINRCurrency(toNumber(entry.perDayRate))}/day)`,
      entry.lwpDeduction
    );
  }
  pushDeduction("Provident Fund (PF)", entry.pfDeduction);
  pushDeduction("Employee State Insurance (ESI)", entry.esiDeduction);
  pushDeduction("Professional Tax (PT)", entry.ptDeduction);
  pushDeduction("Tax Deducted at Source (TDS)", entry.tdsDeduction);

  const dedAdjustments = (params.adjustments || []).filter((a) => a.type === "DEDUCTION");
  if (dedAdjustments.length > 0) {
    for (const adj of dedAdjustments) {
      pushDeduction(`${adj.title} (${adj.category.replace(/_/g, " ")})`, adj.amount);
    }
  } else {
    pushDeduction("Advance Recovery", entry.advanceDeduction);
    pushDeduction("Loan EMI Deduction", entry.loanDeduction);
    pushDeduction("Penalty Deduction", entry.penaltyDeduction);
    pushDeduction("Other Deductions", entry.otherDeduction);
  }

  const fixedMonthlySalary = roundINR(
    toNumber(entry.basicSalary) +
      toNumber(entry.hra) +
      toNumber(entry.conveyanceAllowance) +
      toNumber(entry.medicalAllowance) +
      toNumber(entry.specialAllowance) +
      toNumber(entry.otherAllowance)
  );
  const grossSalary = roundINR(toNumber(entry.grossSalary));
  const totalDeductions = roundINR(toNumber(entry.totalDeductions));
  const netPay = roundINR(toNumber(entry.netPay));

  // Single source of truth: retrieve Date of Joining exclusively from Employee Management
  const doj = employee.joiningDate
    ? (parseCalendarDateToUTC(employee.joiningDate)?.toISOString() ||
        new Date(employee.joiningDate).toISOString())
    : null;

  return {
    referenceNumber: params.referenceNumber,
    generatedAtISO: params.generatedAtISO,
    monthKey: period.monthKey,
    periodLabel: period.periodLabel,
    periodStartISO: new Date(period.periodStart).toISOString(),
    periodEndISO: new Date(period.periodEnd).toISOString(),
    company: {
      name: policy.companyName || "SUNSHINE ELDERCARE",
      legalName: policy.companyLegalName || "Sunshine Eldercare Private Limited",
      address: policy.companyAddress || "Salt Lake Sector 5, Kolkata, West Bengal - 700091",
      contactEmail: policy.contactEmail || "info.sunshineeldercare@gmail.com",
    },
    employee: {
      id: employee.id,
      employeeCode: employee.employeeId,
      name: `${employee.firstName} ${employee.lastName}`.trim(),
      designation: employee.designation,
      department: salaryStructure?.department || "Operations",
      dateOfJoiningISO: doj,
      email: employee.email || null,
      contactNumber: employee.contactNumber || null,
      panNumber: salaryStructure?.panNumber || null,
      paymentPreference: salaryStructure?.paymentPreference || "BANK_TRANSFER",
      bankName: salaryStructure?.bankName || null,
      maskedAccountNumber: maskBankAccount(salaryStructure?.accountNumber),
      ifscCode: salaryStructure?.ifscCode || null,
    },
    attendance: {
      calendarDays: entry.calendarDays,
      presentDays: entry.presentDays,
      preTrackingDays: entry.preTrackingDays || 0,
      weeklyOffDays: entry.weeklyOffDays,
      holidayDays: entry.holidayDays,
      paidLeaveDays: entry.paidLeaveDays,
      unpaidLeaveDays: entry.unpaidLeaveDays,
      reviewedUnapprovedDeductDays: entry.reviewedUnapprovedDeductDays,
      totalPayableDays: entry.totalPayableDays,
      totalDutyHoursLabel: formatDurationMinutesLabel(entry.totalDutyMinutes),
    },
    earnings,
    deductions,
    totals: {
      fixedMonthlySalary,
      grossSalary,
      totalDeductions,
      netPay,
      netPayInWords: amountToIndianWords(netPay),
    },
    notes: entry.notes || null,
  };
}
