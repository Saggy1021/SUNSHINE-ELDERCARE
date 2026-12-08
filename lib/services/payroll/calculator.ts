import {
  FixedSalaryComponentsInput,
  LwpDeductionBasis,
  MonthlyCalculationInput,
  MonthlyCalculationResult,
} from "./types";

/**
 * Rounds monetary values safely to 2 decimal places (paise precision).
 */
export function roundINR(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Safely coerces Prisma Decimal, string, or number to finite number.
 */
export function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === "object" && value !== null && "toNumber" in value && typeof (value as any).toNumber === "function") {
    const n = (value as any).toNumber();
    return Number.isFinite(n) ? n : 0;
  }
  const coerced = Number(value);
  return Number.isFinite(coerced) ? coerced : 0;
}

/**
 * Computes fixed monthly gross salary from all monthly earnings components.
 */
export function computeFixedMonthlyGross(components: FixedSalaryComponentsInput): number {
  return roundINR(
    Math.max(0, toNumber(components.basicSalary)) +
      Math.max(0, toNumber(components.hra)) +
      Math.max(0, toNumber(components.conveyanceAllowance)) +
      Math.max(0, toNumber(components.mobileAllowance)) +
      Math.max(0, toNumber(components.raincoatAllowance)) +
      Math.max(0, toNumber(components.medicalAllowance)) +
      Math.max(0, toNumber(components.specialAllowance)) +
      Math.max(0, toNumber(components.otherAllowance))
  );
}

export function resolveEffectivePaidDays(
  paidDaysValue: unknown,
  calendarDaysValue: unknown
): number {
  const safeCalendar = Math.max(28, Math.min(31, Math.round(toNumber(calendarDaysValue)) || 30));
  if (paidDaysValue === null || paidDaysValue === undefined || paidDaysValue === "") {
    return safeCalendar;
  }
  const num = toNumber(paidDaysValue);
  if (!Number.isFinite(num)) return safeCalendar;
  return Math.max(0, Math.min(safeCalendar, roundINR(num)));
}

/**
 * Resolves the explicit LWP divisor in days according to company payroll policy.
 */
export function resolveLwpDivisor(
  basis: LwpDeductionBasis,
  calendarDays: number,
  weeklyOffDays: number,
  holidayDays: number
): number {
  const safeCalendar = Math.max(28, Math.min(31, calendarDays || 30));
  if (basis === "FIXED_30") return 30;
  if (basis === "WORKING_DAYS") {
    const working = safeCalendar - Math.max(0, weeklyOffDays) - Math.max(0, holidayDays);
    return Math.max(1, working);
  }
  return safeCalendar;
}

/**
 * Monthly Fixed Salary Calculation Engine.
 *
 * Core policy guarantees:
 * 1. Monthly fixed salary applies equally to 28, 29, 30, and 31-day months when there
 *    is no unpaid leave / confirmed unapproved deduction.
 * 2. Weekly offs, paid public holidays, and approved paid leave are paid in full.
 * 3. Pending leave is NEVER auto-approved or auto-deducted; it is flagged for review.
 * 4. Unapproved absences are NEVER silently deducted until reviewed and confirmed.
 * 5. Statutory deductions (PF, ESI, PT, TDS) apply ONLY when explicitly enabled.
 */
