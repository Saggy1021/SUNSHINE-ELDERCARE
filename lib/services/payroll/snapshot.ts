import {
  amountToIndianWords,
  formatINRCurrency,
  maskAadhaarNumber,
  maskBankAccount,
  resolveEffectivePaidDays,
  roundINR,
  toNumber,
} from "./calculator";
import { PayslipSnapshot } from "./types";
import { parseCalendarDateToUTC } from "../../utils/calendar-date";
import type { PayslipLeaveSummary } from "./attendance-integration";
import {
  OFFICIAL_COMPANY_CONTACT_EMAIL,
  OFFICIAL_COMPANY_LEGAL_NAME,
  resolveOfficialCompanyAddress,
} from "../../config/business-data";

function formatDurationMinutesLabel(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m}m`;
}

const EARNING_CATEGORY_LABELS: Record<string, string> = {
  OVERTIME: "Overtime",
  EXTRA_DUTY: "Extra Duty",
  BONUS: "Bonus",
  INCENTIVE: "Incentive",
  ARREARS: "Arrears",
  REIMBURSEMENT: "Reimbursement",
  OTHER_EARNING: "Other Earnings",
  POST_APPROVAL_CORRECTION: "Post-Approval Correction",
};

const DEDUCTION_CATEGORY_LABELS: Record<string, string> = {
  ADVANCE_RECOVERY: "Advance Recovery",
  LOAN_EMI: "Loan EMI",
  PENALTY: "Penalty",
  OTHER_DEDUCTION: "Other Deduction",
  POST_APPROVAL_CORRECTION: "Post-Approval Correction",
};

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
    uanNumber?: string | null;
    aadhaarNumber?: string | null;
    epfNumber?: string | null;
    esicNumber?: string | null;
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
  leaveSummary?: PayslipLeaveSummary | null;
}): PayslipSnapshot {
  const { entry, employee, salaryStructure, period, policy } = params;

  const earnings: Array<{ label: string; amount: number }> = [];
  const pushEarning = (label: string, val: unknown, alwaysShow = false) => {
    const amt = roundINR(toNumber(val));
    if (amt > 0 || alwaysShow) {
      earnings.push({ label, amount: amt });
    }
  };

  pushEarning("Basic Pay + DA", entry.basicSalary, true);
  pushEarning("HRA", entry.hra);
  pushEarning("Conveyance Allowance", entry.conveyanceAllowance);
  pushEarning("Medical Allowance", entry.medicalAllowance);
  pushEarning("Mobile Allowance", entry.mobileAllowance);
  pushEarning("Raincoat Allowance", entry.raincoatAllowance);
  pushEarning("Special Allowance", entry.specialAllowance);
  pushEarning("Other Fixed Allowance", entry.otherAllowance);

  // Itemize variable adjustments clearly if provided, else use aggregate columns
  const variableAdjustments = (params.adjustments || []).filter((a) => a.type === "EARNING");
  let incentiveFromAdjustments = 0;
  let bonusFromAdjustments = 0;
  if (variableAdjustments.length > 0) {
    for (const adj of variableAdjustments) {
      const adjAmt = roundINR(toNumber(adj.amount));
      if (adjAmt <= 0) continue;
      if (adj.category === "INCENTIVE") incentiveFromAdjustments = roundINR(incentiveFromAdjustments + adjAmt);
      if (adj.category === "BONUS") bonusFromAdjustments = roundINR(bonusFromAdjustments + adjAmt);
      const catLabel = EARNING_CATEGORY_LABELS[adj.category] || adj.category.replace(/_/g, " ");
      const cleanTitle = (adj.title || "").trim();
      const lineLabel =
        !cleanTitle || cleanTitle.toLowerCase() === catLabel.toLowerCase()
          ? catLabel
          : `${catLabel} - ${cleanTitle}`;
      pushEarning(lineLabel, adjAmt);
    }
  } else {
    pushEarning("Overtime", entry.overtimeAmount);
    pushEarning("Extra Duty", entry.extraDutyAmount);
    pushEarning("Bonus", entry.bonusAmount);
    pushEarning("Incentive", entry.incentiveAmount);
    pushEarning("Arrears", entry.arrearsAmount);
    pushEarning("Reimbursement", entry.reimbursementAmount);
    pushEarning("Other Earnings", entry.otherEarningsAmount);
  }

  const deductions: Array<{ label: string; amount: number }> = [];
  const pushDeduction = (label: string, val: unknown) => {
    const amt = roundINR(toNumber(val));
    if (amt > 0) {
      deductions.push({ label, amount: amt });
    }
  };

  const effectivePaidDays = resolveEffectivePaidDays(entry.paidDays, entry.calendarDays);
  const lwpDays = (entry.unpaidLeaveDays || 0) + (entry.reviewedUnapprovedDeductDays || 0);
  const paidDaysShortfall = roundINR(Math.max(0, (toNumber(entry.calendarDays) || 30) - effectivePaidDays));
  const deductionDaysDisplay = roundINR(Math.max(lwpDays, paidDaysShortfall));
  if (toNumber(entry.lwpDeduction) > 0) {
    const labelPrefix =
      lwpDays === 0 && paidDaysShortfall > 0 ? "Unpaid Days / LWP" : "Leave Without Pay";
    pushDeduction(
      `${labelPrefix} (${deductionDaysDisplay} day${deductionDaysDisplay === 1 ? "" : "s"} @ ${formatINRCurrency(toNumber(entry.perDayRate))}/day)`,
      entry.lwpDeduction
    );
  }
  pushDeduction("PF", entry.pfDeduction);
  pushDeduction("ESI", entry.esiDeduction);
  pushDeduction("Professional Tax", entry.ptDeduction);
  pushDeduction("TDS", entry.tdsDeduction);

  const dedAdjustments = (params.adjustments || []).filter((a) => a.type === "DEDUCTION");
  let advanceFromAdjustments = 0;
  if (dedAdjustments.length > 0) {
    for (const adj of dedAdjustments) {
      const adjAmt = roundINR(toNumber(adj.amount));
      if (adjAmt <= 0) continue;
      if (adj.category === "ADVANCE_RECOVERY") advanceFromAdjustments = roundINR(advanceFromAdjustments + adjAmt);
      const catLabel = DEDUCTION_CATEGORY_LABELS[adj.category] || adj.category.replace(/_/g, " ");
      const cleanTitle = (adj.title || "").trim();
      const lineLabel =
        !cleanTitle || cleanTitle.toLowerCase() === catLabel.toLowerCase()
          ? catLabel
          : `${catLabel} - ${cleanTitle}`;
      pushDeduction(lineLabel, adjAmt);
    }
  } else {
    pushDeduction("Advance Recovery", entry.advanceDeduction);
    pushDeduction("Loan EMI Deduction", entry.loanDeduction);
    pushDeduction("Penalty Deduction", entry.penaltyDeduction);
    pushDeduction("Other Deductions", entry.otherDeduction);
  }

  const incentiveAmount = roundINR(
    toNumber(entry.incentiveAmount) > 0 ? toNumber(entry.incentiveAmount) : incentiveFromAdjustments
  );
  const advanceBonusAmount = roundINR(
    toNumber(entry.bonusAmount) > 0 ? toNumber(entry.bonusAmount) : bonusFromAdjustments
  );
  const advanceSalaryAmount = roundINR(
    toNumber(entry.advanceDeduction) > 0 ? toNumber(entry.advanceDeduction) : advanceFromAdjustments
  );

  const fixedMonthlySalary = roundINR(
    toNumber(entry.basicSalary) +
      toNumber(entry.hra) +
      toNumber(entry.conveyanceAllowance) +
      toNumber(entry.mobileAllowance) +
      toNumber(entry.raincoatAllowance) +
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
      legalName: policy.companyLegalName || OFFICIAL_COMPANY_LEGAL_NAME,
      address: resolveOfficialCompanyAddress(policy.companyAddress),
      contactEmail: policy.contactEmail || OFFICIAL_COMPANY_CONTACT_EMAIL,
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
      uanNumber: salaryStructure?.uanNumber || null,
      maskedAadhaarNumber: maskAadhaarNumber(salaryStructure?.aadhaarNumber),
      epfNumber: salaryStructure?.epfNumber || null,
      esicNumber: salaryStructure?.esicNumber || null,
      paymentPreference: salaryStructure?.paymentPreference || "BANK_TRANSFER",
      bankName: salaryStructure?.bankName || null,
      maskedAccountNumber: maskBankAccount(salaryStructure?.accountNumber),
      ifscCode: salaryStructure?.ifscCode || null,
    },
    attendance: {
      calendarDays: entry.calendarDays,
      paidDays: effectivePaidDays,
      presentDays: entry.presentDays,
      preTrackingDays: entry.preTrackingDays || 0,
      weeklyOffDays: entry.weeklyOffDays,
      holidayDays: entry.holidayDays,
      paidLeaveDays: entry.paidLeaveDays,
      unpaidLeaveDays: entry.unpaidLeaveDays,
      reviewedUnapprovedDeductDays: entry.reviewedUnapprovedDeductDays,
      totalPayableDays: entry.totalPayableDays,
      totalDutyHoursLabel: formatDurationMinutesLabel(entry.totalDutyMinutes),
      leaveSummary: params.leaveSummary || undefined,
    },
    earnings,
    deductions,
    breakdown: {
      incentiveAmount,
      advanceBonusAmount,
      advanceSalaryAmount,
    },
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
