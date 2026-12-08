import { Prisma } from "@prisma/client";
import { db as prisma } from "@/lib/db";
import { emailService as defaultEmailService } from "@/lib/services/email";
import { logger } from "@/lib/logger";
import {
  OFFICIAL_COMPANY_ADDRESS,
  OFFICIAL_COMPANY_CONTACT_EMAIL,
  OFFICIAL_COMPANY_LEGAL_NAME,
  resolveOfficialCompanyAddress,
} from "@/lib/config/business-data";
import {
  calculateMonthlyPayroll,
  computeFixedMonthlyGross,
  maskAadhaarNumber,
  maskBankAccount,
  resolveEffectivePaidDays,
  roundINR,
  toNumber,
} from "./calculator";
import {
  aggregateMonthlyAttendanceForEmployees,
  getEmployeeLeaveSummariesForPayrollPeriod,
  getMonthBoundsIST,
  toISTDateKey,
} from "./attendance-integration";
import { generatePayslipPdfBuffer } from "./payslip-pdf";
import { buildPayslipSnapshot } from "./snapshot";
import {
  AdjustmentCategory,
  AdjustmentType,
  LwpDeductionBasis,
  PayslipSnapshot,
} from "./types";

let activeDb: any = prisma;
let activeEmailService: any = defaultEmailService;

export function setPayrollDb(client: any) {
  activeDb = client;
}

export function setPayrollEmailService(service: any) {
  activeEmailService = service;
}

const APPROVED_OR_LATER_STATUSES = new Set([
  "APPROVED",
  "PAYSLIPS_GENERATED",
  "PAYMENT_PARTIALLY_COMPLETED",
  "PAYMENT_COMPLETED",
]);