export function calculateMonthlyPayroll(input: MonthlyCalculationInput): MonthlyCalculationResult {
  const fixedMonthlyGross = computeFixedMonthlyGross(input.components);

  let overtimeAmount = 0;
  let extraDutyAmount = 0;
  let bonusAmount = 0;
  let incentiveAmount = 0;
  let arrearsAmount = 0;
  let reimbursementAmount = 0;
  let otherEarningsAmount = 0;

  let advanceDeduction = 0;
  let loanDeduction = 0;
  let penaltyDeduction = 0;
  let otherDeduction = 0;

  for (const adj of input.adjustments) {
    const amt = Math.max(0, roundINR(toNumber(adj.amount)));
    if (amt <= 0) continue;

    if (adj.type === "EARNING") {
      switch (adj.category) {
        case "OVERTIME":
          overtimeAmount = roundINR(overtimeAmount + amt);
          break;
        case "EXTRA_DUTY":
          extraDutyAmount = roundINR(extraDutyAmount + amt);
          break;
        case "BONUS":
          bonusAmount = roundINR(bonusAmount + amt);
          break;
        case "INCENTIVE":
          incentiveAmount = roundINR(incentiveAmount + amt);
          break;
        case "ARREARS":
          arrearsAmount = roundINR(arrearsAmount + amt);
          break;
        case "REIMBURSEMENT":
          reimbursementAmount = roundINR(reimbursementAmount + amt);
          break;
        default:
          otherEarningsAmount = roundINR(otherEarningsAmount + amt);
          break;
      }
    } else if (adj.type === "DEDUCTION") {
      switch (adj.category) {
        case "ADVANCE_RECOVERY":
          advanceDeduction = roundINR(advanceDeduction + amt);
          break;
        case "LOAN_EMI":
          loanDeduction = roundINR(loanDeduction + amt);
          break;
        case "PENALTY":
          penaltyDeduction = roundINR(penaltyDeduction + amt);
          break;
        default:
          otherDeduction = roundINR(otherDeduction + amt);
          break;
      }
    }
  }

  const totalVariableEarnings = roundINR(
    overtimeAmount +
      extraDutyAmount +
      bonusAmount +
      incentiveAmount +
      arrearsAmount +
      reimbursementAmount +
      otherEarningsAmount
  );

  const grossSalary = roundINR(fixedMonthlyGross + totalVariableEarnings);
  // Reimbursements remain separately identifiable and are excluded from taxable earnings.
  const taxableGrossEarnings = roundINR(Math.max(0, grossSalary - reimbursementAmount));

  const calendarDays = Math.max(28, Math.min(31, toNumber(input.attendance.calendarDays) || 30));
  const paidDays = resolveEffectivePaidDays(input.attendance.paidDays, calendarDays);
  const paidDaysShortfall = roundINR(Math.max(0, calendarDays - paidDays));
  const presentDays = Math.max(0, Math.round(toNumber(input.attendance.presentDays)));
  const paidLeaveDays = Math.max(0, Math.round(toNumber(input.attendance.paidLeaveDays)));
  const unpaidLeaveDays = Math.max(0, toNumber(input.attendance.unpaidLeaveDays));
  const reviewedUnapprovedDeductDays = Math.max(
    0,
    Math.min(input.attendance.unapprovedAbsenceDays, input.attendance.reviewedUnapprovedDeductDays)
  );
  const unmarkedDays = Math.max(
    0,
    input.attendance.unmarkedDays !== undefined
      ? Math.round(toNumber(input.attendance.unmarkedDays))
      : Math.max(0, Math.round(toNumber(input.attendance.unapprovedAbsenceDays)) - reviewedUnapprovedDeductDays)
  );
  const isAttendanceReviewed = Boolean(input.attendance.attendanceReviewed);

  // Present Days + Approved Paid Leave strictly determine attendance-derived payable days.
  // Unmarked/unrecorded days, Weekly Offs, and Holidays count as 0 present and 0 attendance-payable days.
  // Explicit editable Paid Days governs salary-paying days separately without altering attendance/leave counts.
  const totalPayableDays = Math.max(0, presentDays + paidLeaveDays);

  const lwpDivisor = resolveLwpDivisor(
    input.lwpDeductionBasis,
    calendarDays,
    input.attendance.weeklyOffDays,
    input.attendance.holidayDays
  );

  // Unmarked/unrecorded days must NEVER automatically count as payable in net pay until recorded or reviewed.
  // If attendance is unreviewed with unmarked days:
  //   - When totalPayableDays === 0, hold full fixed monthly salary (lwpDivisor days).
  //   - When partial attendance is recorded, withhold each unreviewed unmarked day at perDayRate.
  const unreviewedUnmarkedHoldDays =
    !isAttendanceReviewed && unmarkedDays > 0
      ? totalPayableDays === 0
        ? lwpDivisor
        : unmarkedDays
      : 0;

  const attendanceLwpDays = unpaidLeaveDays + reviewedUnapprovedDeductDays + unreviewedUnmarkedHoldDays;
  const lwpDaysApplied = Math.min(
    Math.max(calendarDays, lwpDivisor),
    Math.max(paidDaysShortfall, attendanceLwpDays)
  );

  const perDayRate = roundINR(fixedMonthlyGross / lwpDivisor);

  // Key policy invariant: When lwpDaysApplied === 0, zero LWP deduction occurs regardless of 28/29/30/31 days.
  // Also cap LWP deduction at fixedMonthlyGross so full-month absence never exceeds fixed salary.
  const lwpDeduction =
    lwpDaysApplied === 0
      ? 0
      : lwpDaysApplied >= lwpDivisor
      ? fixedMonthlyGross
      : roundINR(Math.min(fixedMonthlyGross, (fixedMonthlyGross / lwpDivisor) * lwpDaysApplied));

  // Statutory deductions ONLY apply if explicitly opted in on EmployeeSalaryStructure.
  // Never invent rates, percentages, or fixed amounts when configured amount is missing/zero.
  const pfDeduction = input.statutory.pfApplicable
    ? Math.max(0, roundINR(toNumber(input.statutory.pfEmployeeAmount)))
    : 0;
  const esiDeduction = input.statutory.esiApplicable
    ? Math.max(0, roundINR(toNumber(input.statutory.esiEmployeeAmount)))
    : 0;
  const ptDeduction = input.statutory.ptApplicable
    ? Math.max(0, roundINR(toNumber(input.statutory.ptAmount)))
    : 0;
  const tdsDeduction = input.statutory.tdsApplicable
    ? Math.max(0, roundINR(toNumber(input.statutory.tdsAmount)))
    : 0;

  const missingStatutoryConfig: string[] = [];
  if (input.statutory.pfApplicable && pfDeduction <= 0) {
    missingStatutoryConfig.push(
      "PF Applicable is enabled, but monthly Employee PF amount is ₹0 (no statutory rate/amount configured)"
    );
  }
  if (input.statutory.esiApplicable && esiDeduction <= 0) {
    missingStatutoryConfig.push(
      "ESI Applicable is enabled, but monthly Employee ESI amount is ₹0 (no statutory rate/amount configured)"
    );
  }
  if (input.statutory.ptApplicable && ptDeduction <= 0) {
    missingStatutoryConfig.push(
      "Professional Tax (PT) is enabled, but monthly PT amount is ₹0 (no statutory slab/amount configured)"
    );
  }
  if (input.statutory.tdsApplicable && tdsDeduction <= 0) {
    missingStatutoryConfig.push(
      "TDS Applicable is enabled, but monthly TDS amount is ₹0 (no statutory rate/amount configured)"
    );
  }

  const totalStatutoryDeductions = roundINR(
    pfDeduction + esiDeduction + ptDeduction + tdsDeduction
  );
  const totalOtherDeductions = roundINR(
    lwpDeduction + advanceDeduction + loanDeduction + penaltyDeduction + otherDeduction
  );
  const totalDeductions = roundINR(totalStatutoryDeductions + totalOtherDeductions);

  const unclampedNetPay = roundINR(grossSalary - totalDeductions);
  const netPay = Math.max(0, unclampedNetPay);

  const discrepancyReasons: string[] = [];
  if (input.attendance.pendingLeaveDays > 0) {
    discrepancyReasons.push(
      `${input.attendance.pendingLeaveDays} day(s) of pending leave awaiting admin decision`
    );
  }
  if (input.attendance.unapprovedAbsenceDays > 0) {
    discrepancyReasons.push(
      `${input.attendance.unapprovedAbsenceDays} day(s) of unapproved/unmarked absence flagged for review`
    );
  }

  return {
    fixedMonthlyGross,
    variableEarnings: {
      overtimeAmount,
      extraDutyAmount,
      bonusAmount,
      incentiveAmount,
      arrearsAmount,
      reimbursementAmount,
      otherEarningsAmount,
      totalVariableEarnings,
    },
    grossSalary,
    taxableGrossEarnings,
    deductions: {
      lwpDaysApplied,
      lwpDivisor,
      perDayRate,
      lwpDeduction,
      pfDeduction,
      esiDeduction,
      ptDeduction,
      tdsDeduction,
      advanceDeduction,
      loanDeduction,
      penaltyDeduction,
      otherDeduction,
      totalStatutoryDeductions,
      totalOtherDeductions,
      totalDeductions,
    },
    netPay,
    unclampedNetPay,
    paidDays,
    totalPayableDays,
    hasAttendanceDiscrepancy: discrepancyReasons.length > 0,
    discrepancyReasons,
    missingStatutoryConfig,
  };
}

/**
 * Formats an INR currency string in Indian numbering format cleanly for PDF/ASCII and UI.
 */
export function formatINRCurrency(amount: number, prefix = "INR "): string {
  const safe = roundINR(amount);
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `${prefix}${formatted}`;
}

/**
 * Masks sensitive bank account number, revealing only the last 4 characters.
 */
export function maskBankAccount(accountNumber: string | null | undefined): string | null {
  if (!accountNumber) return null;
  const cleaned = accountNumber.trim();
  if (!cleaned) return null;
  if (cleaned.length <= 4) return cleaned;
  return `${"X".repeat(cleaned.length - 4)}${cleaned.slice(-4)}`;
}

/**
 * Masks sensitive Aadhaar number, revealing only the last 4 digits.
 */
export function maskAadhaarNumber(aadhaarNumber: string | null | undefined): string | null {
  if (!aadhaarNumber) return null;
  const cleaned = aadhaarNumber.replace(/\s+/g, "").trim();
  if (!cleaned) return null;
  if (cleaned.length <= 4) return cleaned;
  return `${"X".repeat(cleaned.length - 4)}${cleaned.slice(-4)}`;
}

/**
 * Converts a non-negative INR amount into Indian numbering system words
 * (e.g. 24500.50 -> "Rupees Twenty Four Thousand Five Hundred and Fifty Paise Only").
 */