function parseWeeklyOffDays(value: unknown, fallback: number[] = [0], allowEmpty = false): number[] {
  if (Array.isArray(value)) {
    const valid = Array.from(
      new Set(value.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
    ).sort((a, b) => a - b);
    if (valid.length > 0 || allowEmpty) return valid;
  }
  return fallback;
}

export function formatPayslipReferenceNumber(monthKey: string, employeeCode: string): string {
  const cleanMonth = monthKey.replace(/[^0-9]/g, "");
  const cleanCode = employeeCode.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return `SE-PAY-${cleanMonth}-${cleanCode}`;
}

async function writePayrollAudit(
  client: any,
  params: {
    payrollPeriodId?: string;
    payrollEntryId?: string;
    employeeId?: string;
    actorUserId: string;
    actorEmail?: string | null;
    action: string;
    summary: string;
    metadata?: Record<string, unknown>;
  }
) {
  await client.payrollAuditLog.create({
    data: {
      payrollPeriodId: params.payrollPeriodId || null,
      payrollEntryId: params.payrollEntryId || null,
      employeeId: params.employeeId || null,
      actorUserId: params.actorUserId,
      actorEmail: params.actorEmail || null,
      action: params.action,
      summary: params.summary,
      metadata: params.metadata || {},
    },
  });
}

async function recomputePeriodTotals(client: any, periodId: string) {
  const entries = await client.payrollEntry.findMany({
    where: { payrollPeriodId: periodId, isVoided: false },
    select: {
      grossSalary: true,
      totalDeductions: true,
      netPay: true,
      paidAmount: true,
      paymentStatus: true,
    },
  });

  let totalGrossPay = 0;
  let totalDeductions = 0;
  let totalNetPay = 0;
  let totalPaidAmount = 0;

  for (const e of entries) {
    totalGrossPay = roundINR(totalGrossPay + toNumber(e.grossSalary));
    totalDeductions = roundINR(totalDeductions + toNumber(e.totalDeductions));
    totalNetPay = roundINR(totalNetPay + toNumber(e.netPay));
    totalPaidAmount = roundINR(totalPaidAmount + toNumber(e.paidAmount));
  }

  return client.payrollPeriod.update({
    where: { id: periodId },
    data: {
      totalEmployees: entries.length,
      totalGrossPay,
      totalDeductions,
      totalNetPay,
      totalPaidAmount,
    },
  });
}

export class PayrollService {
  // ------------------------------------------------------------------
  // 1. POLICY & HOLIDAYS
  // ------------------------------------------------------------------
  static async getOrCreatePolicy(client: any = activeDb) {
    let policy = await client.payrollPolicy.findUnique({
      where: { policyKey: "DEFAULT" },
    });
    if (!policy) {
      policy = await client.payrollPolicy.create({
        data: {
          policyKey: "DEFAULT",
          companyName: "SUNSHINE ELDERCARE",
          companyLegalName: OFFICIAL_COMPANY_LEGAL_NAME,
          companyAddress: OFFICIAL_COMPANY_ADDRESS,
          contactEmail: OFFICIAL_COMPANY_CONTACT_EMAIL,
          senderEmail: "care@sunshineeldercare.in",
          weeklyOffDays: [0], // Sunday paid weekly off
          lwpDeductionBasis: "CALENDAR_DAYS",
          attendanceTrackingEnabled: false,
          attendanceTrackingStartDateKey: "2026-11-23",
          leaveTrackingEnabled: false,
          defaultClPerYear: 0,
          defaultSlPerYear: 0,
          defaultElPerYear: 0,
          unapprovedAbsenceRule: "REQUIRE_REVIEW",
        },
      });
    } else {
      const normalizedAddress = resolveOfficialCompanyAddress(policy.companyAddress);
      if (normalizedAddress !== policy.companyAddress) {
        policy = { ...policy, companyAddress: normalizedAddress };
      }
    }
    return policy;
  }

  static async updatePolicy(
    input: {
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
    },
    actor: { userId: string; email?: string | null }
  ) {
    const existing = await this.getOrCreatePolicy();
    const updated = await activeDb.payrollPolicy.update({
      where: { id: existing.id },
      data: {
        companyName: input.companyName ?? existing.companyName,
        companyLegalName: input.companyLegalName ?? existing.companyLegalName,
        companyAddress: input.companyAddress ?? existing.companyAddress,
        contactEmail: input.contactEmail ?? existing.contactEmail,
        senderEmail: input.senderEmail ?? existing.senderEmail,
        weeklyOffDays: input.weeklyOffDays
          ? parseWeeklyOffDays(input.weeklyOffDays)
          : existing.weeklyOffDays,
        lwpDeductionBasis: input.lwpDeductionBasis ?? existing.lwpDeductionBasis,
        attendanceTrackingEnabled:
          input.attendanceTrackingEnabled !== undefined
            ? Boolean(input.attendanceTrackingEnabled)
            : Boolean(existing.attendanceTrackingEnabled),
        attendanceTrackingStartDateKey:
          input.attendanceTrackingStartDateKey &&
          /^\d{4}-\d{2}-\d{2}$/.test(input.attendanceTrackingStartDateKey.trim())
            ? input.attendanceTrackingStartDateKey.trim()
            : existing.attendanceTrackingStartDateKey,
        leaveTrackingEnabled:
          input.leaveTrackingEnabled !== undefined
            ? Boolean(input.leaveTrackingEnabled)
            : Boolean(existing.leaveTrackingEnabled),
        defaultClPerYear:
          input.defaultClPerYear !== undefined
            ? Math.max(0, Math.round(toNumber(input.defaultClPerYear)))
            : existing.defaultClPerYear,
        defaultSlPerYear:
          input.defaultSlPerYear !== undefined
            ? Math.max(0, Math.round(toNumber(input.defaultSlPerYear)))
            : existing.defaultSlPerYear,
        defaultElPerYear:
          input.defaultElPerYear !== undefined
            ? Math.max(0, Math.round(toNumber(input.defaultElPerYear)))
            : existing.defaultElPerYear,
        defaultPayslipNote:
          input.defaultPayslipNote !== undefined
            ? input.defaultPayslipNote
            : existing.defaultPayslipNote,
        updatedById: actor.userId,
      },
    });

    await writePayrollAudit(activeDb, {
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "POLICY_UPDATED",
      summary: "Updated company payroll policy configuration.",
      metadata: {
        lwpDeductionBasis: updated.lwpDeductionBasis,
        weeklyOffDays: updated.weeklyOffDays,
      },
    });

    return updated;
  }

  static async listHolidays(year?: number, month?: number) {
    const where: any = {};
    if (year) where.year = year;
    if (month) where.month = month;
    return activeDb.payrollHoliday.findMany({
      where,
      orderBy: { dateKey: "asc" },
    });
  }

  static async upsertHoliday(
    input: { dateKey: string; name: string; isPaid?: boolean; notes?: string },
    actor: { userId: string; email?: string | null }
  ) {
    const match = input.dateKey.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      throw new Error("Holiday date must be in YYYY-MM-DD format.");
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (!input.name.trim()) {
      throw new Error("Holiday name is required.");
    }

    const holiday = await activeDb.payrollHoliday.upsert({
      where: { dateKey: input.dateKey.trim() },
      update: {
        name: input.name.trim(),
        isPaid: input.isPaid ?? true,
        notes: input.notes?.trim() || null,
      },
      create: {
        dateKey: input.dateKey.trim(),
        name: input.name.trim(),
        year,
        month,
        isPaid: input.isPaid ?? true,
        notes: input.notes?.trim() || null,
        createdBy: actor.userId,
      },
    });

    await writePayrollAudit(activeDb, {
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "HOLIDAY_UPSERTED",
      summary: `Configured public holiday "${holiday.name}" on ${holiday.dateKey}.`,
    });

    return holiday;
  }

  static async deleteHoliday(holidayId: string, actor: { userId: string; email?: string | null }) {
    const deleted = await activeDb.payrollHoliday.delete({
      where: { id: holidayId },
    });
    await writePayrollAudit(activeDb, {
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: "HOLIDAY_DELETED",
      summary: `Removed public holiday "${deleted.name}" (${deleted.dateKey}).`,
    });
    return { success: true };
  }

  // ------------------------------------------------------------------
  // 2. EMPLOYEE SALARY STRUCTURE & REVISION HISTORY
  // ------------------------------------------------------------------
  static async listEmployeesWithSalaryStructures() {
    const employees = await activeDb.employee.findMany({
      orderBy: [{ status: "asc" }, { employeeId: "asc" }],
      include: {
        salaryStructure: {
          include: {
            revisions: {
              orderBy: { createdAt: "desc" },
              take: 10,
            },
          },
        },
      },
    });

    return employees.map((emp: any) => ({
      id: emp.id,
      employeeId: emp.employeeId,
      name: `${emp.firstName} ${emp.lastName}`.trim(),
      firstName: emp.firstName,
      lastName: emp.lastName,
      designation: emp.designation,
      joiningDate: emp.joiningDate || null,
      createdAt: emp.createdAt,
      email: emp.email,
      contactNumber: emp.contactNumber,
      status: emp.status,
      salaryStructure: emp.salaryStructure
        ? {
            ...emp.salaryStructure,
            basicSalary: toNumber(emp.salaryStructure.basicSalary),
            hra: toNumber(emp.salaryStructure.hra),
            conveyanceAllowance: toNumber(emp.salaryStructure.conveyanceAllowance),
            mobileAllowance: toNumber(emp.salaryStructure.mobileAllowance),
            raincoatAllowance: toNumber(emp.salaryStructure.raincoatAllowance),
            medicalAllowance: toNumber(emp.salaryStructure.medicalAllowance),
            specialAllowance: toNumber(emp.salaryStructure.specialAllowance),
            otherAllowance: toNumber(emp.salaryStructure.otherAllowance),
            grossMonthlySalary: toNumber(emp.salaryStructure.grossMonthlySalary),
            pfEmployeeAmount: toNumber(emp.salaryStructure.pfEmployeeAmount),
            pfEmployerAmount: toNumber(emp.salaryStructure.pfEmployerAmount),
            esiEmployeeAmount: toNumber(emp.salaryStructure.esiEmployeeAmount),
            esiEmployerAmount: toNumber(emp.salaryStructure.esiEmployerAmount),
            ptAmount: toNumber(emp.salaryStructure.ptAmount),
            tdsAmount: toNumber(emp.salaryStructure.tdsAmount),
            maskedAccountNumber: maskBankAccount(emp.salaryStructure.accountNumber),
            maskedAadhaarNumber: maskAadhaarNumber(emp.salaryStructure.aadhaarNumber),
            revisions: (emp.salaryStructure.revisions || []).map((rev: any) => ({
              ...rev,
              previousGross: rev.previousGross !== null ? toNumber(rev.previousGross) : null,
              newGross: toNumber(rev.newGross),
            })),
          }
        : null,
    }));
  }

  static async saveEmployeeSalaryStructure(
    input: {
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
    },
    actor: { userId: string; email?: string | null }
  ) {
    const employee = await activeDb.employee.findUnique({
      where: { id: input.employeeId },
      include: { salaryStructure: true },
    });
    if (!employee) {
      throw new Error("Employee record not found.");
    }

    const components = {
      basicSalary: Math.max(0, roundINR(toNumber(input.basicSalary))),
      hra: Math.max(0, roundINR(toNumber(input.hra))),
      conveyanceAllowance: Math.max(0, roundINR(toNumber(input.conveyanceAllowance))),
      mobileAllowance: Math.max(0, roundINR(toNumber(input.mobileAllowance))),
      raincoatAllowance: Math.max(0, roundINR(toNumber(input.raincoatAllowance))),
      medicalAllowance: Math.max(0, roundINR(toNumber(input.medicalAllowance))),
      specialAllowance: Math.max(0, roundINR(toNumber(input.specialAllowance))),
      otherAllowance: Math.max(0, roundINR(toNumber(input.otherAllowance))),
    };

    const grossMonthlySalary = computeFixedMonthlyGross(components);
    if (grossMonthlySalary <= 0) {
      throw new Error("Monthly fixed gross salary must be greater than zero.");
    }

    const effectiveFromDate = input.effectiveFrom ? new Date(input.effectiveFrom) : new Date();

    const existing = employee.salaryStructure;
    const previousGross = existing ? toNumber(existing.grossMonthlySalary) : null;

    // Note: Do NOT store/overwrite duplicate dateOfJoining here; Employee.joiningDate is single source of truth.
    const payload = {
      department: input.department?.trim() || null,
      employmentType: "FULL_TIME_MONTHLY",
      payBasis: "MONTHLY_FIXED",
      bankName: input.bankName?.trim() || null,
      accountHolderName: input.accountHolderName?.trim() || null,
      accountNumber: input.accountNumber?.trim() || null,
      ifscCode: input.ifscCode?.trim().toUpperCase() || null,
      upiId: input.upiId?.trim() || null,
      panNumber: input.panNumber?.trim().toUpperCase() || null,
      uanNumber: input.uanNumber?.replace(/\s+/g, "").trim() || null,
      aadhaarNumber: input.aadhaarNumber?.replace(/\s+/g, "").trim() || null,
      epfNumber: input.epfNumber?.trim().toUpperCase() || null,
      esicNumber: input.esicNumber?.trim().toUpperCase() || null,
      paymentPreference: input.paymentPreference || "BANK_TRANSFER",
      ...components,
      grossMonthlySalary,
      pfApplicable: Boolean(input.pfApplicable),
      pfEmployeeAmount: input.pfApplicable ? Math.max(0, roundINR(toNumber(input.pfEmployeeAmount))) : 0,
      pfEmployerAmount: input.pfApplicable ? Math.max(0, roundINR(toNumber(input.pfEmployerAmount))) : 0,
      esiApplicable: Boolean(input.esiApplicable),
      esiEmployeeAmount: input.esiApplicable ? Math.max(0, roundINR(toNumber(input.esiEmployeeAmount))) : 0,
      esiEmployerAmount: input.esiApplicable ? Math.max(0, roundINR(toNumber(input.esiEmployerAmount))) : 0,
      ptApplicable: Boolean(input.ptApplicable),
      ptAmount: input.ptApplicable ? Math.max(0, roundINR(toNumber(input.ptAmount))) : 0,
      tdsApplicable: Boolean(input.tdsApplicable),
      tdsAmount: input.tdsApplicable ? Math.max(0, roundINR(toNumber(input.tdsAmount))) : 0,
      paidLeaveQuotaAnnual: Math.max(0, Math.round(toNumber(input.paidLeaveQuotaAnnual ?? 0))),
      effectiveFrom: isNaN(effectiveFromDate.getTime()) ? new Date() : effectiveFromDate,
      isActive: input.isActive ?? true,
      notes: input.notes?.trim() || null,
      updatedById: actor.userId,
    };

    const result = await activeDb.$transaction(async (tx: any) => {
      const saved = existing
        ? await tx.employeeSalaryStructure.update({
            where: { id: existing.id },
            data: payload,
          })
        : await tx.employeeSalaryStructure.create({
            data: {
              employeeId: employee.id,
              ...payload,
            },
          });

      await tx.salaryRevision.create({
        data: {
          salaryStructureId: saved.id,
          employeeId: employee.id,
          previousGross,
          newGross: grossMonthlySalary,
          effectiveFrom: payload.effectiveFrom,
          reason:
            input.revisionReason?.trim() ||
            (existing ? "Monthly salary structure revised" : "Initial salary structure setup"),
          componentsSnapshot: {
            ...components,
            grossMonthlySalary,
            pfApplicable: payload.pfApplicable,
            pfEmployeeAmount: payload.pfEmployeeAmount,
            esiApplicable: payload.esiApplicable,
            esiEmployeeAmount: payload.esiEmployeeAmount,
            ptApplicable: payload.ptApplicable,
            ptAmount: payload.ptAmount,
            tdsApplicable: payload.tdsApplicable,
            tdsAmount: payload.tdsAmount,
          },
          changedById: actor.userId,
          changedByEmail: actor.email || null,
        },
      });

      await writePayrollAudit(tx, {
        employeeId: employee.id,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: existing ? "SALARY_STRUCTURE_REVISED" : "SALARY_STRUCTURE_CREATED",
        summary: `${existing ? "Revised" : "Configured"} monthly salary structure for ${employee.employeeId} (${employee.firstName} ${employee.lastName}).`,
        metadata: {
          employeeCode: employee.employeeId,
          effectiveFrom: payload.effectiveFrom.toISOString(),
        },
      });

      return saved;
    });

    return result;
  }

  // ------------------------------------------------------------------
  // 3. MONTHLY PAYROLL PREPARATION & DRAFT WORKFLOW
  // ------------------------------------------------------------------
  static async listPayrollPeriods() {
    const periods = await activeDb.payrollPeriod.findMany({
      orderBy: [{ year: "desc" }, { month: "desc" }],
      include: {
        _count: {
          select: {
            entries: true,
            payslips: true,
          },
        },
      },
    });

    return periods.map((p: any) => ({
      ...p,
      totalGrossPay: toNumber(p.totalGrossPay),
      totalDeductions: toNumber(p.totalDeductions),
      totalNetPay: toNumber(p.totalNetPay),
      totalPaidAmount: toNumber(p.totalPaidAmount),
    }));
  }

  static async getPayrollPeriodDetails(
    periodId: string,
    cached?: { policy?: any; holidays?: any[]; activeEmployees?: any[] }
  ) {
    const period = await activeDb.payrollPeriod.findUnique({
      where: { id: periodId },
      include: {
        entries: {
          include: {
            employee: {
              include: {
                salaryStructure: true,
              },
            },
            adjustments: {
              orderBy: { createdAt: "asc" },
            },
            payslip: {
              include: {
                emailLogs: {
                  orderBy: { createdAt: "desc" },
                  take: 5,
                },
              },
            },
            payments: {
              orderBy: { paymentDate: "desc" },
            },
          },
          orderBy: {
            employee: { employeeId: "asc" },
          },
        },
        auditLogs: {
          orderBy: { createdAt: "desc" },
          take: 50,
        },
      },
    });

    if (!period) return null;

    const [policy, holidays, activeSalariedEmployees] = await Promise.all([
      cached?.policy ? Promise.resolve(cached.policy) : this.getOrCreatePolicy(),
      cached?.holidays
        ? Promise.resolve(
            cached.holidays.filter((h: any) => h.year === period.year && h.month === period.month)
          )
        : this.listHolidays(period.year, period.month),
      cached?.activeEmployees
        ? Promise.resolve(
            cached.activeEmployees.filter((emp: any) => emp.status === "ACTIVE" && emp.salaryStructure?.isActive)
          )
        : activeDb.employee.findMany({
            where: {
              status: "ACTIVE",
              salaryStructure: { is: { isActive: true } },
            },
            select: {
              id: true,
              employeeId: true,
              firstName: true,
              lastName: true,
              designation: true,
            },
            orderBy: [{ designation: "asc" }, { employeeId: "asc" }],
          }),
    ]);

    const formatEntry = (entry: any) => {
      const s = entry.employee?.salaryStructure || null;
      const pfApplicable = Boolean(s?.pfApplicable);
      const esiApplicable = Boolean(s?.esiApplicable);
      const ptApplicable = Boolean(s?.ptApplicable);
      const tdsApplicable = Boolean(s?.tdsApplicable);
      const pfDeduction = toNumber(entry.pfDeduction);
      const esiDeduction = toNumber(entry.esiDeduction);
      const ptDeduction = toNumber(entry.ptDeduction);
      const tdsDeduction = toNumber(entry.tdsDeduction);
      const lwpDeduction = toNumber(entry.lwpDeduction);
      const advanceDeduction = toNumber(entry.advanceDeduction);
      const loanDeduction = toNumber(entry.loanDeduction);
      const penaltyDeduction = toNumber(entry.penaltyDeduction);
      const otherDeduction = toNumber(entry.otherDeduction);
      const totalStatutoryDeductions = roundINR(pfDeduction + esiDeduction + ptDeduction + tdsDeduction);
      const totalOtherDeductions = roundINR(
        lwpDeduction + advanceDeduction + loanDeduction + penaltyDeduction + otherDeduction
      );
      const reimbursementAmount = toNumber(entry.reimbursementAmount);
      const grossSalary = toNumber(entry.grossSalary);
      const missingStatutoryConfig: string[] = [];
      if (pfApplicable && pfDeduction <= 0) {
        missingStatutoryConfig.push(
          "PF Applicable is enabled, but monthly Employee PF amount is ₹0 (no statutory rate/amount configured)"
        );
      }
      if (esiApplicable && esiDeduction <= 0) {
        missingStatutoryConfig.push(
          "ESI Applicable is enabled, but monthly Employee ESI amount is ₹0 (no statutory rate/amount configured)"
        );
      }
      if (ptApplicable && ptDeduction <= 0) {
        missingStatutoryConfig.push(
          "Professional Tax (PT) is enabled, but monthly PT amount is ₹0 (no statutory slab/amount configured)"
        );
      }
      if (tdsApplicable && tdsDeduction <= 0) {
        missingStatutoryConfig.push(
          "TDS Applicable is enabled, but monthly TDS amount is ₹0 (no statutory rate/amount configured)"
        );
      }

      return {
        ...entry,
        paidDays: resolveEffectivePaidDays(entry.paidDays, entry.calendarDays),
        paidDaysManualOverride: Boolean(entry.paidDaysManualOverride),
        perDayRate: toNumber(entry.perDayRate),
        basicSalary: toNumber(entry.basicSalary),
        hra: toNumber(entry.hra),
        conveyanceAllowance: toNumber(entry.conveyanceAllowance),
        mobileAllowance: toNumber(entry.mobileAllowance),
        raincoatAllowance: toNumber(entry.raincoatAllowance),
        medicalAllowance: toNumber(entry.medicalAllowance),
        specialAllowance: toNumber(entry.specialAllowance),
        otherAllowance: toNumber(entry.otherAllowance),
        overtimeAmount: toNumber(entry.overtimeAmount),
        extraDutyAmount: toNumber(entry.extraDutyAmount),
        bonusAmount: toNumber(entry.bonusAmount),
        incentiveAmount: toNumber(entry.incentiveAmount),
        arrearsAmount: toNumber(entry.arrearsAmount),
        reimbursementAmount,
        otherEarningsAmount: toNumber(entry.otherEarningsAmount),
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
        grossSalary,
        taxableGrossEarnings: roundINR(Math.max(0, grossSalary - reimbursementAmount)),
        totalDeductions: toNumber(entry.totalDeductions),
        netPay: toNumber(entry.netPay),
        paidAmount: toNumber(entry.paidAmount),
        balanceAmount: toNumber(entry.balanceAmount),
        statutoryConfig: {
          pfApplicable,
          esiApplicable,
          ptApplicable,
          tdsApplicable,
        },
        missingStatutoryConfig,
        employeeName: `${entry.employee.firstName} ${entry.employee.lastName}`.trim(),
        employeeCode: entry.employee.employeeId,
        designation: entry.employee.designation,
        department: s?.department || "Operations",
        maskedAccountNumber: maskBankAccount(s?.accountNumber),
        paymentPreference: s?.paymentPreference || "BANK_TRANSFER",
        employee: {
          id: entry.employee.id,
          employeeId: entry.employee.employeeId,
          firstName: entry.employee.firstName,
          lastName: entry.employee.lastName,
          designation: entry.employee.designation,
          joiningDate: entry.employee.joiningDate || null,
          email: entry.employee.email,
          status: entry.employee.status,
        },
        adjustments: (entry.adjustments || []).map((a: any) => ({
          ...a,
          amount: toNumber(a.amount),
        })),
        payments: (entry.payments || []).map((pay: any) => ({
          ...pay,
          amount: toNumber(pay.amount),
        })),
      };
    };

    const activeEntries = period.entries
      .filter((e: any) => !e.isVoided)
      .map(formatEntry)
      .sort((a: any, b: any) => {
        const dCmp = a.designation.localeCompare(b.designation);
        return dCmp !== 0 ? dCmp : a.employeeCode.localeCompare(b.employeeCode);
      });

    const voidedEntries = period.entries.filter((e: any) => Boolean(e.isVoided)).map(formatEntry);
    const activeEntryEmpIds = new Set(activeEntries.map((e: any) => e.employeeId));
    const missingEmployees = activeSalariedEmployees
      .filter((emp: any) => !activeEntryEmpIds.has(emp.id))
      .map((emp: any) => ({
        id: emp.id,
        employeeId: emp.employeeId,
        name: `${emp.firstName} ${emp.lastName}`.trim(),
        designation: emp.designation,
      }));

    return {
      ...period,
      totalGrossPay: toNumber(period.totalGrossPay),
      totalDeductions: toNumber(period.totalDeductions),
      totalNetPay: toNumber(period.totalNetPay),
      totalPaidAmount: toNumber(period.totalPaidAmount),
      policy,
      holidays,
      entries: activeEntries,
      voidedEntries,
      missingEmployees,
    };
  }

  static async prepareOrRefreshPayrollPeriod(
    input: { year: number; month: number; todayISTOverride?: string },
    actor: { userId: string; email?: string | null }
  ) {
    const bounds = getMonthBoundsIST(input.year, input.month);
    const policy = await this.getOrCreatePolicy();
    const companyWeeklyOffs = parseWeeklyOffDays(policy.weeklyOffDays, [0]);
    const lwpBasis = (policy.lwpDeductionBasis || "CALENDAR_DAYS") as LwpDeductionBasis;

    const existingPeriod = await activeDb.payrollPeriod.findUnique({
      where: { monthKey: bounds.monthKey },
      include: {
        entries: {
          include: { adjustments: true },
        },
      },
    });

    if (existingPeriod && APPROVED_OR_LATER_STATUSES.has(existingPeriod.status)) {
      throw new Error(
        `Payroll for ${bounds.periodLabel} is already ${existingPeriod.status} and locked against recalculation.`
      );
    }

    const activeEmployees = await activeDb.employee.findMany({
      where: {
        status: "ACTIVE",
        salaryStructure: {
          is: { isActive: true },
        },
      },
      include: {
        salaryStructure: true,
      },
      orderBy: { employeeId: "asc" },
    });

    if (activeEmployees.length === 0) {
      throw new Error(
        "No active employees have an active monthly salary structure configured yet. Configure employee salaries first."
      );
    }

    const employeeIds = activeEmployees.map((e: any) => e.id);
    const weeklyOffOverrides = new Map<string, number[]>();
    for (const emp of activeEmployees) {
      if (Array.isArray(emp.salaryStructure?.weeklyOffOverride)) {
        weeklyOffOverrides.set(
          emp.id,
          parseWeeklyOffDays(emp.salaryStructure.weeklyOffOverride, companyWeeklyOffs, true)
        );
      }
    }

    const existingEntryByEmp = new Map<string, any>();
    const maxRevisionByEmp = new Map<string, number>();
    const reviewedUnapprovedMap = new Map<string, number>();
    if (existingPeriod) {
      for (const entry of existingPeriod.entries) {
        const rev = entry.revision || 1;
        maxRevisionByEmp.set(entry.employeeId, Math.max(maxRevisionByEmp.get(entry.employeeId) || 0, rev));
        if (entry.isVoided) continue;
        existingEntryByEmp.set(entry.employeeId, entry);
        reviewedUnapprovedMap.set(entry.employeeId, entry.reviewedUnapprovedDeductDays || 0);
      }
    }

    const attendanceMap = await aggregateMonthlyAttendanceForEmployees({
      year: input.year,
      month: input.month,
      employeeIds,
      companyWeeklyOffDays: companyWeeklyOffs,
      employeeWeeklyOffOverrides: weeklyOffOverrides,
      existingReviewedUnapprovedMap: reviewedUnapprovedMap,
      attendanceTrackingEnabled: Boolean(policy.attendanceTrackingEnabled),
      leaveTrackingEnabled: Boolean(policy.leaveTrackingEnabled),
      attendanceTrackingStartDateKey: policy.attendanceTrackingStartDateKey,
      todayISTOverride: input.todayISTOverride,
      prismaClient: activeDb,
    });

    const holidays = await this.listHolidays(input.year, input.month);

    const periodId = await activeDb.$transaction(async (tx: any) => {
      const period = existingPeriod
        ? await tx.payrollPeriod.update({
            where: { id: existingPeriod.id },
            data: {
              status: existingPeriod.status === "PENDING_APPROVAL" ? "PENDING_APPROVAL" : "CALCULATED",
              policySnapshot: {
                lwpDeductionBasis: lwpBasis,
                weeklyOffDays: companyWeeklyOffs,
                holidays: holidays.map((h: any) => ({ dateKey: h.dateKey, name: h.name, isPaid: h.isPaid })),
              },
              preparedById: actor.userId,
              preparedAt: new Date(),
            },
          })
        : await tx.payrollPeriod.create({
            data: {
              year: bounds.year,
              month: bounds.month,
              monthKey: bounds.monthKey,
              periodLabel: bounds.periodLabel,
              periodStart: bounds.periodStart,
              periodEnd: bounds.periodEnd,
              totalCalendarDays: bounds.totalCalendarDays,
              status: "CALCULATED",
              policySnapshot: {
                lwpDeductionBasis: lwpBasis,
                weeklyOffDays: companyWeeklyOffs,
                holidays: holidays.map((h: any) => ({ dateKey: h.dateKey, name: h.name, isPaid: h.isPaid })),
              },
              preparedById: actor.userId,
              preparedAt: new Date(),
            },
          });

      for (const emp of activeEmployees) {
        const s = emp.salaryStructure;
        const att = attendanceMap.get(emp.id)!;
        const prevEntry = existingEntryByEmp.get(emp.id);
        const existingAdjustments = (prevEntry?.adjustments || []).map((a: any) => ({
          type: a.type as AdjustmentType,
          category: a.category as AdjustmentCategory,
          title: a.title,
          amount: toNumber(a.amount),
          reason: a.reason,
        }));

        const entryAttendanceReviewed =
          att.unmarkedDays === 0 && att.pendingLeaveDays === 0
            ? true
            : prevEntry?.attendanceReviewed ?? false;

        const entryPaidDaysManualOverride = Boolean(
          prevEntry &&
            prevEntry.paidDaysManualOverride &&
            prevEntry.paidDays !== null &&
            prevEntry.paidDays !== undefined
        );
        const entryPaidDays = entryPaidDaysManualOverride
          ? resolveEffectivePaidDays(prevEntry.paidDays, att.calendarDays)
          : att.calendarDays;

        const calc = calculateMonthlyPayroll({
          components: {
            basicSalary: toNumber(s.basicSalary),
            hra: toNumber(s.hra),
            conveyanceAllowance: toNumber(s.conveyanceAllowance),
            mobileAllowance: toNumber(s.mobileAllowance),
            raincoatAllowance: toNumber(s.raincoatAllowance),
            medicalAllowance: toNumber(s.medicalAllowance),
            specialAllowance: toNumber(s.specialAllowance),
            otherAllowance: toNumber(s.otherAllowance),
          },
          statutory: {
            pfApplicable: Boolean(s.pfApplicable),
            pfEmployeeAmount: toNumber(s.pfEmployeeAmount),
            pfEmployerAmount: toNumber(s.pfEmployerAmount),
            esiApplicable: Boolean(s.esiApplicable),
            esiEmployeeAmount: toNumber(s.esiEmployeeAmount),
            esiEmployerAmount: toNumber(s.esiEmployerAmount),
            ptApplicable: Boolean(s.ptApplicable),
            ptAmount: toNumber(s.ptAmount),
            tdsApplicable: Boolean(s.tdsApplicable),
            tdsAmount: toNumber(s.tdsAmount),
          },
          attendance: {
            ...att,
            paidDays: entryPaidDays,
            attendanceReviewed: entryAttendanceReviewed,
          },
          adjustments: existingAdjustments,
          lwpDeductionBasis: lwpBasis,
        });

        const paidAmount = prevEntry ? toNumber(prevEntry.paidAmount) : 0;
        const balanceAmount = Math.max(0, roundINR(calc.netPay - paidAmount));

        const entryData = {
          salaryStructureId: s.id,
          calendarDays: att.calendarDays,
          paidDays: entryPaidDays,
          paidDaysManualOverride: entryPaidDaysManualOverride,
          presentDays: att.presentDays,
          preTrackingDays: att.preTrackingDays || 0,
          weeklyOffDays: att.weeklyOffDays,
          holidayDays: att.holidayDays,
          paidLeaveDays: att.paidLeaveDays,
          unpaidLeaveDays: att.unpaidLeaveDays,
          pendingLeaveDays: att.pendingLeaveDays,
          unapprovedAbsenceDays: att.unapprovedAbsenceDays,
          reviewedUnapprovedDeductDays: att.reviewedUnapprovedDeductDays,
          totalPayableDays: calc.totalPayableDays,
          totalDutyMinutes: att.totalDutyMinutes,
          attendanceReviewed: entryAttendanceReviewed,
          perDayRate: calc.deductions.perDayRate,
          basicSalary: toNumber(s.basicSalary),
          hra: toNumber(s.hra),
          conveyanceAllowance: toNumber(s.conveyanceAllowance),
          mobileAllowance: toNumber(s.mobileAllowance),
          raincoatAllowance: toNumber(s.raincoatAllowance),
          medicalAllowance: toNumber(s.medicalAllowance),
          specialAllowance: toNumber(s.specialAllowance),
          otherAllowance: toNumber(s.otherAllowance),
          overtimeAmount: calc.variableEarnings.overtimeAmount,
          extraDutyAmount: calc.variableEarnings.extraDutyAmount,
          bonusAmount: calc.variableEarnings.bonusAmount,
          incentiveAmount: calc.variableEarnings.incentiveAmount,
          arrearsAmount: calc.variableEarnings.arrearsAmount,
          reimbursementAmount: calc.variableEarnings.reimbursementAmount,
          otherEarningsAmount: calc.variableEarnings.otherEarningsAmount,
          lwpDeduction: calc.deductions.lwpDeduction,
          pfDeduction: calc.deductions.pfDeduction,
          esiDeduction: calc.deductions.esiDeduction,
          ptDeduction: calc.deductions.ptDeduction,
          tdsDeduction: calc.deductions.tdsDeduction,
          advanceDeduction: calc.deductions.advanceDeduction,
          loanDeduction: calc.deductions.loanDeduction,
          penaltyDeduction: calc.deductions.penaltyDeduction,
          otherDeduction: calc.deductions.otherDeduction,
          grossSalary: calc.grossSalary,
          totalDeductions: calc.deductions.totalDeductions,
          netPay: calc.netPay,
          balanceAmount,
        };

        if (prevEntry) {
          await tx.payrollEntry.update({
            where: { id: prevEntry.id },
            data: entryData,
          });
        } else {
          await tx.payrollEntry.create({
            data: {
              payrollPeriodId: period.id,
              employeeId: emp.id,
              revision: (maxRevisionByEmp.get(emp.id) || 0) + 1,
              paymentStatus: "UNPAID",
              paidAmount: 0,
              ...entryData,
            },
          });
        }
      }

      await recomputePeriodTotals(tx, period.id);
      await writePayrollAudit(tx, {
        payrollPeriodId: period.id,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: existingPeriod ? "PAYROLL_RECALCULATED" : "PAYROLL_PREPARED",
        summary: `${existingPeriod ? "Recalculated" : "Prepared"} ${bounds.periodLabel} payroll for ${activeEmployees.length} employee(s).`,
        metadata: { monthKey: bounds.monthKey, employeeCount: activeEmployees.length },
      });

      return period.id;
    });

    return this.getPayrollPeriodDetails(periodId);
  }

  private static recalculateEntryFromAdjustments(
    entry: any,
    adjustments: Array<{
      type: AdjustmentType;
      category: AdjustmentCategory | string;
      title: string;
      amount: number;
      reason: string;
    }>,
    lwpBasis: LwpDeductionBasis,
    confirmedDeductDaysOverride?: number,
    attendanceReviewedOverride?: boolean,
    paidDaysOverride?: number
  ) {
    const s = entry.employee?.salaryStructure;
    const confirmedDeductDays =
      confirmedDeductDaysOverride !== undefined
        ? confirmedDeductDaysOverride
        : entry.reviewedUnapprovedDeductDays;
    const isReviewed =
      attendanceReviewedOverride !== undefined
        ? attendanceReviewedOverride
        : Boolean(entry.attendanceReviewed);
    const derivedUnmarkedDays = Math.max(
      0,
      Math.round(toNumber(entry.unapprovedAbsenceDays)) - Math.round(toNumber(confirmedDeductDays))
    );
    return calculateMonthlyPayroll({
      components: {
        basicSalary: toNumber(entry.basicSalary),
        hra: toNumber(entry.hra),
        conveyanceAllowance: toNumber(entry.conveyanceAllowance),
        mobileAllowance: toNumber(entry.mobileAllowance),
        raincoatAllowance: toNumber(entry.raincoatAllowance),
        medicalAllowance: toNumber(entry.medicalAllowance),
        specialAllowance: toNumber(entry.specialAllowance),
        otherAllowance: toNumber(entry.otherAllowance),
      },
      statutory: {
        pfApplicable: Boolean(s?.pfApplicable),
        pfEmployeeAmount: entry.isLocked
          ? toNumber(entry.pfDeduction)
          : s
          ? toNumber(s.pfEmployeeAmount)
          : toNumber(entry.pfDeduction),
        pfEmployerAmount: toNumber(s?.pfEmployerAmount),
        esiApplicable: Boolean(s?.esiApplicable),
        esiEmployeeAmount: entry.isLocked
          ? toNumber(entry.esiDeduction)
          : s
          ? toNumber(s.esiEmployeeAmount)
          : toNumber(entry.esiDeduction),
        esiEmployerAmount: toNumber(s?.esiEmployerAmount),
        ptApplicable: Boolean(s?.ptApplicable),
        ptAmount: entry.isLocked
          ? toNumber(entry.ptDeduction)
          : s
          ? toNumber(s.ptAmount)
          : toNumber(entry.ptDeduction),
        tdsApplicable: Boolean(s?.tdsApplicable),
        tdsAmount: entry.isLocked
          ? toNumber(entry.tdsDeduction)
          : s
          ? toNumber(s.tdsAmount)
          : toNumber(entry.tdsDeduction),
      },
      attendance: {
        calendarDays: entry.calendarDays,
        paidDays:
          paidDaysOverride !== undefined
            ? resolveEffectivePaidDays(paidDaysOverride, entry.calendarDays)
            : resolveEffectivePaidDays(entry.paidDays, entry.calendarDays),
        presentDays: entry.presentDays,
        weeklyOffDays: entry.weeklyOffDays,
        holidayDays: entry.holidayDays,
        paidLeaveDays: entry.paidLeaveDays,
        unpaidLeaveDays: entry.unpaidLeaveDays,
        pendingLeaveDays: entry.pendingLeaveDays,
        unapprovedAbsenceDays: entry.unapprovedAbsenceDays,
        unmarkedDays: derivedUnmarkedDays,
        reviewedUnapprovedDeductDays: confirmedDeductDays,
        attendanceReviewed: isReviewed,
        totalDutyMinutes: entry.totalDutyMinutes,
      },
      adjustments,
      lwpDeductionBasis: lwpBasis,
    });
  }

  static async reviewEntryAttendance(
    input: {
      payrollEntryId: string;
      reviewedUnapprovedDeductDays: number;
      attendanceReviewNotes?: string;
    },
    actor: { userId: string; email?: string | null }
  ) {
    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: input.payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: { include: { salaryStructure: true } },
        adjustments: true,
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Voided payroll entries cannot be edited.");
    if (entry.isLocked) {
      throw new Error("Approved payroll entries are locked and cannot be edited.");
    }

    const confirmedDeductDays = Math.max(
      0,
      Math.min(entry.unapprovedAbsenceDays, Math.round(input.reviewedUnapprovedDeductDays))
    );

    const policy = await this.getOrCreatePolicy();
    const lwpBasis = (policy.lwpDeductionBasis || "CALENDAR_DAYS") as LwpDeductionBasis;

    const calc = this.recalculateEntryFromAdjustments(
      entry,
      entry.adjustments.map((a: any) => ({
        type: a.type,
        category: a.category,
        title: a.title,
        amount: toNumber(a.amount),
        reason: a.reason,
      })),
      lwpBasis,
      confirmedDeductDays,
      true
    );

    await activeDb.$transaction(async (tx: any) => {
      await tx.payrollEntry.update({
        where: { id: entry.id },
        data: {
          reviewedUnapprovedDeductDays: confirmedDeductDays,
          totalPayableDays: calc.totalPayableDays,
          attendanceReviewed: true,
          attendanceReviewNotes: input.attendanceReviewNotes?.trim() || null,
          perDayRate: calc.deductions.perDayRate,
          lwpDeduction: calc.deductions.lwpDeduction,
          pfDeduction: calc.deductions.pfDeduction,
          esiDeduction: calc.deductions.esiDeduction,
          ptDeduction: calc.deductions.ptDeduction,
          tdsDeduction: calc.deductions.tdsDeduction,
          grossSalary: calc.grossSalary,
          totalDeductions: calc.deductions.totalDeductions,
          netPay: calc.netPay,
          balanceAmount: Math.max(0, roundINR(calc.netPay - toNumber(entry.paidAmount))),
        },
      });
      await recomputePeriodTotals(tx, entry.payrollPeriodId);
      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "ATTENDANCE_DISCREPANCY_REVIEWED",
        summary: `Reviewed attendance for ${entry.employee.employeeId}: confirmed ${confirmedDeductDays} unpaid absence day(s).`,
        metadata: { confirmedDeductDays, notes: input.attendanceReviewNotes || null },
      });
    });

    return { success: true };
  }

  /**
   * Saves an administrator-controlled Paid Days value against an individual
   * employee and payroll period, validates bounds (0..calendarDays), recalculates
   * salary & period totals, and records dual audit trails (PayrollAuditLog + AttendanceCorrectionLog).
   */
  static async updateEntryPaidDays(
    input: {
      payrollEntryId: string;
      paidDays: number;
      reason: string;
      resetToDefault?: boolean;
    },
    actor: { userId: string; email?: string | null }
  ) {
    const cleanReason = (input.reason || "").trim();
    if (cleanReason.length < 3) {
      throw new Error("A reason (at least 3 characters) is required to update Paid Days.");
    }

    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: input.payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: { include: { salaryStructure: true } },
        adjustments: true,
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Voided payroll entries cannot be edited.");
    if (entry.isLocked) {
      throw new Error(
        `Payroll for ${entry.payrollPeriod.periodLabel} is approved and locked. Void and regenerate the entry before editing Paid Days.`
      );
    }

    const maxMonthDays =
      Math.round(toNumber(entry.calendarDays)) ||
      getMonthBoundsIST(entry.payrollPeriod.year, entry.payrollPeriod.month).totalCalendarDays;

    let nextPaidDays: number;
    let nextManualOverride: boolean;
    if (input.resetToDefault) {
      nextPaidDays = maxMonthDays;
      nextManualOverride = false;
    } else {
      if (typeof input.paidDays !== "number" || !Number.isFinite(input.paidDays)) {
        throw new Error("Paid Days must be a valid numeric value.");
      }
      if (input.paidDays < 0) {
        throw new Error("Paid Days cannot be negative.");
      }
      if (input.paidDays > maxMonthDays) {
        throw new Error(
          `Paid Days (${input.paidDays}) cannot exceed ${maxMonthDays} calendar days for ${entry.payrollPeriod.periodLabel}.`
        );
      }
      nextPaidDays = roundINR(input.paidDays);
      nextManualOverride = true;
    }

    const prevPaidDays = resolveEffectivePaidDays(entry.paidDays, maxMonthDays);
    const prevNetPay = toNumber(entry.netPay);
    const policy = await this.getOrCreatePolicy();
    const lwpBasis = (policy.lwpDeductionBasis || "CALENDAR_DAYS") as LwpDeductionBasis;

    const calc = this.recalculateEntryFromAdjustments(
      entry,
      (entry.adjustments || []).map((a: any) => ({
        type: a.type,
        category: a.category,
        title: a.title,
        amount: toNumber(a.amount),
        reason: a.reason,
      })),
      lwpBasis,
      undefined,
      undefined,
      nextPaidDays
    );

    const employeeName = `${entry.employee.firstName} ${entry.employee.lastName}`.trim();
    const updatedAtISO = new Date().toISOString();

    await activeDb.$transaction(async (tx: any) => {
      await tx.payrollEntry.update({
        where: { id: entry.id },
        data: {
          paidDays: nextPaidDays,
          paidDaysManualOverride: nextManualOverride,
          perDayRate: calc.deductions.perDayRate,
          lwpDeduction: calc.deductions.lwpDeduction,
          pfDeduction: calc.deductions.pfDeduction,
          esiDeduction: calc.deductions.esiDeduction,
          ptDeduction: calc.deductions.ptDeduction,
          tdsDeduction: calc.deductions.tdsDeduction,
          grossSalary: calc.grossSalary,
          totalDeductions: calc.deductions.totalDeductions,
          netPay: calc.netPay,
          balanceAmount: Math.max(0, roundINR(calc.netPay - toNumber(entry.paidAmount))),
        },
      });

      await recomputePeriodTotals(tx, entry.payrollPeriodId);

      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "PAID_DAYS_UPDATED",
        summary: `Updated Paid Days for ${entry.employee.employeeId} (${employeeName}) in ${entry.payrollPeriod.periodLabel} from ${prevPaidDays} to ${nextPaidDays} (month calendar days: ${maxMonthDays}). Reason: ${cleanReason}`,
        metadata: {
          employeeCode: entry.employee.employeeId,
          employeeName,
          monthKey: entry.payrollPeriod.monthKey,
          calendarDays: maxMonthDays,
          previousPaidDays: prevPaidDays,
          newPaidDays: nextPaidDays,
          resetToDefault: Boolean(input.resetToDefault),
          previousNetPay: prevNetPay,
          newNetPay: calc.netPay,
          lwpDeduction: calc.deductions.lwpDeduction,
          reason: cleanReason,
          updatedAtISO,
        },
      });

      if (typeof tx.attendanceCorrectionLog?.create === "function") {
        await tx.attendanceCorrectionLog.create({
          data: {
            employeeId: entry.employeeId,
            dateKey: `${entry.payrollPeriod.monthKey} (Paid Days)`,
            adminUserId: actor.userId,
            adminEmail: actor.email || "admin",
            reason: cleanReason,
            previousState: JSON.stringify({
              dateKey: `${entry.payrollPeriod.monthKey} (Paid Days)`,
              employeeCode: entry.employee.employeeId,
              employeeName,
              status: `Paid Days: ${prevPaidDays}`,
              paidDays: prevPaidDays,
              calendarDays: maxMonthDays,
            }),
            newState: JSON.stringify({
              dateKey: `${entry.payrollPeriod.monthKey} (Paid Days)`,
              employeeCode: entry.employee.employeeId,
              employeeName,
              status: `Paid Days: ${nextPaidDays}`,
              paidDays: nextPaidDays,
              calendarDays: maxMonthDays,
              resetToDefault: Boolean(input.resetToDefault),
            }),
          },
        });
      }
    });

    return {
      success: true,
      paidDays: nextPaidDays,
      paidDaysManualOverride: nextManualOverride,
      netPay: calc.netPay,
    };
  }

  /**
   * Controlled Void-and-Regenerate workflow for approved/locked entries (e.g. November 2026)
   * so administrators can edit Paid Days (and preserve variable adjustments & audit history)
   * without mutating locked revisions or erasing genuine payslip/payment records.
   */
  static async voidAndRegenerateWithPaidDays(
    input: {
      payrollEntryId: string;
      paidDays?: number;
      reason: string;
      resetToDefault?: boolean;
      todayISTOverride?: string;
    },
    actor: { userId: string; email?: string | null }
  ) {
    const cleanReason = (input.reason || "").trim();
    if (cleanReason.length < 3) {
      throw new Error("A reason (at least 3 characters) is required to void and regenerate.");
    }

    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: input.payrollEntryId },
      include: {
        payrollPeriod: {
          include: {
            entries: {
              select: { id: true, employeeId: true, revision: true, isVoided: true },
            },
          },
        },
        employee: { include: { salaryStructure: true } },
        adjustments: { orderBy: { createdAt: "asc" } },
        payslip: true,
        payments: true,
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Payroll entry is already voided.");

    const isLockedOrFinancial =
      Boolean(entry.isLocked) ||
      Boolean(entry.payslip) ||
      (entry.payments && entry.payments.length > 0);

    if (!isLockedOrFinancial && input.paidDays !== undefined) {
      const res = await this.updateEntryPaidDays(
        {
          payrollEntryId: entry.id,
          paidDays: input.paidDays,
          reason: cleanReason,
          resetToDefault: Boolean(input.resetToDefault),
        },
        actor
      );
      return {
        ...res,
        newEntryId: entry.id,
        revision: entry.revision || 1,
        voidedPrevious: false,
      };
    }

    const period = entry.payrollPeriod;
    const maxMonthDays =
      Math.round(toNumber(entry.calendarDays)) ||
      getMonthBoundsIST(period.year, period.month).totalCalendarDays;

    let nextPaidDays: number;
    let nextManualOverride: boolean;
    if (input.resetToDefault || input.paidDays === undefined || input.paidDays === null) {
      nextPaidDays = maxMonthDays;
      nextManualOverride = false;
    } else {
      if (typeof input.paidDays !== "number" || !Number.isFinite(input.paidDays)) {
        throw new Error("Paid Days must be a valid numeric value.");
      }
      if (input.paidDays < 0) {
        throw new Error("Paid Days cannot be negative.");
      }
      if (input.paidDays > maxMonthDays) {
        throw new Error(
          `Paid Days (${input.paidDays}) cannot exceed ${maxMonthDays} calendar days for ${period.periodLabel}.`
        );
      }
      nextPaidDays = roundINR(input.paidDays);
      nextManualOverride = true;
    }

    const employee = entry.employee;
    if (!employee || employee.status !== "ACTIVE" || !employee.salaryStructure?.isActive) {
      throw new Error("Employee must be ACTIVE with an active monthly salary structure.");
    }

    const policy = await this.getOrCreatePolicy();
    const companyWeeklyOffs = parseWeeklyOffDays(policy.weeklyOffDays, [0]);
    const lwpBasis = (policy.lwpDeductionBasis || "CALENDAR_DAYS") as LwpDeductionBasis;
    const weeklyOffOverrides = new Map<string, number[]>();
    if (Array.isArray(employee.salaryStructure.weeklyOffOverride)) {
      weeklyOffOverrides.set(
        employee.id,
        parseWeeklyOffDays(employee.salaryStructure.weeklyOffOverride, companyWeeklyOffs, true)
      );
    }

    const attendanceMap = await aggregateMonthlyAttendanceForEmployees({
      year: period.year,
      month: period.month,
      employeeIds: [employee.id],
      companyWeeklyOffDays: companyWeeklyOffs,
      employeeWeeklyOffOverrides: weeklyOffOverrides,
      attendanceTrackingEnabled: Boolean(policy.attendanceTrackingEnabled),
      leaveTrackingEnabled: Boolean(policy.leaveTrackingEnabled),
      attendanceTrackingStartDateKey: policy.attendanceTrackingStartDateKey,
      todayISTOverride: input.todayISTOverride,
      prismaClient: activeDb,
    });
    const att = attendanceMap.get(employee.id)!;
    const s = employee.salaryStructure;
    const initialAttendanceReviewed = att.unmarkedDays === 0 && att.pendingLeaveDays === 0;

    const preservedAdjustments = (entry.adjustments || [])
      .filter((a: any) => a.category !== "POST_APPROVAL_CORRECTION")
      .map((a: any) => ({
        type: a.type as AdjustmentType,
        category: a.category as AdjustmentCategory,
        title: a.title,
        amount: toNumber(a.amount),
        reason: a.reason,
        isPostApproval: false,
        idempotencyKey: a.idempotencyKey || null,
        createdById: a.createdById || actor.userId,
        createdByEmail: a.createdByEmail || actor.email || null,
      }));

    const calc = calculateMonthlyPayroll({
      components: {
        basicSalary: toNumber(s.basicSalary),
        hra: toNumber(s.hra),
        conveyanceAllowance: toNumber(s.conveyanceAllowance),
        mobileAllowance: toNumber(s.mobileAllowance),
        raincoatAllowance: toNumber(s.raincoatAllowance),
        medicalAllowance: toNumber(s.medicalAllowance),
        specialAllowance: toNumber(s.specialAllowance),
        otherAllowance: toNumber(s.otherAllowance),
      },
      statutory: {
        pfApplicable: Boolean(s.pfApplicable),
        pfEmployeeAmount: toNumber(s.pfEmployeeAmount),
        pfEmployerAmount: toNumber(s.pfEmployerAmount),
        esiApplicable: Boolean(s.esiApplicable),
        esiEmployeeAmount: toNumber(s.esiEmployeeAmount),
        esiEmployerAmount: toNumber(s.esiEmployerAmount),
        ptApplicable: Boolean(s.ptApplicable),
        ptAmount: toNumber(s.ptAmount),
        tdsApplicable: Boolean(s.tdsApplicable),
        tdsAmount: toNumber(s.tdsAmount),
      },
      attendance: {
        ...att,
        paidDays: nextPaidDays,
        attendanceReviewed: initialAttendanceReviewed,
      },
      adjustments: preservedAdjustments,
      lwpDeductionBasis: lwpBasis,
    });

    const empEntries = (period.entries || []).filter((e: any) => e.employeeId === employee.id);
    const nextRevision =
      empEntries.reduce((max: number, e: any) => Math.max(max, e.revision || 1), entry.revision || 1) + 1;
    const prevPaidDays = resolveEffectivePaidDays(entry.paidDays, maxMonthDays);
    const employeeName = `${employee.firstName} ${employee.lastName}`.trim();
    const now = new Date();

    const created = await activeDb.$transaction(async (tx: any) => {
      await tx.payrollEntry.update({
        where: { id: entry.id },
        data: {
          isVoided: true,
          entryStatus: "VOIDED",
          voidedAt: now,
          voidedById: actor.userId,
          voidReason: cleanReason,
        },
      });

      if (entry.payslip && !entry.payslip.isVoided) {
        await tx.payslip.update({
          where: { id: entry.payslip.id },
          data: {
            isVoided: true,
            voidedAt: now,
            voidReason: cleanReason,
            referenceNumber: `${entry.payslip.referenceNumber}-VOID-${entry.payslip.version || entry.revision || 1}`,
          },
        });
      }

      const row = await tx.payrollEntry.create({
        data: {
          payrollPeriodId: period.id,
          employeeId: employee.id,
          revision: nextRevision,
          salaryStructureId: s.id,
          calendarDays: att.calendarDays,
          paidDays: nextPaidDays,
          paidDaysManualOverride: nextManualOverride,
          presentDays: att.presentDays,
          preTrackingDays: att.preTrackingDays || 0,
          weeklyOffDays: att.weeklyOffDays,
          holidayDays: att.holidayDays,
          paidLeaveDays: att.paidLeaveDays,
          unpaidLeaveDays: att.unpaidLeaveDays,
          pendingLeaveDays: att.pendingLeaveDays,
          unapprovedAbsenceDays: att.unapprovedAbsenceDays,
          reviewedUnapprovedDeductDays: att.reviewedUnapprovedDeductDays,
          totalPayableDays: calc.totalPayableDays,
          totalDutyMinutes: att.totalDutyMinutes,
          attendanceReviewed: initialAttendanceReviewed,
          perDayRate: calc.deductions.perDayRate,
          basicSalary: toNumber(s.basicSalary),
          hra: toNumber(s.hra),
          conveyanceAllowance: toNumber(s.conveyanceAllowance),
          mobileAllowance: toNumber(s.mobileAllowance),
          raincoatAllowance: toNumber(s.raincoatAllowance),
          medicalAllowance: toNumber(s.medicalAllowance),
          specialAllowance: toNumber(s.specialAllowance),
          otherAllowance: toNumber(s.otherAllowance),
          overtimeAmount: calc.variableEarnings.overtimeAmount,
          extraDutyAmount: calc.variableEarnings.extraDutyAmount,
          bonusAmount: calc.variableEarnings.bonusAmount,
          incentiveAmount: calc.variableEarnings.incentiveAmount,
          arrearsAmount: calc.variableEarnings.arrearsAmount,
          reimbursementAmount: calc.variableEarnings.reimbursementAmount,
          otherEarningsAmount: calc.variableEarnings.otherEarningsAmount,
          lwpDeduction: calc.deductions.lwpDeduction,
          pfDeduction: calc.deductions.pfDeduction,
          esiDeduction: calc.deductions.esiDeduction,
          ptDeduction: calc.deductions.ptDeduction,
          tdsDeduction: calc.deductions.tdsDeduction,
          advanceDeduction: calc.deductions.advanceDeduction,
          loanDeduction: calc.deductions.loanDeduction,
          penaltyDeduction: calc.deductions.penaltyDeduction,
          otherDeduction: calc.deductions.otherDeduction,
          grossSalary: calc.grossSalary,
          totalDeductions: calc.deductions.totalDeductions,
          netPay: calc.netPay,
          paymentStatus: "UNPAID",
          paidAmount: 0,
          balanceAmount: calc.netPay,
        },
      });

      for (const adj of preservedAdjustments) {
        await tx.payrollAdjustment.create({
          data: {
            payrollEntryId: row.id,
            type: adj.type,
            category: adj.category,
            title: adj.title,
            amount: adj.amount,
            reason: adj.reason,
            isPostApproval: false,
            idempotencyKey: adj.idempotencyKey,
            createdById: adj.createdById,
            createdByEmail: adj.createdByEmail,
          },
        });
      }

      await recomputePeriodTotals(tx, period.id);

      await writePayrollAudit(tx, {
        payrollPeriodId: period.id,
        payrollEntryId: entry.id,
        employeeId: employee.id,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "PAYROLL_ENTRY_VOIDED",
        summary: `Voided ${period.periodLabel} payroll entry (rev ${entry.revision || 1}) for ${employee.employeeId} (${employeeName}) for Paid Days revision. Reason: ${cleanReason}`,
        metadata: {
          employeeCode: employee.employeeId,
          revision: entry.revision || 1,
          hadPayslip: Boolean(entry.payslip),
          paymentCount: entry.payments?.length || 0,
          reason: cleanReason,
        },
      });

      await writePayrollAudit(tx, {
        payrollPeriodId: period.id,
        payrollEntryId: row.id,
        employeeId: employee.id,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "PAID_DAYS_UPDATED",
        summary: `Regenerated ${period.periodLabel} rev ${nextRevision} for ${employee.employeeId} (${employeeName}) with Paid Days ${prevPaidDays} -> ${nextPaidDays} (month calendar days: ${maxMonthDays}). Reason: ${cleanReason}`,
        metadata: {
          employeeCode: employee.employeeId,
          employeeName,
          monthKey: period.monthKey,
          revision: nextRevision,
          calendarDays: maxMonthDays,
          previousPaidDays: prevPaidDays,
          newPaidDays: nextPaidDays,
          preservedAdjustmentsCount: preservedAdjustments.length,
          newNetPay: calc.netPay,
          reason: cleanReason,
          updatedAtISO: now.toISOString(),
        },
      });

      if (typeof tx.attendanceCorrectionLog?.create === "function") {
        await tx.attendanceCorrectionLog.create({
          data: {
            employeeId: employee.id,
            dateKey: `${period.monthKey} (Paid Days)`,
            adminUserId: actor.userId,
            adminEmail: actor.email || "admin",
            reason: cleanReason,
            previousState: JSON.stringify({
              dateKey: `${period.monthKey} (Paid Days)`,
              employeeCode: employee.employeeId,
              employeeName,
              status: `Paid Days: ${prevPaidDays}`,
              paidDays: prevPaidDays,
              calendarDays: maxMonthDays,
            }),
            newState: JSON.stringify({
              dateKey: `${period.monthKey} (Paid Days)`,
              employeeCode: employee.employeeId,
              employeeName,
              status: `Paid Days: ${nextPaidDays}`,
              paidDays: nextPaidDays,
              calendarDays: maxMonthDays,
              revision: nextRevision,
            }),
          },
        });
      }

      return row;
    });

    return {
      success: true,
      newEntryId: created.id,
      revision: nextRevision,
      paidDays: nextPaidDays,
      paidDaysManualOverride: nextManualOverride,
      netPay: calc.netPay,
      voidedPrevious: true,
    };
  }

  private static parseISTDayBounds(dateKey: string): { dayStart: Date; dayEnd: Date } {
    const match = dateKey.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      throw new Error("Invalid date format. Expected YYYY-MM-DD.");
    }
    return {
      dayStart: new Date(`${dateKey}T00:00:00.000+05:30`),
      dayEnd: new Date(`${dateKey}T23:59:59.999+05:30`),
    };
  }

  private static shiftDateKeyIST(dateKey: string, deltaDays: number): string {
    const probe = new Date(`${dateKey}T12:00:00.000+05:30`);
    probe.setUTCDate(probe.getUTCDate() + deltaDays);
    return toISTDateKey(probe);
  }

  private static async detachDateFromLeaveRequests(
    tx: any,
    params: {
      employeeId: string;
      dateKey: string;
      dayStart: Date;
      dayEnd: Date;
      reason: string;
      actor: { userId: string; email?: string | null };
    }
  ) {
    const overlapping = await tx.employeeLeaveRequest.findMany({
      where: {
        employeeId: params.employeeId,
        status: { in: ["APPROVED", "PENDING"] },
        startDate: { lte: params.dayEnd },
        endDate: { gte: params.dayStart },
      },
      orderBy: { startDate: "asc" },
    });

    const affected: any[] = [];
    for (const lv of overlapping) {
      const startKey = toISTDateKey(new Date(lv.startDate));
      const endKey = toISTDateKey(new Date(lv.endDate));
      affected.push({
        id: lv.id,
        startDate: startKey,
        endDate: endKey,
        leaveCategory: lv.leaveCategory,
        status: lv.status,
      });

      if (startKey === params.dateKey && endKey === params.dateKey) {
        await tx.employeeLeaveRequest.update({
          where: { id: lv.id },
          data: {
            status: "CANCELLED",
            adminRemarks: `Overridden on ${params.dateKey}: ${params.reason}`,
            reviewedById: params.actor.userId,
            reviewedAt: new Date(),
          },
        });
      } else if (startKey === params.dateKey && endKey > params.dateKey) {
        const nextKey = this.shiftDateKeyIST(params.dateKey, 1);
        const { dayStart: nextStart } = this.parseISTDayBounds(nextKey);
        await tx.employeeLeaveRequest.update({
          where: { id: lv.id },
          data: {
            startDate: nextStart,
            totalDays: Math.max(1, (lv.totalDays || 1) - 1),
            adminRemarks: `Adjusted (${params.dateKey} detached): ${params.reason}`,
          },
        });
      } else if (endKey === params.dateKey && startKey < params.dateKey) {
        const prevKey = this.shiftDateKeyIST(params.dateKey, -1);
        const { dayEnd: prevEnd } = this.parseISTDayBounds(prevKey);
        await tx.employeeLeaveRequest.update({
          where: { id: lv.id },
          data: {
            endDate: prevEnd,
            totalDays: Math.max(1, (lv.totalDays || 1) - 1),
            adminRemarks: `Adjusted (${params.dateKey} detached): ${params.reason}`,
          },
        });
      } else if (startKey < params.dateKey && endKey > params.dateKey) {
        const prevKey = this.shiftDateKeyIST(params.dateKey, -1);
        const nextKey = this.shiftDateKeyIST(params.dateKey, 1);
        const { dayEnd: prevEnd } = this.parseISTDayBounds(prevKey);
        const { dayStart: nextStart } = this.parseISTDayBounds(nextKey);
        const firstDays =
          Math.max(1, Math.round((prevEnd.getTime() - new Date(lv.startDate).getTime()) / 86400000));
        const secondDays =
          Math.max(1, Math.round((new Date(lv.endDate).getTime() - nextStart.getTime()) / 86400000));

        await tx.employeeLeaveRequest.update({
          where: { id: lv.id },
          data: {
            endDate: prevEnd,
            totalDays: firstDays,
            adminRemarks: `Split around ${params.dateKey}: ${params.reason}`,
          },
        });
        await tx.employeeLeaveRequest.create({
          data: {
            employeeId: lv.employeeId,
            startDate: nextStart,
            endDate: lv.endDate,
            totalDays: secondDays,
            leaveCategory: lv.leaveCategory,
            reason: lv.reason,
            status: lv.status,
            adminRemarks: `Split around ${params.dateKey}: ${params.reason}`,
            reviewedById: lv.reviewedById,
            reviewedAt: lv.reviewedAt,
          },
        });
      }
    }
    return affected;
  }

  private static async resyncPayrollEntryFromLiveAttendance(
    tx: any,
    entry: any,
    policy: any,
    options?: {
      todayISTOverride?: string;
      reviewedUnapprovedOverride?: number;
      forceUnreviewed?: boolean;
    }
  ) {
    const companyWeeklyOffs = parseWeeklyOffDays(policy.weeklyOffDays, [0]);
    const lwpBasis = (policy.lwpDeductionBasis || "CALENDAR_DAYS") as LwpDeductionBasis;
    const weeklyOffOverrides = new Map<string, number[]>();
    if (Array.isArray(entry.employee?.salaryStructure?.weeklyOffOverride)) {
      weeklyOffOverrides.set(
        entry.employeeId,
        parseWeeklyOffDays(entry.employee.salaryStructure.weeklyOffOverride, companyWeeklyOffs, true)
      );
    }

    const reviewedMap = new Map<string, number>();
    reviewedMap.set(
      entry.employeeId,
      options?.reviewedUnapprovedOverride !== undefined
        ? options.reviewedUnapprovedOverride
        : entry.reviewedUnapprovedDeductDays || 0
    );

    const attendanceMap = await aggregateMonthlyAttendanceForEmployees({
      year: entry.payrollPeriod.year,
      month: entry.payrollPeriod.month,
      employeeIds: [entry.employeeId],
      companyWeeklyOffDays: companyWeeklyOffs,
      employeeWeeklyOffOverrides: weeklyOffOverrides,
      existingReviewedUnapprovedMap: reviewedMap,
      attendanceTrackingEnabled: Boolean(policy.attendanceTrackingEnabled),
      leaveTrackingEnabled: Boolean(policy.leaveTrackingEnabled),
      attendanceTrackingStartDateKey: policy.attendanceTrackingStartDateKey,
      todayISTOverride: options?.todayISTOverride,
      prismaClient: tx,
    });
    const att = attendanceMap.get(entry.employeeId)!;
    const nextAttendanceReviewed = options?.forceUnreviewed
      ? false
      : att.unmarkedDays === 0 && att.pendingLeaveDays === 0
      ? true
      : Boolean(entry.attendanceReviewed);

    const preservePaidDaysOverride = Boolean(
      entry.paidDaysManualOverride && entry.paidDays !== null && entry.paidDays !== undefined
    );
    const effectivePaidDays = preservePaidDaysOverride
      ? resolveEffectivePaidDays(entry.paidDays, att.calendarDays)
      : att.calendarDays;

    const syncedCalc = calculateMonthlyPayroll({
      components: {
        basicSalary: toNumber(entry.basicSalary),
        hra: toNumber(entry.hra),
        conveyanceAllowance: toNumber(entry.conveyanceAllowance),
        mobileAllowance: toNumber(entry.mobileAllowance),
        raincoatAllowance: toNumber(entry.raincoatAllowance),
        medicalAllowance: toNumber(entry.medicalAllowance),
        specialAllowance: toNumber(entry.specialAllowance),
        otherAllowance: toNumber(entry.otherAllowance),
      },
      statutory: {
        pfApplicable: Boolean(entry.employee?.salaryStructure?.pfApplicable),
        pfEmployeeAmount: entry.employee?.salaryStructure
          ? toNumber(entry.employee.salaryStructure.pfEmployeeAmount)
          : toNumber(entry.pfDeduction),
        pfEmployerAmount: toNumber(entry.employee?.salaryStructure?.pfEmployerAmount),
        esiApplicable: Boolean(entry.employee?.salaryStructure?.esiApplicable),
        esiEmployeeAmount: entry.employee?.salaryStructure
          ? toNumber(entry.employee.salaryStructure.esiEmployeeAmount)
          : toNumber(entry.esiDeduction),
        esiEmployerAmount: toNumber(entry.employee?.salaryStructure?.esiEmployerAmount),
        ptApplicable: Boolean(entry.employee?.salaryStructure?.ptApplicable),
        ptAmount: entry.employee?.salaryStructure
          ? toNumber(entry.employee.salaryStructure.ptAmount)
          : toNumber(entry.ptDeduction),
        tdsApplicable: Boolean(entry.employee?.salaryStructure?.tdsApplicable),
        tdsAmount: entry.employee?.salaryStructure
          ? toNumber(entry.employee.salaryStructure.tdsAmount)
          : toNumber(entry.tdsDeduction),
      },
      attendance: {
        ...att,
        paidDays: effectivePaidDays,
        attendanceReviewed: nextAttendanceReviewed,
      },
      adjustments: (entry.adjustments || []).map((a: any) => ({
        type: a.type,
        category: a.category,
        title: a.title,
        amount: toNumber(a.amount),
        reason: a.reason,
      })),
      lwpDeductionBasis: lwpBasis,
    });

    const updated = await tx.payrollEntry.update({
      where: { id: entry.id },
      data: {
        calendarDays: att.calendarDays,
        paidDays: effectivePaidDays,
        paidDaysManualOverride: preservePaidDaysOverride,
        presentDays: att.presentDays,
        preTrackingDays: att.preTrackingDays || 0,
        weeklyOffDays: att.weeklyOffDays,
        holidayDays: att.holidayDays,
        paidLeaveDays: att.paidLeaveDays,
        unpaidLeaveDays: att.unpaidLeaveDays,
        pendingLeaveDays: att.pendingLeaveDays,
        unapprovedAbsenceDays: att.unapprovedAbsenceDays,
        reviewedUnapprovedDeductDays: att.reviewedUnapprovedDeductDays,
        totalPayableDays: syncedCalc.totalPayableDays,
        totalDutyMinutes: att.totalDutyMinutes,
        attendanceReviewed: nextAttendanceReviewed,
        perDayRate: syncedCalc.deductions.perDayRate,
        lwpDeduction: syncedCalc.deductions.lwpDeduction,
        pfDeduction: syncedCalc.deductions.pfDeduction,
        esiDeduction: syncedCalc.deductions.esiDeduction,
        ptDeduction: syncedCalc.deductions.ptDeduction,
        tdsDeduction: syncedCalc.deductions.tdsDeduction,
        grossSalary: syncedCalc.grossSalary,
        totalDeductions: syncedCalc.deductions.totalDeductions,
        netPay: syncedCalc.netPay,
        balanceAmount: Math.max(0, roundINR(syncedCalc.netPay - toNumber(entry.paidAmount))),
      },
    });

    await recomputePeriodTotals(tx, entry.payrollPeriodId);
    return { updated, att, syncedCalc };
  }

  static async getEntryAttendanceDetail(payrollEntryId: string, todayISTOverride?: string) {
    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: { include: { salaryStructure: true } },
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");

    const policy = await this.getOrCreatePolicy();
    const companyWeeklyOffs = parseWeeklyOffDays(policy.weeklyOffDays, [0]);
    const hasWeeklyOffOverride = Array.isArray(entry.employee?.salaryStructure?.weeklyOffOverride);
    const employeeWeeklyOffDays = hasWeeklyOffOverride
      ? parseWeeklyOffDays(entry.employee.salaryStructure.weeklyOffOverride, companyWeeklyOffs, true)
      : companyWeeklyOffs;
    const weeklyOffOverrides = new Map<string, number[]>();
    if (hasWeeklyOffOverride) {
      weeklyOffOverrides.set(entry.employeeId, employeeWeeklyOffDays);
    }

    const holidaysInPeriod = await activeDb.payrollHoliday.findMany({
      where: { year: entry.payrollPeriod.year, month: entry.payrollPeriod.month },
      orderBy: { dateKey: "asc" },
    });

    const reviewedMap = new Map<string, number>();
    reviewedMap.set(entry.employeeId, entry.reviewedUnapprovedDeductDays || 0);

    const attendanceMap = await aggregateMonthlyAttendanceForEmployees({
      year: entry.payrollPeriod.year,
      month: entry.payrollPeriod.month,
      employeeIds: [entry.employeeId],
      companyWeeklyOffDays: companyWeeklyOffs,
      employeeWeeklyOffOverrides: weeklyOffOverrides,
      existingReviewedUnapprovedMap: reviewedMap,
      attendanceTrackingEnabled: Boolean(policy.attendanceTrackingEnabled),
      leaveTrackingEnabled: Boolean(policy.leaveTrackingEnabled),
      attendanceTrackingStartDateKey: policy.attendanceTrackingStartDateKey,
      todayISTOverride,
      prismaClient: activeDb,
    });
    const att = attendanceMap.get(entry.employeeId)!;

    const rawLogs =
      typeof activeDb?.attendanceCorrectionLog?.findMany === "function"
        ? await activeDb.attendanceCorrectionLog.findMany({
            where: { employeeId: entry.employeeId },
            orderBy: { createdAt: "desc" },
            take: 60,
          })
        : [];

    const correctionLogs = rawLogs.map((log: any) => {
      let prevParsed: any = {};
      let nextParsed: any = {};
      try {
        prevParsed = JSON.parse(log.previousState || "{}");
      } catch {
        prevParsed = { raw: log.previousState };
      }
      try {
        nextParsed = JSON.parse(log.newState || "{}");
      } catch {
        nextParsed = { raw: log.newState };
      }
      return {
        id: log.id,
        dateKey: log.dateKey || nextParsed.dateKey || prevParsed.dateKey || null,
        adminEmail: log.adminEmail,
        reason: log.reason,
        previousStatus: prevParsed.status || prevParsed.leaveCategory || "RECORD",
        newStatus: nextParsed.status || nextParsed.leaveCategory || "UPDATED",
        previousState: prevParsed,
        newState: nextParsed,
        createdAt: log.createdAt,
      };
    });

    return {
      entryId: entry.id,
      periodId: entry.payrollPeriodId,
      monthKey: entry.payrollPeriod.monthKey,
      periodLabel: entry.payrollPeriod.periodLabel,
      year: entry.payrollPeriod.year,
      month: entry.payrollPeriod.month,
      isLocked: Boolean(entry.isLocked),
      isVoided: Boolean(entry.isVoided),
      employee: {
        id: entry.employee.id,
        employeeCode: entry.employee.employeeId,
        name: `${entry.employee.firstName} ${entry.employee.lastName}`.trim(),
        designation: entry.employee.designation,
      },
      summary: {
        calendarDays: att.calendarDays,
        paidDays: resolveEffectivePaidDays(entry.paidDays, att.calendarDays),
        paidDaysManualOverride: Boolean(entry.paidDaysManualOverride),
        weeklyOffDays: att.weeklyOffDays,
        holidayDays: att.holidayDays,
        presentDays: att.presentDays,
        preTrackingDays: att.preTrackingDays,
        paidLeaveDays: att.paidLeaveDays,
        unpaidLeaveDays: att.unpaidLeaveDays,
        approvedLeaveDays: att.paidLeaveDays + att.unpaidLeaveDays,
        pendingLeaveDays: att.pendingLeaveDays,
        adminAbsentDays: att.adminAbsentDays,
        unmarkedDays: att.unmarkedDays,
        unapprovedAbsenceDays: att.unapprovedAbsenceDays,
        reviewedUnapprovedDeductDays: toNumber(entry.reviewedUnapprovedDeductDays),
        attendanceReviewed: Boolean(entry.attendanceReviewed),
        totalPayableDays: toNumber(entry.totalPayableDays),
        perDayRate: toNumber(entry.perDayRate),
        lwpDeduction: toNumber(entry.lwpDeduction),
        grossSalary: toNumber(entry.grossSalary),
        totalDeductions: toNumber(entry.totalDeductions),
        netPay: toNumber(entry.netPay),
        attendanceReviewNotes: entry.attendanceReviewNotes || "",
      },
      companyWeeklyOffDays: companyWeeklyOffs,
      employeeWeeklyOffDays,
      hasWeeklyOffOverride,
      holidaysInPeriod: (holidaysInPeriod || []).map((h: any) => ({
        id: h.id,
        dateKey: h.dateKey,
        name: h.name,
        isPaid: Boolean(h.isPaid),
      })),
      dailyBreakdown: att.dailyBreakdown,
      leaveRequests: att.leaveRequestsInPeriod,
      correctionLogs,
    };
  }

  static async correctDailyAttendance(
    input: {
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
      todayISTOverride?: string;
    },
    actor: { userId: string; email?: string | null }
  ) {
    const cleanReason = (input.reason || "").trim();
    if (cleanReason.length < 3) {
      throw new Error("A correction reason (at least 3 characters) is required for audit logging.");
    }
    const cleanDateKey = (input.dateKey || "").trim();
    const { dayStart, dayEnd } = this.parseISTDayBounds(cleanDateKey);

    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: input.payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: { include: { salaryStructure: true } },
        adjustments: true,
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Voided payroll entries cannot be edited.");
    if (entry.isLocked) {
      throw new Error(
        `Payroll for ${entry.payrollPeriod.periodLabel} is approved and locked. Void and regenerate the entry before modifying attendance.`
      );
    }

    if (!cleanDateKey.startsWith(`${entry.payrollPeriod.monthKey}-`)) {
      throw new Error(
        `Date ${cleanDateKey} does not belong to payroll period ${entry.payrollPeriod.periodLabel} (${entry.payrollPeriod.monthKey}).`
      );
    }

    const policy = await this.getOrCreatePolicy();
    const companyWeeklyOffs = parseWeeklyOffDays(policy.weeklyOffDays, [0]);
    const hasWeeklyOffOverride = Array.isArray(entry.employee?.salaryStructure?.weeklyOffOverride);
    const employeeWeeklyOffDays = hasWeeklyOffOverride
      ? parseWeeklyOffDays(entry.employee.salaryStructure.weeklyOffOverride, companyWeeklyOffs, true)
      : companyWeeklyOffs;
    const weeklyOffOverrides = new Map<string, number[]>();
    if (hasWeeklyOffOverride) {
      weeklyOffOverrides.set(entry.employeeId, employeeWeeklyOffDays);
    }

    const holidaysInPeriod = await activeDb.payrollHoliday.findMany({
      where: { year: entry.payrollPeriod.year, month: entry.payrollPeriod.month },
      orderBy: { dateKey: "asc" },
    });

    const beforeMap = await aggregateMonthlyAttendanceForEmployees({
      year: entry.payrollPeriod.year,
      month: entry.payrollPeriod.month,
      employeeIds: [entry.employeeId],
      companyWeeklyOffDays: companyWeeklyOffs,
      employeeWeeklyOffOverrides: weeklyOffOverrides,
      attendanceTrackingEnabled: Boolean(policy.attendanceTrackingEnabled),
      leaveTrackingEnabled: Boolean(policy.leaveTrackingEnabled),
      attendanceTrackingStartDateKey: policy.attendanceTrackingStartDateKey,
      todayISTOverride: input.todayISTOverride,
      prismaClient: activeDb,
    });
    const beforeDay = beforeMap.get(entry.employeeId)?.dailyBreakdown.find((d) => d.dateKey === cleanDateKey);
    const previousStatus = beforeDay?.status || "UNTRACKED";

    const employeeName = `${entry.employee.firstName} ${entry.employee.lastName}`.trim();

    await activeDb.$transaction(async (tx: any) => {
      const existingSessions = await tx.dutySession.findMany({
        where: {
          employeeId: entry.employeeId,
          startTime: { lte: dayEnd },
          OR: [{ endTime: { gte: dayStart } }, { endTime: null, startTime: { gte: dayStart } }],
        },
        orderBy: { startTime: "asc" },
      });
      const existingDaySessions = existingSessions.filter(
        (s: any) => toISTDateKey(new Date(s.startTime)) === cleanDateKey
      );
      const existingOverride =
        typeof tx.employeeAttendanceOverride?.findUnique === "function"
          ? await tx.employeeAttendanceOverride.findUnique({
              where: {
                employeeId_dateKey: { employeeId: entry.employeeId, dateKey: cleanDateKey },
              },
            })
          : null;

      let targetSessionId: string | null = existingDaySessions[0]?.id || null;
      let targetLeaveCategory: string | null = null;
      let startDt: Date | null = null;
      let endDt: Date | null = null;
      let durationMins = 0;
      let detachedLeaves: any[] = [];

      if (input.status === "PRESENT") {
        const inStr = (input.checkInTime || "09:00").trim();
        const outStr = (input.checkOutTime || "18:00").trim();
        if (!/^\d{2}:\d{2}$/.test(inStr) || !/^\d{2}:\d{2}$/.test(outStr)) {
          throw new Error("Check-in and check-out times must be in HH:mm format.");
        }
        startDt = new Date(`${cleanDateKey}T${inStr}:00.000+05:30`);
        endDt = new Date(`${cleanDateKey}T${outStr}:00.000+05:30`);
        if (isNaN(startDt.getTime()) || isNaN(endDt.getTime()) || endDt <= startDt) {
          throw new Error("Check-out time must be later than check-in time.");
        }
        durationMins = Math.max(1, Math.round((endDt.getTime() - startDt.getTime()) / 60000));

        if (existingDaySessions[0]) {
          await tx.dutySession.update({
            where: { id: existingDaySessions[0].id },
            data: {
              startTime: startDt,
              endTime: endDt,
              durationMinutes: durationMins,
              status: "COMPLETED",
              notes: `Admin correction (${actor.email || actor.userId}): ${cleanReason}`,
            },
          });
        } else {
          const createdSession = await tx.dutySession.create({
            data: {
              employeeId: entry.employeeId,
              startTime: startDt,
              endTime: endDt,
              durationMinutes: durationMins,
              status: "COMPLETED",
              notes: `Manually marked Present by admin (${actor.email || actor.userId}): ${cleanReason}`,
            },
          });
          targetSessionId = createdSession.id;
        }

        detachedLeaves = await this.detachDateFromLeaveRequests(tx, {
          employeeId: entry.employeeId,
          dateKey: cleanDateKey,
          dayStart,
          dayEnd,
          reason: cleanReason,
          actor,
        });
      } else if (
        input.status === "ABSENT" ||
        input.status === "UNMARKED" ||
        input.status === "WEEKLY_OFF" ||
        input.status === "HOLIDAY"
      ) {
        for (const s of existingDaySessions) {
          if (s.status !== "CANCELLED") {
            await tx.dutySession.update({
              where: { id: s.id },
              data: {
                status: "CANCELLED",
                notes: `Cancelled via admin ${input.status} correction: ${cleanReason}`,
              },
            });
          }
        }
        detachedLeaves = await this.detachDateFromLeaveRequests(tx, {
          employeeId: entry.employeeId,
          dateKey: cleanDateKey,
          dayStart,
          dayEnd,
          reason: cleanReason,
          actor,
        });
      } else {
        targetLeaveCategory =
          input.status === "UNPAID_LEAVE"
            ? "LWP"
            : input.leaveCategory && input.leaveCategory !== "LWP"
            ? input.leaveCategory
            : "CASUAL";

        for (const s of existingDaySessions) {
          if (s.status !== "CANCELLED") {
            await tx.dutySession.update({
              where: { id: s.id },
              data: {
                status: "CANCELLED",
                notes: `Cancelled via admin ${input.status} correction: ${cleanReason}`,
              },
            });
          }
        }
        detachedLeaves = await this.detachDateFromLeaveRequests(tx, {
          employeeId: entry.employeeId,
          dateKey: cleanDateKey,
          dayStart,
          dayEnd,
          reason: cleanReason,
          actor,
        });

        await tx.employeeLeaveRequest.create({
          data: {
            employeeId: entry.employeeId,
            startDate: dayStart,
            endDate: dayEnd,
            totalDays: 1,
            leaveCategory: targetLeaveCategory,
            reason: cleanReason,
            status: "APPROVED",
            adminRemarks: `Marked ${targetLeaveCategory} by admin (${actor.email || actor.userId})`,
            reviewedById: actor.userId,
            reviewedAt: new Date(),
          },
        });
      }

      if (typeof tx.employeeAttendanceOverride?.upsert === "function") {
        await tx.employeeAttendanceOverride.upsert({
          where: {
            employeeId_dateKey: { employeeId: entry.employeeId, dateKey: cleanDateKey },
          },
          update: {
            status: input.status,
            leaveCategory: targetLeaveCategory,
            checkInTime: startDt,
            checkOutTime: endDt,
            dutyMinutes: input.status === "PRESENT" ? durationMins : 0,
            reason: cleanReason,
            updatedById: actor.userId,
            updatedByEmail: actor.email || null,
          },
          create: {
            employeeId: entry.employeeId,
            dateKey: cleanDateKey,
            status: input.status,
            leaveCategory: targetLeaveCategory,
            checkInTime: startDt,
            checkOutTime: endDt,
            dutyMinutes: input.status === "PRESENT" ? durationMins : 0,
            reason: cleanReason,
            updatedById: actor.userId,
            updatedByEmail: actor.email || null,
          },
        });
      }

      const previousSnapshot = {
        dateKey: cleanDateKey,
        employeeCode: entry.employee.employeeId,
        employeeName,
        status: previousStatus,
        leaveCategory: beforeDay?.leaveCategory || null,
        dutySessions: existingDaySessions.map((s: any) => ({
          id: s.id,
          status: s.status,
          startTime: s.startTime,
          endTime: s.endTime,
          durationMinutes: s.durationMinutes,
        })),
        detachedLeaves,
        previousOverride: existingOverride
          ? { status: existingOverride.status, leaveCategory: existingOverride.leaveCategory, reason: existingOverride.reason }
          : null,
      };
      const newSnapshot = {
        dateKey: cleanDateKey,
        employeeCode: entry.employee.employeeId,
        employeeName,
        status: input.status,
        leaveCategory: targetLeaveCategory,
        checkInTime: startDt ? startDt.toISOString() : null,
        checkOutTime: endDt ? endDt.toISOString() : null,
        dutyMinutes: input.status === "PRESENT" ? durationMins : 0,
        reason: cleanReason,
      };

      if (typeof tx.attendanceCorrectionLog?.create === "function") {
        await tx.attendanceCorrectionLog.create({
          data: {
            dutySessionId: targetSessionId,
            employeeId: entry.employeeId,
            dateKey: cleanDateKey,
            adminUserId: actor.userId,
            adminEmail: actor.email || "admin",
            reason: cleanReason,
            previousState: JSON.stringify(previousSnapshot),
            newState: JSON.stringify(newSnapshot),
          },
        });
      }

      const previousAdminAbsentAdjust =
        previousStatus === "ABSENT" && input.status !== "ABSENT"
          ? Math.max(0, (entry.reviewedUnapprovedDeductDays || 0) - 1)
          : entry.reviewedUnapprovedDeductDays || 0;

      await this.resyncPayrollEntryFromLiveAttendance(tx, entry, policy, {
        todayISTOverride: input.todayISTOverride,
        reviewedUnapprovedOverride: previousAdminAbsentAdjust,
        forceUnreviewed: input.status === "UNMARKED",
      });

      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "ATTENDANCE_DAILY_CORRECTED",
        summary: `Corrected ${entry.employee.employeeId} (${employeeName}) attendance on ${cleanDateKey}: ${previousStatus} → ${input.status}${targetLeaveCategory ? ` (${targetLeaveCategory})` : ""}. Reason: ${cleanReason}`,
        metadata: {
          dateKey: cleanDateKey,
          previousStatus,
          newStatus: input.status,
          leaveCategory: targetLeaveCategory,
          reason: cleanReason,
        },
      });
    });

    return { success: true };
  }

  static async correctLeaveRequestFromPayroll(
    input: {
      payrollEntryId: string;
      leaveRequestId: string;
      leaveCategory: "CASUAL" | "SICK" | "EARNED" | "LWP";
      status: "APPROVED" | "REJECTED" | "CANCELLED";
      startDate?: string;
      endDate?: string;
      reason: string;
      todayISTOverride?: string;
    },
    actor: { userId: string; email?: string | null }
  ) {
    const cleanReason = (input.reason || "").trim();
    if (cleanReason.length < 3) {
      throw new Error("A correction reason (at least 3 characters) is required for leave audit logging.");
    }

    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: input.payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: { include: { salaryStructure: true } },
        adjustments: true,
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Voided payroll entries cannot be edited.");
    if (entry.isLocked) {
      throw new Error(
        `Payroll for ${entry.payrollPeriod.periodLabel} is approved and locked. Void and regenerate the entry before correcting leave.`
      );
    }

    const leave = await activeDb.employeeLeaveRequest.findUnique({
      where: { id: input.leaveRequestId },
    });
    if (!leave || leave.employeeId !== entry.employeeId) {
      throw new Error("Leave request not found for this employee.");
    }

    const oldStartKey = toISTDateKey(new Date(leave.startDate));
    const oldEndKey = toISTDateKey(new Date(leave.endDate));
    const newStartKey = input.startDate?.trim() || oldStartKey;
    const newEndKey = input.endDate?.trim() || oldEndKey;
    const { dayStart: newStart } = this.parseISTDayBounds(newStartKey);
    const { dayEnd: newEnd } = this.parseISTDayBounds(newEndKey);
    if (newEnd < newStart) {
      throw new Error("Leave end date cannot be earlier than start date.");
    }

    const policy = await this.getOrCreatePolicy();
    const employeeName = `${entry.employee.firstName} ${entry.employee.lastName}`.trim();

    await activeDb.$transaction(async (tx: any) => {
      if (input.status === "APPROVED") {
        const overlap = await tx.employeeLeaveRequest.findFirst({
          where: {
            id: { not: leave.id },
            employeeId: entry.employeeId,
            status: { in: ["APPROVED", "PENDING"] },
            startDate: { lte: newEnd },
            endDate: { gte: newStart },
          },
        });
        if (overlap) {
          throw new Error("Updated leave dates overlap with another approved or pending leave request.");
        }
      }

      const newTotalDays = Math.max(1, Math.round((newEnd.getTime() - newStart.getTime()) / 86400000));
      await tx.employeeLeaveRequest.update({
        where: { id: leave.id },
        data: {
          startDate: newStart,
          endDate: newEnd,
          totalDays: newTotalDays,
          leaveCategory: input.leaveCategory,
          status: input.status,
          adminRemarks: `Admin correction (${actor.email || actor.userId}): ${cleanReason}`,
          reviewedById: actor.userId,
          reviewedAt: new Date(),
        },
      });

      if (typeof tx.employeeAttendanceOverride?.deleteMany === "function") {
        const oldKeys: string[] = [];
        let cursor = oldStartKey;
        while (cursor <= oldEndKey && oldKeys.length < 40) {
          oldKeys.push(cursor);
          cursor = this.shiftDateKeyIST(cursor, 1);
        }
        if (oldKeys.length > 0) {
          await tx.employeeAttendanceOverride.deleteMany({
            where: {
              employeeId: entry.employeeId,
              dateKey: { in: oldKeys },
              status: { in: ["PAID_LEAVE", "UNPAID_LEAVE"] },
            },
          });
        }
      }

      if (input.status === "APPROVED" && typeof tx.employeeAttendanceOverride?.upsert === "function") {
        let cursor = newStartKey;
        let guard = 0;
        const ovStatus = input.leaveCategory === "LWP" ? "UNPAID_LEAVE" : "PAID_LEAVE";
        while (cursor <= newEndKey && guard < 40) {
          await tx.employeeAttendanceOverride.upsert({
            where: {
              employeeId_dateKey: { employeeId: entry.employeeId, dateKey: cursor },
            },
            update: {
              status: ovStatus,
              leaveCategory: input.leaveCategory,
              checkInTime: null,
              checkOutTime: null,
              dutyMinutes: 0,
              reason: cleanReason,
              updatedById: actor.userId,
              updatedByEmail: actor.email || null,
            },
            create: {
              employeeId: entry.employeeId,
              dateKey: cursor,
              status: ovStatus,
              leaveCategory: input.leaveCategory,
              checkInTime: null,
              checkOutTime: null,
              dutyMinutes: 0,
              reason: cleanReason,
              updatedById: actor.userId,
              updatedByEmail: actor.email || null,
            },
          });
          cursor = this.shiftDateKeyIST(cursor, 1);
          guard++;
        }
      }

      if (typeof tx.attendanceCorrectionLog?.create === "function") {
        await tx.attendanceCorrectionLog.create({
          data: {
            employeeId: entry.employeeId,
            dateKey: newStartKey,
            adminUserId: actor.userId,
            adminEmail: actor.email || "admin",
            reason: cleanReason,
            previousState: JSON.stringify({
              dateKey: oldStartKey,
              endDate: oldEndKey,
              employeeCode: entry.employee.employeeId,
              employeeName,
              status: `${leave.status} (${leave.leaveCategory})`,
              leaveCategory: leave.leaveCategory,
            }),
            newState: JSON.stringify({
              dateKey: newStartKey,
              endDate: newEndKey,
              employeeCode: entry.employee.employeeId,
              employeeName,
              status: `${input.status} (${input.leaveCategory})`,
              leaveCategory: input.leaveCategory,
              reason: cleanReason,
            }),
          },
        });
      }

      await this.resyncPayrollEntryFromLiveAttendance(tx, entry, policy, {
        todayISTOverride: input.todayISTOverride,
      });

      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "LEAVE_RECORD_CORRECTED",
        summary: `Updated leave ${leave.id} for ${entry.employee.employeeId}: ${leave.status}/${leave.leaveCategory} → ${input.status}/${input.leaveCategory} (${newStartKey}..${newEndKey}). Reason: ${cleanReason}`,
        metadata: {
          leaveRequestId: leave.id,
          oldStatus: leave.status,
          oldCategory: leave.leaveCategory,
          newStatus: input.status,
          newCategory: input.leaveCategory,
          reason: cleanReason,
        },
      });
    });

    return { success: true };
  }

  /**
   * Admin-managed Weekly Off schedule directly from Attendance & Leave Management.
   * Logs previous -> new weekly offs in AttendanceCorrectionLog & PayrollAuditLog,
   * and immediately recalculates the employee's payroll entry.
   */
  static async updateEmployeeWeeklyOffFromPayroll(
    input: {
      payrollEntryId: string;
      useCompanyDefault: boolean;
      weeklyOffDays?: number[];
      reason: string;
      todayISTOverride?: string;
    },
    actor: { userId: string; email?: string | null }
  ) {
    const cleanReason = (input.reason || "").trim();
    if (cleanReason.length < 3) {
      throw new Error("A reason (at least 3 characters) is required to update Weekly Off settings.");
    }

    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: input.payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: { include: { salaryStructure: true } },
        adjustments: true,
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Voided payroll entries cannot be edited.");
    if (entry.isLocked) {
      throw new Error(
        `Payroll for ${entry.payrollPeriod.periodLabel} is approved and locked. Void and regenerate the entry before editing Weekly Offs.`
      );
    }
    const salaryStructure = entry.employee?.salaryStructure;
    if (!salaryStructure) {
      throw new Error("Employee salary structure must be configured before setting Weekly Off overrides.");
    }

    const policy = await this.getOrCreatePolicy();
    const companyWeeklyOffs = parseWeeklyOffDays(policy.weeklyOffDays, [0]);
    const weekdayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const fmtDays = (arr: number[]) =>
      arr.length > 0 ? arr.map((d) => weekdayLabels[d] || String(d)).join(", ") : "None";

    const hadOverride = Array.isArray(salaryStructure.weeklyOffOverride);
    const prevEffective = hadOverride
      ? parseWeeklyOffDays(salaryStructure.weeklyOffOverride, companyWeeklyOffs, true)
      : companyWeeklyOffs;
    const nextOverrideArray = input.useCompanyDefault
      ? null
      : parseWeeklyOffDays(input.weeklyOffDays || [], companyWeeklyOffs, true);
    const nextEffective = input.useCompanyDefault ? companyWeeklyOffs : nextOverrideArray!;

    const dbNullOrNull = activeDb === prisma ? Prisma.DbNull : null;
    const employeeName = `${entry.employee.firstName} ${entry.employee.lastName}`.trim();
    const prevLabel = `${fmtDays(prevEffective)}${hadOverride ? " (Custom)" : " (Company Default)"}`;
    const nextLabel = `${fmtDays(nextEffective)}${input.useCompanyDefault ? " (Company Default)" : " (Custom)"}`;

    await activeDb.$transaction(async (tx: any) => {
      const updatedSalary = await tx.employeeSalaryStructure.update({
        where: { id: salaryStructure.id },
        data: {
          weeklyOffOverride: input.useCompanyDefault ? dbNullOrNull : nextOverrideArray,
          updatedById: actor.userId,
        },
      });

      if (typeof tx.attendanceCorrectionLog?.create === "function") {
        await tx.attendanceCorrectionLog.create({
          data: {
            employeeId: entry.employeeId,
            dateKey: `${entry.payrollPeriod.monthKey} (Weekly Off)`,
            adminUserId: actor.userId,
            adminEmail: actor.email || "admin",
            reason: cleanReason,
            previousState: JSON.stringify({
              dateKey: `${entry.payrollPeriod.monthKey} (Weekly Off)`,
              employeeCode: entry.employee.employeeId,
              employeeName,
              status: prevLabel,
              weeklyOffDays: prevEffective,
              useCompanyDefault: !hadOverride,
            }),
            newState: JSON.stringify({
              dateKey: `${entry.payrollPeriod.monthKey} (Weekly Off)`,
              employeeCode: entry.employee.employeeId,
              employeeName,
              status: nextLabel,
              weeklyOffDays: nextEffective,
              useCompanyDefault: input.useCompanyDefault,
              reason: cleanReason,
            }),
          },
        });
      }

      const refreshedEntry = {
        ...entry,
        employee: {
          ...entry.employee,
          salaryStructure: {
            ...salaryStructure,
            ...updatedSalary,
            weeklyOffOverride: input.useCompanyDefault ? null : nextOverrideArray,
          },
        },
      };

      await this.resyncPayrollEntryFromLiveAttendance(tx, refreshedEntry, policy, {
        todayISTOverride: input.todayISTOverride,
      });

      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "WEEKLY_OFF_CORRECTED",
        summary: `Updated Weekly Off for ${entry.employee.employeeId} (${employeeName}): ${prevLabel} → ${nextLabel}. Reason: ${cleanReason}`,
        metadata: {
          previousWeeklyOffs: prevEffective,
          newWeeklyOffs: nextEffective,
          useCompanyDefault: input.useCompanyDefault,
          reason: cleanReason,
        },
      });
    });

    return { success: true };
  }

  /**
   * Admin-managed Holiday entry directly from Attendance & Leave Management.
   * Requires a reason, writes full audit history, and immediately recalculates all unlocked
   * entries in the active payroll period.
   */
  static async managePayrollHolidayFromPayroll(
    input: {
      payrollEntryId: string;
      mode: "UPSERT" | "DELETE";
      holidayId?: string;
      dateKey: string;
      name?: string;
      isPaid?: boolean;
      reason: string;
      todayISTOverride?: string;
    },
    actor: { userId: string; email?: string | null }
  ) {
    const cleanReason = (input.reason || "").trim();
    if (cleanReason.length < 3) {
      throw new Error("A reason (at least 3 characters) is required to modify Holiday entries.");
    }

    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: input.payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: { include: { salaryStructure: true } },
        adjustments: true,
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Voided payroll entries cannot be edited.");
    if (entry.isLocked) {
      throw new Error(
        `Payroll for ${entry.payrollPeriod.periodLabel} is approved and locked. Void and regenerate the entry before editing Holidays.`
      );
    }

    const cleanDateKey = (input.dateKey || "").trim();
    const match = cleanDateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      throw new Error("Holiday date must be in YYYY-MM-DD format.");
    }
    const holidayYear = Number(match[1]);
    const holidayMonth = Number(match[2]);
    if (
      holidayYear !== entry.payrollPeriod.year ||
      holidayMonth !== entry.payrollPeriod.month
    ) {
      throw new Error(
        `Holiday date ${cleanDateKey} must belong to ${entry.payrollPeriod.periodLabel} (${entry.payrollPeriod.monthKey}).`
      );
    }

    const policy = await this.getOrCreatePolicy();
    const employeeName = `${entry.employee.firstName} ${entry.employee.lastName}`.trim();

    await activeDb.$transaction(async (tx: any) => {
      const monthHolidays = await tx.payrollHoliday.findMany({
        where: { year: holidayYear, month: holidayMonth },
      });
      const existingHoliday =
        monthHolidays.find(
          (h: any) => (input.holidayId && h.id === input.holidayId) || h.dateKey === cleanDateKey
        ) || null;

      let prevStatus = "Working Day / Non-Holiday";
      let nextStatus = "Working Day / Non-Holiday";
      let summaryText = "";

      if (input.mode === "DELETE") {
        if (!existingHoliday) {
          throw new Error(`Holiday on ${cleanDateKey} was not found.`);
        }
        prevStatus = `Holiday: ${existingHoliday.name}${existingHoliday.isPaid ? " (Paid)" : " (Unpaid)"}`;
        nextStatus = "Removed Holiday (Regular Day)";
        await tx.payrollHoliday.delete({ where: { id: existingHoliday.id } });
        summaryText = `Removed holiday "${existingHoliday.name}" (${cleanDateKey}) in ${entry.payrollPeriod.periodLabel}. Reason: ${cleanReason}`;
      } else {
        const cleanName = (input.name || "").trim();
        if (cleanName.length < 2) {
          throw new Error("Holiday name must be at least 2 characters.");
        }
        const paidFlag = input.isPaid ?? true;
        if (existingHoliday) {
          prevStatus = `Holiday: ${existingHoliday.name}${existingHoliday.isPaid ? " (Paid)" : " (Unpaid)"}`;
        }
        nextStatus = `Holiday: ${cleanName}${paidFlag ? " (Paid)" : " (Unpaid)"}`;
        await tx.payrollHoliday.upsert({
          where: { dateKey: cleanDateKey },
          update: {
            name: cleanName,
            isPaid: paidFlag,
            notes: cleanReason,
          },
          create: {
            dateKey: cleanDateKey,
            name: cleanName,
            year: holidayYear,
            month: holidayMonth,
            isPaid: paidFlag,
            notes: cleanReason,
            createdBy: actor.userId,
          },
        });
        summaryText = `${existingHoliday ? "Updated" : "Added"} holiday "${cleanName}" on ${cleanDateKey} in ${entry.payrollPeriod.periodLabel}. Reason: ${cleanReason}`;
      }

      if (typeof tx.attendanceCorrectionLog?.create === "function") {
        await tx.attendanceCorrectionLog.create({
          data: {
            employeeId: entry.employeeId,
            dateKey: cleanDateKey,
            adminUserId: actor.userId,
            adminEmail: actor.email || "admin",
            reason: cleanReason,
            previousState: JSON.stringify({
              dateKey: cleanDateKey,
              employeeCode: entry.employee.employeeId,
              employeeName,
              status: prevStatus,
              holidayName: existingHoliday?.name || null,
            }),
            newState: JSON.stringify({
              dateKey: cleanDateKey,
              employeeCode: entry.employee.employeeId,
              employeeName,
              status: nextStatus,
              holidayName: input.mode === "DELETE" ? null : (input.name || "").trim(),
              reason: cleanReason,
            }),
          },
        });
      }

      // Recalculate all active unlocked entries in this payroll period so holiday counts stay synchronized.
      const periodEntries = await tx.payrollEntry.findMany({
        where: { payrollPeriodId: entry.payrollPeriodId, isVoided: false },
      });
      for (const pe of periodEntries) {
        if (pe.isLocked || pe.isVoided) continue;
        const fullPe =
          pe.id === entry.id
            ? entry
            : await tx.payrollEntry.findUnique({
                where: { id: pe.id },
                include: {
                  payrollPeriod: true,
                  employee: { include: { salaryStructure: true } },
                  adjustments: true,
                },
              });
        if (!fullPe) continue;
        await this.resyncPayrollEntryFromLiveAttendance(tx, fullPe, policy, {
          todayISTOverride: input.todayISTOverride,
        });
      }

      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "HOLIDAY_MANAGED_FROM_PAYROLL",
        summary: summaryText,
        metadata: {
          mode: input.mode,
          dateKey: cleanDateKey,
          previousStatus: prevStatus,
          newStatus: nextStatus,
          reason: cleanReason,
        },
      });
    });

    return { success: true };
  }

  static async addAdjustment(
    input: {
      payrollEntryId: string;
      type: AdjustmentType;
      category: AdjustmentCategory | string;
      title: string;
      amount: number;
      reason: string;
      allowPostApproval?: boolean;
      idempotencyKey?: string | null;
    },
    actor: { userId: string; email?: string | null }
  ) {
    const rawAmount = toNumber(input.amount);
    const amount = roundINR(rawAmount);
    if (!Number.isFinite(rawAmount) || amount < 0) {
      throw new Error("Adjustment amount cannot be negative.");
    }
    if (!input.title.trim()) {
      throw new Error("Adjustment title or description is required.");
    }

    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: input.payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: { include: { salaryStructure: true } },
        adjustments: true,
        payslip: true,
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Voided payroll entries cannot be edited.");

    const isApproved = Boolean(entry.isLocked);
    if (isApproved && !input.allowPostApproval) {
      throw new Error(
        "This payroll entry is locked after approval. Use the controlled post-approval correction workflow instead."
      );
    }
    if (isApproved && amount <= 0) {
      throw new Error("Post-approval correction amount must be greater than zero.");
    }
    if (isApproved && !input.reason.trim()) {
      throw new Error("Audit reason is required for post-approval corrections.");
    }
    if (isApproved && toNumber(entry.paidAmount) > 0) {
      throw new Error("Cannot apply post-approval corrections after salary payments have already been recorded.");
    }

    const cleanKey = input.idempotencyKey?.trim() || null;
    if (cleanKey) {
      const existingDup = (entry.adjustments || []).find(
        (a: any) => a.idempotencyKey && a.idempotencyKey === cleanKey
      );
      if (existingDup) {
        return { success: true, deduplicated: true, adjustmentId: existingDup.id };
      }
    }

    const cleanReason = input.reason.trim() || "Monthly preparation entry";
    const policy = await this.getOrCreatePolicy();
    const lwpBasis = (policy.lwpDeductionBasis || "CALENDAR_DAYS") as LwpDeductionBasis;
    const allAdjustments = [
      ...entry.adjustments.map((a: any) => ({
        type: a.type,
        category: a.category,
        title: a.title,
        amount: toNumber(a.amount),
        reason: a.reason,
      })),
      {
        type: input.type,
        category: input.category,
        title: input.title.trim(),
        amount,
        reason: cleanReason,
      },
    ];

    const calc = this.recalculateEntryFromAdjustments(entry, allAdjustments, lwpBasis);

    let createdAdjId: string | undefined;
    await activeDb.$transaction(async (tx: any) => {
      if (cleanKey && typeof tx.payrollAdjustment?.findFirst === "function") {
        const txDup = await tx.payrollAdjustment.findFirst({
          where: { payrollEntryId: entry.id, idempotencyKey: cleanKey },
        });
        if (txDup) {
          createdAdjId = txDup.id;
          return;
        }
      }

      const created = await tx.payrollAdjustment.create({
        data: {
          payrollEntryId: entry.id,
          type: input.type,
          category: input.category,
          title: input.title.trim(),
          amount,
          reason: cleanReason,
          isPostApproval: isApproved,
          idempotencyKey: cleanKey,
          createdById: actor.userId,
          createdByEmail: actor.email || null,
        },
      });
      createdAdjId = created?.id;

      const updatedEntry = await tx.payrollEntry.update({
        where: { id: entry.id },
        data: {
          overtimeAmount: calc.variableEarnings.overtimeAmount,
          extraDutyAmount: calc.variableEarnings.extraDutyAmount,
          bonusAmount: calc.variableEarnings.bonusAmount,
          incentiveAmount: calc.variableEarnings.incentiveAmount,
          arrearsAmount: calc.variableEarnings.arrearsAmount,
          reimbursementAmount: calc.variableEarnings.reimbursementAmount,
          otherEarningsAmount: calc.variableEarnings.otherEarningsAmount,
          advanceDeduction: calc.deductions.advanceDeduction,
          loanDeduction: calc.deductions.loanDeduction,
          penaltyDeduction: calc.deductions.penaltyDeduction,
          otherDeduction: calc.deductions.otherDeduction,
          grossSalary: calc.grossSalary,
          totalDeductions: calc.deductions.totalDeductions,
          netPay: calc.netPay,
          balanceAmount: Math.max(0, roundINR(calc.netPay - toNumber(entry.paidAmount))),
        },
      });

      if (isApproved) {
        const refreshedAdjustments = await tx.payrollAdjustment.findMany({
          where: { payrollEntryId: entry.id },
          orderBy: { createdAt: "asc" },
        });
        const leaveMap = await getEmployeeLeaveSummariesForPayrollPeriod({
          employeeIds: [entry.employeeId],
          year: entry.payrollPeriod.year,
          month: entry.payrollPeriod.month,
          leaveTrackingEnabled: Boolean(policy.leaveTrackingEnabled),
          defaultSlPerYear: policy.defaultSlPerYear,
          defaultElPerYear: policy.defaultElPerYear,
          defaultClPerYear: policy.defaultClPerYear,
          prismaClient: tx,
        });
        const newSnapshot = buildPayslipSnapshot({
          referenceNumber:
            entry.payslip?.referenceNumber ||
            formatPayslipReferenceNumber(entry.payrollPeriod.monthKey, entry.employee.employeeId),
          generatedAtISO: new Date().toISOString(),
          period: entry.payrollPeriod,
          policy,
          employee: entry.employee,
          salaryStructure: entry.employee.salaryStructure,
          entry: updatedEntry,
          adjustments: refreshedAdjustments,
          leaveSummary: leaveMap.get(entry.employeeId) || null,
        });

        await tx.payrollEntry.update({
          where: { id: entry.id },
          data: { approvedSnapshot: newSnapshot },
        });

        if (entry.payslip) {
          await tx.payslip.update({
            where: { id: entry.payslip.id },
            data: {
              version: entry.payslip.version + 1,
              snapshotData: newSnapshot,
            },
          });
        }
      }

      await recomputePeriodTotals(tx, entry.payrollPeriodId);
      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: isApproved ? "POST_APPROVAL_CORRECTION_ADDED" : "PAYROLL_ADJUSTMENT_ADDED",
        summary: `Added ${input.type} "${input.title.trim()}" for ${entry.employee.employeeId}: ${cleanReason}`,
        metadata: { type: input.type, category: input.category, isPostApproval: isApproved, amount },
      });
    });

    return { success: true, adjustmentId: createdAdjId };
  }

  static async updateAdjustment(
    input: {
      adjustmentId: string;
      category?: AdjustmentCategory | string;
      title: string;
      amount: number;
      reason?: string;
    },
    actor: { userId: string; email?: string | null }
  ) {
    const rawAmount = toNumber(input.amount);
    const amount = roundINR(rawAmount);
    if (!Number.isFinite(rawAmount) || amount < 0) {
      throw new Error("Adjustment amount cannot be negative.");
    }
    if (!input.title.trim()) {
      throw new Error("Adjustment title or description is required.");
    }

    const adj = await activeDb.payrollAdjustment.findUnique({
      where: { id: input.adjustmentId },
      include: {
        payrollEntry: {
          include: {
            payrollPeriod: true,
            employee: { include: { salaryStructure: true } },
            adjustments: true,
          },
        },
      },
    });
    if (!adj) throw new Error("Adjustment not found.");
    const entry = adj.payrollEntry;
    if (entry.isVoided) throw new Error("Voided payroll entries cannot be edited.");
    if (entry.isLocked) {
      throw new Error("Approved payroll entries are locked and pre-approval adjustments cannot be edited.");
    }

    const nextCategory = input.category || adj.category;
    const nextTitle = input.title.trim();
    const nextReason = input.reason !== undefined ? input.reason.trim() || "Monthly preparation entry" : adj.reason;

    const updatedAdjustments = entry.adjustments.map((a: any) =>
      a.id === adj.id
        ? {
            type: a.type,
            category: nextCategory,
            title: nextTitle,
            amount,
            reason: nextReason,
          }
        : {
            type: a.type,
            category: a.category,
            title: a.title,
            amount: toNumber(a.amount),
            reason: a.reason,
          }
    );

    const policy = await this.getOrCreatePolicy();
    const lwpBasis = (policy.lwpDeductionBasis || "CALENDAR_DAYS") as LwpDeductionBasis;
    const calc = this.recalculateEntryFromAdjustments(entry, updatedAdjustments, lwpBasis);

    await activeDb.$transaction(async (tx: any) => {
      await tx.payrollAdjustment.update({
        where: { id: adj.id },
        data: {
          category: nextCategory,
          title: nextTitle,
          amount,
          reason: nextReason,
        },
      });
      await tx.payrollEntry.update({
        where: { id: entry.id },
        data: {
          overtimeAmount: calc.variableEarnings.overtimeAmount,
          extraDutyAmount: calc.variableEarnings.extraDutyAmount,
          bonusAmount: calc.variableEarnings.bonusAmount,
          incentiveAmount: calc.variableEarnings.incentiveAmount,
          arrearsAmount: calc.variableEarnings.arrearsAmount,
          reimbursementAmount: calc.variableEarnings.reimbursementAmount,
          otherEarningsAmount: calc.variableEarnings.otherEarningsAmount,
          advanceDeduction: calc.deductions.advanceDeduction,
          loanDeduction: calc.deductions.loanDeduction,
          penaltyDeduction: calc.deductions.penaltyDeduction,
          otherDeduction: calc.deductions.otherDeduction,
          grossSalary: calc.grossSalary,
          totalDeductions: calc.deductions.totalDeductions,
          netPay: calc.netPay,
          balanceAmount: Math.max(0, roundINR(calc.netPay - toNumber(entry.paidAmount))),
        },
      });
      await recomputePeriodTotals(tx, entry.payrollPeriodId);
      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "PAYROLL_ADJUSTMENT_UPDATED",
        summary: `Updated ${adj.type} "${nextTitle}" (${amount}) for ${entry.employee.employeeId}.`,
        metadata: { adjustmentId: adj.id, category: nextCategory, amount },
      });
    });

    return { success: true };
  }

  static async removeAdjustment(adjustmentId: string, actor: { userId: string; email?: string | null }) {
    const adj = await activeDb.payrollAdjustment.findUnique({
      where: { id: adjustmentId },
      include: {
        payrollEntry: {
          include: {
            payrollPeriod: true,
            employee: { include: { salaryStructure: true } },
            adjustments: true,
          },
        },
      },
    });
    if (!adj) throw new Error("Adjustment not found.");
    const entry = adj.payrollEntry;
    if (entry.isVoided) throw new Error("Voided payroll entries cannot be edited.");
    if (entry.isLocked) {
      throw new Error("Approved payroll entries are locked and adjustments cannot be deleted.");
    }

    const remaining = entry.adjustments.filter((a: any) => a.id !== adjustmentId);
    const policy = await this.getOrCreatePolicy();
    const lwpBasis = (policy.lwpDeductionBasis || "CALENDAR_DAYS") as LwpDeductionBasis;

    const calc = this.recalculateEntryFromAdjustments(
      entry,
      remaining.map((a: any) => ({
        type: a.type,
        category: a.category,
        title: a.title,
        amount: toNumber(a.amount),
        reason: a.reason,
      })),
      lwpBasis
    );

    await activeDb.$transaction(async (tx: any) => {
      await tx.payrollAdjustment.delete({ where: { id: adjustmentId } });
      await tx.payrollEntry.update({
        where: { id: entry.id },
        data: {
          overtimeAmount: calc.variableEarnings.overtimeAmount,
          extraDutyAmount: calc.variableEarnings.extraDutyAmount,
          bonusAmount: calc.variableEarnings.bonusAmount,
          incentiveAmount: calc.variableEarnings.incentiveAmount,
          arrearsAmount: calc.variableEarnings.arrearsAmount,
          reimbursementAmount: calc.variableEarnings.reimbursementAmount,
          otherEarningsAmount: calc.variableEarnings.otherEarningsAmount,
          advanceDeduction: calc.deductions.advanceDeduction,
          loanDeduction: calc.deductions.loanDeduction,
          penaltyDeduction: calc.deductions.penaltyDeduction,
          otherDeduction: calc.deductions.otherDeduction,
          grossSalary: calc.grossSalary,
          totalDeductions: calc.deductions.totalDeductions,
          netPay: calc.netPay,
          balanceAmount: Math.max(0, roundINR(calc.netPay - toNumber(entry.paidAmount))),
        },
      });
      await recomputePeriodTotals(tx, entry.payrollPeriodId);
      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "PAYROLL_ADJUSTMENT_REMOVED",
        summary: `Removed ${adj.type} "${adj.title}" for ${entry.employee.employeeId}.`,
      });
    });

    return { success: true };
  }

  // ------------------------------------------------------------------
  // 4. APPROVAL & SNAPSHOT LOCKING
  // ------------------------------------------------------------------
  private static assertReadyForApproval(entries: any[]) {
    if (entries.length === 0) {
      throw new Error("Cannot approve an empty payroll period.");
    }

    const blockingIssues: string[] = [];
    for (const entry of entries) {
      if (entry.isVoided) continue;
      const empLabel = `${entry.employee.employeeId} (${entry.employee.firstName} ${entry.employee.lastName})`;
      if (entry.pendingLeaveDays > 0) {
        blockingIssues.push(`${empLabel} has ${entry.pendingLeaveDays} pending leave day(s) awaiting review`);
      }
      if (entry.unapprovedAbsenceDays > 0 && !entry.attendanceReviewed) {
        blockingIssues.push(`${empLabel} has ${entry.unapprovedAbsenceDays} unapproved absence day(s) requiring review`);
      }
    }

    if (blockingIssues.length > 0) {
      throw new Error(
        `Attendance/Leave resolution required before payroll submission or approval: ${blockingIssues.join("; ")}.`
      );
    }
  }

  static async submitForApproval(periodId: string, actor: { userId: string; email?: string | null }) {
    const period = await activeDb.payrollPeriod.findUnique({
      where: { id: periodId },
      include: {
        entries: { include: { employee: true } },
      },
    });
    if (!period) throw new Error("Payroll period not found.");
    if (APPROVED_OR_LATER_STATUSES.has(period.status)) {
      throw new Error("Payroll period is already approved.");
    }

    this.assertReadyForApproval(period.entries);

    await activeDb.$transaction(async (tx: any) => {
      await tx.payrollPeriod.update({
        where: { id: periodId },
        data: {
          status: "PENDING_APPROVAL",
          submittedForApprovalById: actor.userId,
          submittedForApprovalAt: new Date(),
        },
      });
      await writePayrollAudit(tx, {
        payrollPeriodId: periodId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "SUBMITTED_FOR_APPROVAL",
        summary: `Submitted ${period.periodLabel} payroll for final approval.`,
      });
    });

    return { success: true };
  }

  static async approvePayrollPeriod(
    periodId: string,
    approvalNotes: string | null,
    actor: { userId: string; email?: string | null }
  ) {
    const period = await activeDb.payrollPeriod.findUnique({
      where: { id: periodId },
      include: {
        entries: {
          include: {
            employee: { include: { salaryStructure: true } },
            adjustments: { orderBy: { createdAt: "asc" } },
          },
        },
      },
    });
    if (!period) throw new Error("Payroll period not found.");
    if (APPROVED_OR_LATER_STATUSES.has(period.status)) {
      throw new Error("Payroll period has already been approved and locked.");
    }

    this.assertReadyForApproval(period.entries);
    const policy = await this.getOrCreatePolicy();
    const now = new Date();
    const activeEmployeeIds = period.entries
      .filter((e: any) => !e.isVoided)
      .map((e: any) => e.employeeId);
    const leaveSummaryByEmp = await getEmployeeLeaveSummariesForPayrollPeriod({
      employeeIds: activeEmployeeIds,
      year: period.year,
      month: period.month,
      leaveTrackingEnabled: Boolean(policy.leaveTrackingEnabled),
      defaultSlPerYear: policy.defaultSlPerYear,
      defaultElPerYear: policy.defaultElPerYear,
      defaultClPerYear: policy.defaultClPerYear,
      prismaClient: activeDb,
    });

    await activeDb.$transaction(async (tx: any) => {
      for (const entry of period.entries) {
        if (entry.isVoided) continue;
        const refNumber = formatPayslipReferenceNumber(period.monthKey, entry.employee.employeeId);
        const snapshot = buildPayslipSnapshot({
          referenceNumber: refNumber,
          generatedAtISO: now.toISOString(),
          period,
          policy,
          employee: entry.employee,
          salaryStructure: entry.employee.salaryStructure,
          entry,
          adjustments: entry.adjustments,
          leaveSummary: leaveSummaryByEmp.get(entry.employeeId) || null,
        });

        await tx.payrollEntry.update({
          where: { id: entry.id },
          data: {
            isLocked: true,
            approvedSnapshot: snapshot,
          },
        });
      }

      await tx.payrollPeriod.update({
        where: { id: periodId },
        data: {
          status: "APPROVED",
          approvedById: actor.userId,
          approvedAt: now,
          approvalNotes: approvalNotes?.trim() || null,
          lockedAt: now,
        },
      });

      await writePayrollAudit(tx, {
        payrollPeriodId: periodId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "PAYROLL_APPROVED_AND_LOCKED",
        summary: `Approved and locked ${period.periodLabel} payroll (${period.entries.filter((e: any) => !e.isVoided).length} employee snapshot(s)).`,
        metadata: { notes: approvalNotes?.trim() || null },
      });
    });

    return { success: true };
  }

  /**
   * Deletes an erroneous unapproved draft payroll entry individually, OR performs an
   * authorised void/reversal on an approved / financially-recorded entry without
   * affecting any other employee or silently erasing genuine financial records.
   */
  static async deleteOrVoidPayrollEntry(
    input: { payrollEntryId: string; reason: string; canApprove: boolean },
    actor: { userId: string; email?: string | null }
  ) {
    const cleanReason = (input.reason || "").trim();
    if (!cleanReason) {
      throw new Error("A reason is required for payroll entry deletion or voiding.");
    }

    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: input.payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: true,
        payslip: true,
        payments: true,
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Payroll entry is already voided.");

    const hasFinancialOrLockedRecords =
      Boolean(entry.isLocked) ||
      Boolean(entry.payslip) ||
      (entry.payments && entry.payments.length > 0);

    if (hasFinancialOrLockedRecords && !input.canApprove) {
      throw new Error(
        "This entry is approved or has payslip/payment records. Authorised approval permission (PAYROLL_APPROVE) is required to void/reverse it."
      );
    }

    const mode = hasFinancialOrLockedRecords ? "VOIDED" : "DELETED";

    await activeDb.$transaction(async (tx: any) => {
      if (hasFinancialOrLockedRecords) {
        const now = new Date();
        await tx.payrollEntry.update({
          where: { id: entry.id },
          data: {
            isVoided: true,
            entryStatus: "VOIDED",
            voidedAt: now,
            voidedById: actor.userId,
            voidReason: cleanReason,
          },
        });

        if (entry.payslip) {
          await tx.payslip.update({
            where: { id: entry.payslip.id },
            data: {
              isVoided: true,
              voidedAt: now,
              voidReason: cleanReason,
              referenceNumber: `${entry.payslip.referenceNumber}-VOID-${entry.revision || 1}`,
            },
          });
        }

        await writePayrollAudit(tx, {
          payrollPeriodId: entry.payrollPeriodId,
          payrollEntryId: entry.id,
          employeeId: entry.employeeId,
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: "PAYROLL_ENTRY_VOIDED",
          summary: `Voided ${entry.payrollPeriod.periodLabel} payroll entry for ${entry.employee.employeeId} (${entry.employee.firstName} ${entry.employee.lastName}). Reason: ${cleanReason}`,
          metadata: {
            employeeCode: entry.employee.employeeId,
            revision: entry.revision || 1,
            reason: cleanReason,
            hadPayslip: Boolean(entry.payslip),
            paymentCount: entry.payments?.length || 0,
          },
        });
      } else {
        await tx.payrollEntry.delete({
          where: { id: entry.id },
        });

        await writePayrollAudit(tx, {
          payrollPeriodId: entry.payrollPeriodId,
          employeeId: entry.employeeId,
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: "PAYROLL_ENTRY_DELETED",
          summary: `Deleted draft ${entry.payrollPeriod.periodLabel} payroll entry for ${entry.employee.employeeId} (${entry.employee.firstName} ${entry.employee.lastName}). Reason: ${cleanReason}`,
          metadata: {
            employeeCode: entry.employee.employeeId,
            deletedEntryId: entry.id,
            reason: cleanReason,
          },
        });
      }

      await recomputePeriodTotals(tx, entry.payrollPeriodId);
    });

    return { success: true, mode };
  }

  /**
   * Generates or regenerates a single employee's payroll entry inside a monthly period
   * (e.g. after individual draft deletion or when an employee joins mid-month).
   * Leaves all other employees' entries, adjustments, payslips, and payments untouched.
   */
  static async regenerateSingleEmployeeEntry(
    input: { periodId: string; employeeId: string; todayISTOverride?: string },
    actor: { userId: string; email?: string | null }
  ) {
    const period = await activeDb.payrollPeriod.findUnique({
      where: { id: input.periodId },
      include: {
        entries: {
          where: { employeeId: input.employeeId },
        },
      },
    });
    if (!period) throw new Error("Payroll period not found.");

    const existingActive = period.entries.find((e: any) => !e.isVoided);
    if (existingActive) {
      throw new Error(
        "An active payroll entry already exists for this employee in the selected month. Delete or void it first before regenerating."
      );
    }

    const employee = await activeDb.employee.findUnique({
      where: { id: input.employeeId },
      include: { salaryStructure: true },
    });
    if (!employee) throw new Error("Employee not found.");
    if (employee.status !== "ACTIVE" || !employee.salaryStructure?.isActive) {
      throw new Error("Employee must be ACTIVE with an active monthly salary structure.");
    }

    const policy = await this.getOrCreatePolicy();
    const companyWeeklyOffs = parseWeeklyOffDays(policy.weeklyOffDays, [0]);
    const lwpBasis = (policy.lwpDeductionBasis || "CALENDAR_DAYS") as LwpDeductionBasis;
    const weeklyOffOverrides = new Map<string, number[]>();
    if (Array.isArray(employee.salaryStructure.weeklyOffOverride)) {
      weeklyOffOverrides.set(
        employee.id,
        parseWeeklyOffDays(employee.salaryStructure.weeklyOffOverride, companyWeeklyOffs, true)
      );
    }

    const attendanceMap = await aggregateMonthlyAttendanceForEmployees({
      year: period.year,
      month: period.month,
      employeeIds: [employee.id],
      companyWeeklyOffDays: companyWeeklyOffs,
      employeeWeeklyOffOverrides: weeklyOffOverrides,
      attendanceTrackingEnabled: Boolean(policy.attendanceTrackingEnabled),
      leaveTrackingEnabled: Boolean(policy.leaveTrackingEnabled),
      attendanceTrackingStartDateKey: policy.attendanceTrackingStartDateKey,
      todayISTOverride: input.todayISTOverride,
      prismaClient: activeDb,
    });
    const att = attendanceMap.get(employee.id)!;
    const s = employee.salaryStructure;
    const initialAttendanceReviewed = att.unmarkedDays === 0 && att.pendingLeaveDays === 0;

    const calc = calculateMonthlyPayroll({
      components: {
        basicSalary: toNumber(s.basicSalary),
        hra: toNumber(s.hra),
        conveyanceAllowance: toNumber(s.conveyanceAllowance),
        mobileAllowance: toNumber(s.mobileAllowance),
        raincoatAllowance: toNumber(s.raincoatAllowance),
        medicalAllowance: toNumber(s.medicalAllowance),
        specialAllowance: toNumber(s.specialAllowance),
        otherAllowance: toNumber(s.otherAllowance),
      },
      statutory: {
        pfApplicable: Boolean(s.pfApplicable),
        pfEmployeeAmount: toNumber(s.pfEmployeeAmount),
        pfEmployerAmount: toNumber(s.pfEmployerAmount),
        esiApplicable: Boolean(s.esiApplicable),
        esiEmployeeAmount: toNumber(s.esiEmployeeAmount),
        esiEmployerAmount: toNumber(s.esiEmployerAmount),
        ptApplicable: Boolean(s.ptApplicable),
        ptAmount: toNumber(s.ptAmount),
        tdsApplicable: Boolean(s.tdsApplicable),
        tdsAmount: toNumber(s.tdsAmount),
      },
      attendance: {
        ...att,
        paidDays: att.calendarDays,
        attendanceReviewed: initialAttendanceReviewed,
      },
      adjustments: [],
      lwpDeductionBasis: lwpBasis,
    });

    const nextRevision =
      period.entries.reduce((max: number, e: any) => Math.max(max, e.revision || 1), 0) + 1;

    const created = await activeDb.$transaction(async (tx: any) => {
      const row = await tx.payrollEntry.create({
        data: {
          payrollPeriodId: period.id,
          employeeId: employee.id,
          revision: nextRevision,
          salaryStructureId: s.id,
          calendarDays: att.calendarDays,
          paidDays: att.calendarDays,
          paidDaysManualOverride: false,
          presentDays: att.presentDays,
          preTrackingDays: att.preTrackingDays || 0,
          weeklyOffDays: att.weeklyOffDays,
          holidayDays: att.holidayDays,
          paidLeaveDays: att.paidLeaveDays,
          unpaidLeaveDays: att.unpaidLeaveDays,
          pendingLeaveDays: att.pendingLeaveDays,
          unapprovedAbsenceDays: att.unapprovedAbsenceDays,
          reviewedUnapprovedDeductDays: att.reviewedUnapprovedDeductDays,
          totalPayableDays: calc.totalPayableDays,
          totalDutyMinutes: att.totalDutyMinutes,
          attendanceReviewed: initialAttendanceReviewed,
          perDayRate: calc.deductions.perDayRate,
          basicSalary: toNumber(s.basicSalary),
          hra: toNumber(s.hra),
          conveyanceAllowance: toNumber(s.conveyanceAllowance),
          mobileAllowance: toNumber(s.mobileAllowance),
          raincoatAllowance: toNumber(s.raincoatAllowance),
          medicalAllowance: toNumber(s.medicalAllowance),
          specialAllowance: toNumber(s.specialAllowance),
          otherAllowance: toNumber(s.otherAllowance),
          overtimeAmount: 0,
          extraDutyAmount: 0,
          bonusAmount: 0,
          incentiveAmount: 0,
          arrearsAmount: 0,
          reimbursementAmount: 0,
          otherEarningsAmount: 0,
          lwpDeduction: calc.deductions.lwpDeduction,
          pfDeduction: calc.deductions.pfDeduction,
          esiDeduction: calc.deductions.esiDeduction,
          ptDeduction: calc.deductions.ptDeduction,
          tdsDeduction: calc.deductions.tdsDeduction,
          advanceDeduction: 0,
          loanDeduction: 0,
          penaltyDeduction: 0,
          otherDeduction: 0,
          grossSalary: calc.grossSalary,
          totalDeductions: calc.deductions.totalDeductions,
          netPay: calc.netPay,
          paymentStatus: "UNPAID",
          paidAmount: 0,
          balanceAmount: calc.netPay,
        },
      });

      await recomputePeriodTotals(tx, period.id);
      await writePayrollAudit(tx, {
        payrollPeriodId: period.id,
        payrollEntryId: row.id,
        employeeId: employee.id,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "PAYROLL_ENTRY_REGENERATED",
        summary: `Generated individual ${period.periodLabel} payroll entry (rev ${nextRevision}) for ${employee.employeeId}.`,
        metadata: { employeeCode: employee.employeeId, revision: nextRevision },
      });
      return row;
    });

    return { success: true, entryId: created.id };
  }

  /**
   * Approves and locks an individual employee's payroll entry (for example after individual
   * regeneration or mid-month onboarding into an already-running payroll month).
   */
  static async approveSinglePayrollEntry(
    payrollEntryId: string,
    approvalNotes: string | null,
    actor: { userId: string; email?: string | null }
  ) {
    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: { include: { salaryStructure: true } },
        adjustments: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Voided entries cannot be approved.");
    if (entry.isLocked) throw new Error("Payroll entry is already approved and locked.");

    this.assertReadyForApproval([entry]);
    const policy = await this.getOrCreatePolicy();
    const now = new Date();
    const leaveSummaryByEmp = await getEmployeeLeaveSummariesForPayrollPeriod({
      employeeIds: [entry.employeeId],
      year: entry.payrollPeriod.year,
      month: entry.payrollPeriod.month,
      leaveTrackingEnabled: Boolean(policy.leaveTrackingEnabled),
      defaultSlPerYear: policy.defaultSlPerYear,
      defaultElPerYear: policy.defaultElPerYear,
      defaultClPerYear: policy.defaultClPerYear,
      prismaClient: activeDb,
    });
    const refNumber = formatPayslipReferenceNumber(entry.payrollPeriod.monthKey, entry.employee.employeeId);
    const snapshot = buildPayslipSnapshot({
      referenceNumber: refNumber,
      generatedAtISO: now.toISOString(),
      period: entry.payrollPeriod,
      policy,
      employee: entry.employee,
      salaryStructure: entry.employee.salaryStructure,
      entry,
      adjustments: entry.adjustments,
      leaveSummary: leaveSummaryByEmp.get(entry.employeeId) || null,
    });

    await activeDb.$transaction(async (tx: any) => {
      await tx.payrollEntry.update({
        where: { id: entry.id },
        data: {
          isLocked: true,
          approvedSnapshot: snapshot,
        },
      });

      if (!APPROVED_OR_LATER_STATUSES.has(entry.payrollPeriod.status)) {
        const remainingUnlocked = await tx.payrollEntry.count({
          where: { payrollPeriodId: entry.payrollPeriodId, isVoided: false, isLocked: false },
        });
        if (remainingUnlocked === 0) {
          await tx.payrollPeriod.update({
            where: { id: entry.payrollPeriodId },
            data: {
              status: "APPROVED",
              approvedById: actor.userId,
              approvedAt: now,
              lockedAt: now,
            },
          });
        }
      }

      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "SINGLE_PAYROLL_ENTRY_APPROVED",
        summary: `Approved and locked individual payroll entry for ${entry.employee.employeeId}.`,
        metadata: { notes: approvalNotes?.trim() || null },
      });
    });

    return { success: true };
  }

  // ------------------------------------------------------------------
  // 5. PAYSLIP GENERATION & PROTECTED PDF BYTES
  // ------------------------------------------------------------------
  static async generatePayslipsForPeriod(
    input: { periodId: string; employeeIds?: string[] },
    actor: { userId: string; email?: string | null }
  ) {
    const period = await activeDb.payrollPeriod.findUnique({
      where: { id: input.periodId },
      include: {
        entries: {
          where: { isVoided: false },
          include: {
            employee: { include: { salaryStructure: true } },
            adjustments: { orderBy: { createdAt: "asc" } },
            payslip: true,
          },
        },
      },
    });
    if (!period) throw new Error("Payroll period not found.");

    const activeEntries = period.entries.filter((e: any) => !e.isVoided);
    const targetEntries =
      input.employeeIds && input.employeeIds.length > 0
        ? activeEntries.filter((e: any) => input.employeeIds!.includes(e.employeeId))
        : activeEntries;

    if (targetEntries.length === 0) {
      throw new Error("No eligible payroll entries found for payslip generation.");
    }

    const policy = await this.getOrCreatePolicy();
    const leaveSummaryByEmp = await getEmployeeLeaveSummariesForPayrollPeriod({
      employeeIds: targetEntries.map((e: any) => e.employeeId),
      year: period.year,
      month: period.month,
      leaveTrackingEnabled: Boolean(policy.leaveTrackingEnabled),
      defaultSlPerYear: policy.defaultSlPerYear,
      defaultElPerYear: policy.defaultElPerYear,
      defaultClPerYear: policy.defaultClPerYear,
      prismaClient: activeDb,
    });
    let createdCount = 0;
    let skippedExistingCount = 0;
    let failedCount = 0;
    const items: Array<{
      employeeId: string;
      employeeCode: string;
      employeeName: string;
      status: "CREATED" | "SKIPPED_EXISTS" | "FAILED";
      referenceNumber?: string;
      error?: string;
    }> = [];

    await activeDb.$transaction(async (tx: any) => {
      for (const entry of targetEntries) {
        const empCode = entry.employee.employeeId;
        const empName = `${entry.employee.firstName} ${entry.employee.lastName}`.trim();

        if (entry.payslip && !entry.payslip.isVoided) {
          skippedExistingCount++;
          items.push({
            employeeId: entry.employeeId,
            employeeCode: empCode,
            employeeName: empName,
            status: "SKIPPED_EXISTS",
            referenceNumber: entry.payslip.referenceNumber,
          });
          continue;
        }

        if (!entry.isLocked) {
          failedCount++;
          items.push({
            employeeId: entry.employeeId,
            employeeCode: empCode,
            employeeName: empName,
            status: "FAILED",
            error: "Payroll entry must be approved before generating an official payslip.",
          });
          continue;
        }

        try {
          const refNumber = formatPayslipReferenceNumber(period.monthKey, empCode);
          const nowISO = new Date().toISOString();
          const snapshot: PayslipSnapshot =
            (entry.approvedSnapshot as PayslipSnapshot) ||
            buildPayslipSnapshot({
              referenceNumber: refNumber,
              generatedAtISO: nowISO,
              period,
              policy,
              employee: entry.employee,
              salaryStructure: entry.employee.salaryStructure,
              entry,
              adjustments: entry.adjustments,
              leaveSummary: leaveSummaryByEmp.get(entry.employeeId) || null,
            });

          const existingPayslipVersions =
            typeof tx.payslip.findMany === "function"
              ? await tx.payslip.findMany({
                  where: { payrollPeriodId: period.id, employeeId: entry.employeeId },
                  select: { version: true },
                })
              : [];
          const maxExistingVersion = existingPayslipVersions.reduce(
            (max: number, p: any) => Math.max(max, p.version || 0),
            0
          );
          const nextPayslipVersion = Math.max(entry.revision || 1, maxExistingVersion + 1);

          await tx.payslip.create({
            data: {
              payrollEntryId: entry.id,
              payrollPeriodId: period.id,
              employeeId: entry.employeeId,
              referenceNumber: refNumber,
              monthKey: period.monthKey,
              version: nextPayslipVersion,
              snapshotData: snapshot,
              generatedById: actor.userId,
              emailStatus: entry.employee.email ? "NOT_SENT" : "NO_EMAIL",
              emailRecipient: entry.employee.email || null,
            },
          });
          createdCount++;
          items.push({
            employeeId: entry.employeeId,
            employeeCode: empCode,
            employeeName: empName,
            status: "CREATED",
            referenceNumber: refNumber,
          });
        } catch (err: any) {
          failedCount++;
          items.push({
            employeeId: entry.employeeId,
            employeeCode: empCode,
            employeeName: empName,
            status: "FAILED",
            error: err?.message || "Failed to create payslip record.",
          });
        }
      }

      if (period.status === "APPROVED" && createdCount > 0) {
        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: { status: "PAYSLIPS_GENERATED" },
        });
      }

      await writePayrollAudit(tx, {
        payrollPeriodId: period.id,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "PAYSLIPS_GENERATED",
        summary: `Generated ${createdCount} individual payslip(s) for ${period.periodLabel} (${skippedExistingCount} already existed, ${failedCount} failed).`,
      });
    });

    if (createdCount === 0 && skippedExistingCount === 0 && failedCount > 0) {
      throw new Error(items.find((i) => i.error)?.error || "Payslip generation failed.");
    }

    return {
      success: true,
      createdCount,
      skippedExistingCount,
      failedCount,
      items,
    };
  }

  static async generatePayslipPdfBytes(payslipId: string): Promise<{
    pdfBytes: Uint8Array;
    filename: string;
    referenceNumber: string;
  }> {
    const payslip = await activeDb.payslip.findUnique({
      where: { id: payslipId },
      include: {
        employee: { include: { salaryStructure: true } },
        payrollPeriod: true,
        payrollEntry: true,
      },
    });
    if (!payslip) throw new Error("Payslip record not found.");
    if (payslip.isVoided || payslip.payrollEntry?.isVoided) {
      throw new Error("This payslip has been voided/replaced and cannot be downloaded or emailed.");
    }

    const rawSnapshot = payslip.snapshotData as PayslipSnapshot;
    const salaryStructure = payslip.employee?.salaryStructure || null;
    const policy = await this.getOrCreatePolicy().catch(() => null);

    let leaveSummary = rawSnapshot.attendance?.leaveSummary;
    if (!policy?.leaveTrackingEnabled) {
      leaveSummary = {
        sickLeaveUsed: 0,
        earnedLeaveUsed: 0,
        casualLeaveUsed: 0,
        balanceSl: 0,
        balanceEl: 0,
        balanceCl: 0,
      };
    } else if (!leaveSummary && payslip.payrollPeriod?.year && payslip.payrollPeriod?.month) {
      const leaveMap = await getEmployeeLeaveSummariesForPayrollPeriod({
        employeeIds: [payslip.employeeId],
        year: payslip.payrollPeriod.year,
        month: payslip.payrollPeriod.month,
        leaveTrackingEnabled: Boolean(policy?.leaveTrackingEnabled),
        defaultSlPerYear: policy?.defaultSlPerYear,
        defaultElPerYear: policy?.defaultElPerYear,
        defaultClPerYear: policy?.defaultClPerYear,
        prismaClient: activeDb,
      });
      leaveSummary = leaveMap.get(payslip.employeeId);
    }

    const hydratedSnapshot: PayslipSnapshot = {
      ...rawSnapshot,
      company: {
        name: rawSnapshot.company?.name || policy?.companyName || "SUNSHINE ELDERCARE",
        legalName: rawSnapshot.company?.legalName || policy?.companyLegalName || OFFICIAL_COMPANY_LEGAL_NAME,
        address: resolveOfficialCompanyAddress(rawSnapshot.company?.address || policy?.companyAddress),
        contactEmail: rawSnapshot.company?.contactEmail || policy?.contactEmail || OFFICIAL_COMPANY_CONTACT_EMAIL,
      },
      employee: {
        ...rawSnapshot.employee,
        panNumber: rawSnapshot.employee?.panNumber || salaryStructure?.panNumber || null,
        uanNumber: rawSnapshot.employee?.uanNumber ?? salaryStructure?.uanNumber ?? null,
        maskedAadhaarNumber:
          rawSnapshot.employee?.maskedAadhaarNumber ??
          maskAadhaarNumber(salaryStructure?.aadhaarNumber),
        epfNumber: rawSnapshot.employee?.epfNumber ?? salaryStructure?.epfNumber ?? null,
        esicNumber: rawSnapshot.employee?.esicNumber ?? salaryStructure?.esicNumber ?? null,
      },
      attendance: {
        ...rawSnapshot.attendance,
        paidDays:
          rawSnapshot.attendance?.paidDays !== undefined && rawSnapshot.attendance?.paidDays !== null
            ? Number(rawSnapshot.attendance.paidDays)
            : payslip.payrollEntry?.paidDays !== undefined && payslip.payrollEntry?.paidDays !== null
            ? toNumber(payslip.payrollEntry.paidDays)
            : rawSnapshot.attendance?.totalPayableDays,
        leaveSummary,
      },
      breakdown: rawSnapshot.breakdown ?? {
        incentiveAmount: roundINR(toNumber(payslip.payrollEntry?.incentiveAmount)),
        advanceBonusAmount: roundINR(toNumber(payslip.payrollEntry?.bonusAmount)),
        advanceSalaryAmount: roundINR(toNumber(payslip.payrollEntry?.advanceDeduction)),
      },
    };

    const pdfBytes = await generatePayslipPdfBuffer(hydratedSnapshot);
    const safeCode = payslip.employee.employeeId.replace(/[^A-Za-z0-9_-]/g, "_");
    const filename = `Payslip-${safeCode}-${payslip.monthKey}.pdf`;

    return {
      pdfBytes,
      filename,
      referenceNumber: payslip.referenceNumber,
    };
  }

  // ------------------------------------------------------------------
  // 6. PAYSLIP EMAIL DELIVERY (STRICTLY SEPARATED FROM PAYMENT STATUS)
  // ------------------------------------------------------------------
  static async sendPayslipEmail(
    payslipId: string,
    actor: { userId: string; email?: string | null }
  ): Promise<{ success: boolean; error?: string; emailStatus: string }> {
    const payslip = await activeDb.payslip.findUnique({
      where: { id: payslipId },
      include: {
        employee: true,
        payrollPeriod: true,
        payrollEntry: true,
      },
    });
    if (!payslip) throw new Error("Payslip record not found.");
    if (payslip.isVoided || payslip.payrollEntry?.isVoided) {
      throw new Error("This payslip has been voided/replaced and cannot be emailed.");
    }

    const recipient = payslip.employee.email?.trim() || "";
    const subject = `Your ${payslip.payrollPeriod.periodLabel} Salary Slip – Sunshine Eldercare`;

    if (!recipient) {
      await activeDb.payslip.update({
        where: { id: payslip.id },
        data: {
          emailStatus: "NO_EMAIL",
          lastEmailError: "Employee record does not have an email address.",
        },
      });
      return {
        success: false,
        emailStatus: "NO_EMAIL",
        error: "Employee record does not have an email address.",
      };
    }

    const { pdfBytes, filename } = await this.generatePayslipPdfBytes(payslip.id);
    const employeeName = `${payslip.employee.firstName} ${payslip.employee.lastName}`.trim();

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a; line-height: 1.6;">
        <div style="background: #091329; color: #ffffff; padding: 20px 24px; border-bottom: 3px solid #B08A4A;">
          <h2 style="margin: 0; font-size: 18px; letter-spacing: 0.5px;">SUNSHINE ELDERCARE</h2>
          <p style="margin: 4px 0 0; font-size: 12px; color: #cbd5e1;">Official Monthly Salary Slip Notification</p>
        </div>
        <div style="padding: 24px; background: #ffffff; border: 1px solid #e2e8f0;">
          <p>Dear <strong>${employeeName}</strong> (${payslip.employee.employeeId}),</p>
          <p>Please find attached your official salary slip for the payroll period <strong>${payslip.payrollPeriod.periodLabel}</strong>.</p>
          <p style="background: #f8fafc; padding: 12px 16px; border-left: 3px solid #091329; font-size: 13px;">
            <strong>Payslip Reference:</strong> ${payslip.referenceNumber}<br/>
            <strong>Payroll Period:</strong> ${payslip.payrollPeriod.periodLabel}
          </p>
          <p style="font-size: 13px; color: #475569;">This is an automated official communication. Please review the attached PDF document for full attendance, earnings, and deductions details. For any payroll clarifications, reply or contact info.sunshineeldercare@gmail.com.</p>
          <p style="margin-top: 24px;">Warm regards,<br/><strong>Sunshine Eldercare Administration</strong></p>
        </div>
      </div>
    `;

    const text = `Dear ${employeeName} (${payslip.employee.employeeId}),\n\nPlease find attached your salary slip for ${payslip.payrollPeriod.periodLabel} (Reference: ${payslip.referenceNumber}).\n\nFor queries, please contact info.sunshineeldercare@gmail.com.\n\nRegards,\nSunshine Eldercare Administration`;

    const policy = await this.getOrCreatePolicy();
    const sendResult = await activeEmailService.send({
      to: recipient,
      subject,
      html,
      text,
      replyTo: policy.contactEmail || "info.sunshineeldercare@gmail.com",
      attachments: [
        {
          filename,
          content: pdfBytes,
          contentType: "application/pdf",
        },
      ],
    });

    const newStatus = sendResult.success ? "SENT" : "FAILED";
    const safeError = sendResult.error ? String(sendResult.error).slice(0, 300) : null;

    await activeDb.$transaction(async (tx: any) => {
      await tx.payslipEmailLog.create({
        data: {
          payslipId: payslip.id,
          employeeId: payslip.employeeId,
          recipientEmail: recipient,
          subject,
          status: newStatus,
          messageId: sendResult.messageId || null,
          errorMessage: safeError,
          sentById: actor.userId,
          sentByEmail: actor.email || null,
        },
      });

      await tx.payslip.update({
        where: { id: payslip.id },
        data: {
          emailStatus: newStatus,
          emailRecipient: recipient,
          lastEmailSentAt: sendResult.success ? new Date() : payslip.lastEmailSentAt,
          lastEmailError: sendResult.success ? null : safeError,
          emailSentCount: sendResult.success ? payslip.emailSentCount + 1 : payslip.emailSentCount,
        },
      });

      // Security requirement: log non-financial delivery metadata ONLY, never salary figures
      await writePayrollAudit(tx, {
        payrollPeriodId: payslip.payrollPeriodId,
        payrollEntryId: payslip.payrollEntryId,
        employeeId: payslip.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: sendResult.success ? "PAYSLIP_EMAIL_SENT" : "PAYSLIP_EMAIL_FAILED",
        summary: `Payslip email ${newStatus} to ${recipient} (${payslip.referenceNumber}).`,
        metadata: {
          payslipId: payslip.id,
          referenceNumber: payslip.referenceNumber,
          status: newStatus,
        },
      });
    });

    logger.info("Payslip email delivery attempted", {
      payslipId: payslip.id,
      employeeCode: payslip.employee.employeeId,
      status: newStatus,
    });

    return {
      success: Boolean(sendResult.success),
      emailStatus: newStatus,
      error: safeError || undefined,
    };
  }

  static async sendBatchPayslipEmails(
    payslipIds: string[],
    actor: { userId: string; email?: string | null }
  ) {
    const results: Array<{ payslipId: string; success: boolean; emailStatus: string; error?: string }> = [];
    for (const id of payslipIds) {
      const r = await this.sendPayslipEmail(id, actor);
      results.push({ payslipId: id, ...r });
    }
    return {
      total: results.length,
      sent: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  }

  /**
   * Emails ONLY generated, non-voided payslips whose email has NOT been sent yet
   * (NOT_SENT or FAILED), attaching exclusively each employee's own PDF.
   */
  static async sendMissingPayslipsForPeriod(
    periodId: string,
    actor: { userId: string; email?: string | null }
  ) {
    const period = await activeDb.payrollPeriod.findUnique({
      where: { id: periodId },
      include: {
        entries: {
          where: { isVoided: false },
          include: {
            employee: true,
            payslip: true,
          },
        },
      },
    });
    if (!period) throw new Error("Payroll period not found.");

    const eligiblePayslipIds = period.entries
      .filter(
        (e: any) =>
          !e.isVoided &&
          e.payslip &&
          !e.payslip.isVoided &&
          e.payslip.emailStatus !== "SENT"
      )
      .map((e: any) => e.payslip.id);

    if (eligiblePayslipIds.length === 0) {
      return {
        total: 0,
        sent: 0,
        failed: 0,
        results: [],
      };
    }

    return this.sendBatchPayslipEmails(eligiblePayslipIds, actor);
  }

  // ------------------------------------------------------------------
  // 7. MANUAL SALARY PAYMENT RECORDING (PARTIAL OR FULL)
  // ------------------------------------------------------------------
  static async recordSalaryPayment(
    input: {
      payrollEntryId: string;
      amount: number;
      paymentDate: string;
      paymentMode: string;
      referenceNumber?: string;
      chequeNumber?: string;
      remarks?: string;
    },
    actor: { userId: string; email?: string | null }
  ) {
    const amount = roundINR(toNumber(input.amount));
    if (amount <= 0) {
      throw new Error("Payment amount must be greater than zero.");
    }

    const payDate = new Date(input.paymentDate);
    if (isNaN(payDate.getTime())) {
      throw new Error("Valid payment date is required.");
    }

    const entry = await activeDb.payrollEntry.findUnique({
      where: { id: input.payrollEntryId },
      include: {
        payrollPeriod: true,
        employee: true,
        payments: true,
      },
    });
    if (!entry) throw new Error("Payroll entry not found.");
    if (entry.isVoided) throw new Error("Cannot record payment on a voided payroll entry.");
    if (!entry.isLocked && !APPROVED_OR_LATER_STATUSES.has(entry.payrollPeriod.status)) {
      throw new Error("Cannot record salary payment before payroll is approved.");
    }

    const netPay = toNumber(entry.netPay);
    const currentPaid = roundINR(
      entry.payments.reduce((acc: number, p: any) => roundINR(acc + toNumber(p.amount)), 0)
    );
    const remainingBalance = Math.max(0, roundINR(netPay - currentPaid));

    if (remainingBalance <= 0) {
      throw new Error("Salary for this employee is already marked Paid in full.");
    }
    if (amount > roundINR(remainingBalance + 0.01)) {
      throw new Error(
        `Payment amount exceeds remaining payable balance (${remainingBalance.toFixed(2)}).`
      );
    }

    const updated = await activeDb.$transaction(async (tx: any) => {
      const payment = await tx.salaryPayment.create({
        data: {
          payrollEntryId: entry.id,
          payrollPeriodId: entry.payrollPeriodId,
          employeeId: entry.employeeId,
          amount,
          paymentDate: payDate,
          paymentMode: input.paymentMode || "BANK_TRANSFER",
          referenceNumber: input.referenceNumber?.trim() || null,
          chequeNumber: input.chequeNumber?.trim() || null,
          remarks: input.remarks?.trim() || null,
          recordedById: actor.userId,
          recordedByEmail: actor.email || null,
        },
      });

      const newPaid = roundINR(currentPaid + amount);
      const newBalance = Math.max(0, roundINR(netPay - newPaid));
      const newPaymentStatus =
        newBalance <= 0.01 ? "PAID" : newPaid > 0 ? "PARTIALLY_PAID" : "UNPAID";

      const updatedEntry = await tx.payrollEntry.update({
        where: { id: entry.id },
        data: {
          paidAmount: newPaid,
          balanceAmount: newBalance,
          paymentStatus: newPaymentStatus,
        },
      });

      const allEntries = await tx.payrollEntry.findMany({
        where: { payrollPeriodId: entry.payrollPeriodId, isVoided: false },
        select: { paymentStatus: true, paidAmount: true },
      });

      const allPaid = allEntries.length > 0 && allEntries.every((e: any) => e.paymentStatus === "PAID");
      const anyPaid = allEntries.some((e: any) => toNumber(e.paidAmount) > 0);
      const nextPeriodStatus = allPaid
        ? "PAYMENT_COMPLETED"
        : anyPaid
        ? "PAYMENT_PARTIALLY_COMPLETED"
        : entry.payrollPeriod.status;

      await recomputePeriodTotals(tx, entry.payrollPeriodId);
      await tx.payrollPeriod.update({
        where: { id: entry.payrollPeriodId },
        data: { status: nextPeriodStatus },
      });

      await writePayrollAudit(tx, {
        payrollPeriodId: entry.payrollPeriodId,
        payrollEntryId: entry.id,
        employeeId: entry.employeeId,
        actorUserId: actor.userId,
        actorEmail: actor.email,
        action: "MANUAL_PAYMENT_RECORDED",
        summary: `Recorded ${input.paymentMode} salary payment for ${entry.employee.employeeId} (${newPaymentStatus}).`,
        metadata: {
          paymentId: payment.id,
          paymentMode: input.paymentMode,
          paymentStatus: newPaymentStatus,
          referenceNumber: input.referenceNumber?.trim() || null,
          chequeNumber: input.chequeNumber?.trim() || null,
        },
      });

      return { payment, entry: updatedEntry };
    });

    return updated;
  }

  // ------------------------------------------------------------------
  // 8. REPORTING & PAYROLL HISTORY
  // ------------------------------------------------------------------
  static async getReportsOverview(filters?: { year?: number; employeeId?: string }) {
    const periodWhere: any = {};
    if (filters?.year) periodWhere.year = filters.year;

    const periods = await activeDb.payrollPeriod.findMany({
      where: periodWhere,
      orderBy: [{ year: "desc" }, { month: "desc" }],
      include: {
        entries: {
          where: filters?.employeeId ? { employeeId: filters.employeeId, isVoided: false } : { isVoided: false },
          include: {
            employee: true,
            payslip: {
              select: {
                id: true,
                referenceNumber: true,
                emailStatus: true,
                lastEmailSentAt: true,
                lastEmailError: true,
                emailSentCount: true,
              },
            },
          },
          orderBy: { employee: { employeeId: "asc" } },
        },
      },
    });

    const monthlySummaries = periods.map((p: any) => {
      const entries = p.entries || [];
      let gross = 0;
      let deductions = 0;
      let net = 0;
      let paid = 0;
      let incentivesBonus = 0;
      let overtimeExtra = 0;
      let emailsSent = 0;
      let emailsFailed = 0;
      let paidCount = 0;

      for (const e of entries) {
        gross = roundINR(gross + toNumber(e.grossSalary));
        deductions = roundINR(deductions + toNumber(e.totalDeductions));
        net = roundINR(net + toNumber(e.netPay));
        paid = roundINR(paid + toNumber(e.paidAmount));
        incentivesBonus = roundINR(incentivesBonus + toNumber(e.bonusAmount) + toNumber(e.incentiveAmount));
        overtimeExtra = roundINR(overtimeExtra + toNumber(e.overtimeAmount) + toNumber(e.extraDutyAmount));
        if (e.paymentStatus === "PAID") paidCount++;
        if (e.payslip?.emailStatus === "SENT") emailsSent++;
        if (e.payslip?.emailStatus === "FAILED") emailsFailed++;
      }

      return {
        id: p.id,
        year: p.year,
        month: p.month,
        monthKey: p.monthKey,
        periodLabel: p.periodLabel,
        status: p.status,
        employeeCount: entries.length,
        paidCount,
        totalGrossPay: gross,
        totalDeductions: deductions,
        totalNetPay: net,
        totalPaidAmount: paid,
        pendingBalance: Math.max(0, roundINR(net - paid)),
        incentivesBonus,
        overtimeExtra,
        emailsSent,
        emailsFailed,
      };
    });

    const recentEmailLogs = await activeDb.payslipEmailLog.findMany({
      where: filters?.employeeId ? { employeeId: filters.employeeId } : undefined,
      orderBy: { createdAt: "desc" },
      take: 40,
      include: {
        payslip: {
          select: {
            referenceNumber: true,
            monthKey: true,
            employee: {
              select: { employeeId: true, firstName: true, lastName: true },
            },
          },
        },
      },
    });

    const employeeHistoryRows: any[] = [];
    for (const p of periods) {
      for (const e of p.entries || []) {
        employeeHistoryRows.push({
          monthKey: p.monthKey,
          periodLabel: p.periodLabel,
          periodStatus: p.status,
          employeeId: e.employeeId,
          employeeCode: e.employee.employeeId,
          employeeName: `${e.employee.firstName} ${e.employee.lastName}`.trim(),
          designation: e.employee.designation,
          grossSalary: toNumber(e.grossSalary),
          totalDeductions: toNumber(e.totalDeductions),
          netPay: toNumber(e.netPay),
          paidAmount: toNumber(e.paidAmount),
          balanceAmount: toNumber(e.balanceAmount),
          paymentStatus: e.paymentStatus,
          bonusIncentive: roundINR(toNumber(e.bonusAmount) + toNumber(e.incentiveAmount)),
          overtimeExtra: roundINR(toNumber(e.overtimeAmount) + toNumber(e.extraDutyAmount)),
          payslipRef: e.payslip?.referenceNumber || null,
          emailStatus: e.payslip?.emailStatus || "NOT_GENERATED",
        });
      }
    }

    return {
      monthlySummaries,
      employeeHistoryRows,
      recentEmailLogs,
    };
  }

  /**
   * Lightweight email delivery log query used for fast initial page & refresh loads.
   */
  static async getRecentEmailLogs(limit = 40) {
    return activeDb.payslipEmailLog.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        payslip: {
          select: {
            referenceNumber: true,
            monthKey: true,
            employee: {
              select: { employeeId: true, firstName: true, lastName: true },
            },
          },
        },
      },
    });
  }
}