export function amountToIndianWords(amount: number): string {
  const safe = Math.max(0, roundINR(amount));
  const wholeRupees = Math.floor(safe);
  const paise = Math.round((safe - wholeRupees) * 100);

  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];

  const twoDigits = (n: number): string => {
    if (n === 0) return "";
    if (n < 20) return ones[n];
    const t = Math.floor(n / 10);
    const o = n % 10;
    return o ? `${tens[t]} ${ones[o]}` : tens[t];
  };

  const integerToWords = (n: number): string => {
    if (n === 0) return "Zero";
    const crore = Math.floor(n / 10000000);
    n %= 10000000;
    const lakh = Math.floor(n / 100000);
    n %= 100000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    const hundred = Math.floor(n / 100);
    const rem = n % 100;

    const parts: string[] = [];
    if (crore > 0) parts.push(`${integerToWords(crore)} Crore`);
    if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
    if (hundred > 0) parts.push(`${ones[hundred]} Hundred`);
    if (rem > 0) parts.push(`${twoDigits(rem)}`);
    return parts.join(" ").trim();
  };

  const rupeePart = `Rupees ${integerToWords(wholeRupees)}`;
  if (paise > 0) {
    return `${rupeePart} and ${twoDigits(paise)} Paise Only`;
  }
  return `${rupeePart} Only`;
}
