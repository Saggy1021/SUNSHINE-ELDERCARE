import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import {
  amountToIndianWords,
  calculateMonthlyPayroll,
  computeFixedMonthlyGross,
  maskAadhaarNumber,
  maskBankAccount,
  roundINR,
} from "../../lib/services/payroll/calculator";
import {
  getCurrentISTMonthYear,
  getMonthBoundsIST,
  getWeekdayIST,
} from "../../lib/services/payroll/attendance-integration";
import { generatePayslipPdfBuffer } from "../../lib/services/payroll/payslip-pdf";
import {
  formatPayslipReferenceNumber,
  PayrollService,
  setPayrollDb,
  setPayrollEmailService,
} from "../../lib/services/payroll/payroll-service";
import {
  DesignationSalaryService,
  setDesignationSalaryDb,
} from "../../lib/services/payroll/designation-service";
import { buildPayslipSnapshot } from "../../lib/services/payroll/snapshot";
import { PERMISSIONS } from "../../lib/auth/permissions";

function createInMemoryPayrollMockDb() {
  const store = {
    payrollPolicy: [
      {
        id: "pol_1",
        policyKey: "DEFAULT",
        companyName: "SUNSHINE ELDERCARE",
        companyLegalName: "Sunshine Eldercare Private Limited",
        companyAddress: "1/67 Naktala, N.S.C Bose Road, Kolkata - 700047, West Bengal, India",
        contactEmail: "info.sunshineeldercare@gmail.com",
        senderEmail: "care@sunshineeldercare.in",
        weeklyOffDays: [0],
        lwpDeductionBasis: "CALENDAR_DAYS",
        attendanceTrackingEnabled: false,
        attendanceTrackingStartDateKey: "2026-11-23",
        leaveTrackingEnabled: false,
        defaultClPerYear: 0,
        defaultSlPerYear: 0,
        defaultElPerYear: 0,
        unapprovedAbsenceRule: "REQUIRE_REVIEW",
        defaultPayslipNote: null,
        updatedById: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ] as any[],
    payrollHoliday: [] as any[],
    designationSalary: [] as any[],
    employee: [
      {
        id: "emp_1",
        employeeId: "SE098TANA13",
        firstName: "Tanish",
        lastName: "Alam",
        designation: "ZC",
        joiningDate: new Date("2026-04-01T00:00:00+05:30"),
        email: "tanish@sunshine.test",
        contactNumber: "9876543210",
        status: "ACTIVE",
        salaryStructure: null as any,
      },
      {
        id: "emp_2",
        employeeId: "SE099SAGK20",
        firstName: "Sagnik",
        lastName: "Kar",
        designation: "ZC",
        joiningDate: null, // Intentionally missing joining date to verify no fallback to today
        email: "sagnik@sunshine.test",
        contactNumber: "9876543211",
        status: "ACTIVE",
        salaryStructure: null as any,
      },
      {
        id: "emp_3",
        employeeId: "SE101RAJK01",
        firstName: "RAJA",
        lastName: "KAR",
        designation: "Manager",
        joiningDate: new Date("2026-11-15T00:00:00+05:30"),
        email: null, // Intentionally missing email to test NO_EMAIL safety
        contactNumber: "9876543212",
        status: "ACTIVE",
        salaryStructure: null as any,
      },
    ] as any[],
    employeeSalaryStructure: [] as any[],
    salaryRevision: [] as any[],
    dutySession: [] as any[],
    employeeLeaveRequest: [] as any[],
    employeeAttendanceOverride: [] as any[],
    attendanceCorrectionLog: [] as any[],
    payrollPeriod: [] as any[],
    payrollEntry: [] as any[],
    payrollAdjustment: [] as any[],
    payslip: [] as any[],
    payslipEmailLog: [] as any[],
    salaryPayment: [] as any[],
    payrollAuditLog: [] as any[],
  };

  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  const hydrateEntry = (e: any) => ({
    ...e,
    employee: {
      ...store.employee.find((emp) => emp.id === e.employeeId),
      salaryStructure:
        store.employeeSalaryStructure.find((s) => s.employeeId === e.employeeId) || null,
    },
    payrollPeriod: store.payrollPeriod.find((p) => p.id === e.payrollPeriodId),
    adjustments: store.payrollAdjustment.filter((a) => a.payrollEntryId === e.id),
    payslip: store.payslip.find((ps) => ps.payrollEntryId === e.id) || null,
    payments: store.salaryPayment.filter((pay) => pay.payrollEntryId === e.id),
  });

  const dbMock: any = {
    $transaction: async (fn: any) => fn(dbMock),
    payrollPolicy: {
      findUnique: async ({ where }: any) =>
        store.payrollPolicy.find((p) => p.policyKey === where.policyKey || p.id === where.id) || null,
      create: async ({ data }: any) => {
        const created = { id: nextId("pol"), createdAt: new Date(), updatedAt: new Date(), ...data };
        store.payrollPolicy.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const idx = store.payrollPolicy.findIndex((p) => p.id === where.id);
        store.payrollPolicy[idx] = { ...store.payrollPolicy[idx], ...data, updatedAt: new Date() };
        return store.payrollPolicy[idx];
      },
    },
    payrollHoliday: {
      findMany: async ({ where }: any = {}) =>
        store.payrollHoliday.filter(
          (h) =>
            (!where?.year || h.year === where.year) &&
            (!where?.month || h.month === where.month) &&
            (where?.isPaid === undefined || h.isPaid === where.isPaid)
        ),
      upsert: async ({ where, update, create }: any) => {
        const existing = store.payrollHoliday.find((h) => h.dateKey === where.dateKey);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const created = { id: nextId("hol"), createdAt: new Date(), updatedAt: new Date(), ...create };
        store.payrollHoliday.push(created);
        return created;
      },
      delete: async ({ where }: any) => {
        const idx = store.payrollHoliday.findIndex((h) => h.id === where.id);
        const [removed] = store.payrollHoliday.splice(idx, 1);
        return removed;
      },
    },
    designationSalary: {
      findMany: async () => store.designationSalary,
      upsert: async ({ where, update, create }: any) => {
        const existing = store.designationSalary.find((d) => d.designation === where.designation);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const created = { id: nextId("dsg"), createdAt: new Date(), updatedAt: new Date(), ...create };
        store.designationSalary.push(created);
        return created;
      },
    },
    employee: {
      findUnique: async ({ where }: any) => {
        const emp = store.employee.find((e) => e.id === where.id || e.employeeId === where.employeeId);
        if (!emp) return null;
        return {
          ...emp,
          salaryStructure: store.employeeSalaryStructure.find((s) => s.employeeId === emp.id) || null,
        };
      },
      findMany: async ({ where }: any = {}) =>
        store.employee
          .filter((e) => {
            if (where?.status && e.status !== where.status) return false;
            if (where?.salaryStructure?.is?.isActive !== undefined) {
              const s = store.employeeSalaryStructure.find((x) => x.employeeId === e.id);
              if (!s || s.isActive !== where.salaryStructure.is.isActive) return false;
            }
            return true;
          })
          .map((e) => {
            const s = store.employeeSalaryStructure.find((x) => x.employeeId === e.id) || null;
            return {
              ...e,
              salaryStructure: s
                ? {
                    ...s,
                    revisions: store.salaryRevision.filter((r) => r.employeeId === e.id),
                  }
                : null,
            };
          }),
    },
    employeeSalaryStructure: {
      update: async ({ where, data }: any) => {
        const idx = store.employeeSalaryStructure.findIndex((s) => s.id === where.id);
        store.employeeSalaryStructure[idx] = { ...store.employeeSalaryStructure[idx], ...data, updatedAt: new Date() };
        const emp = store.employee.find((e) => e.id === store.employeeSalaryStructure[idx].employeeId);
        if (emp) emp.salaryStructure = store.employeeSalaryStructure[idx];
        return store.employeeSalaryStructure[idx];
      },
      create: async ({ data }: any) => {
        const created = { id: nextId("sal"), createdAt: new Date(), updatedAt: new Date(), ...data };
        store.employeeSalaryStructure.push(created);
        const emp = store.employee.find((e) => e.id === created.employeeId);
        if (emp) emp.salaryStructure = created;
        return created;
      },
    },
    salaryRevision: {
      create: async ({ data }: any) => {
        const created = { id: nextId("rev"), createdAt: new Date(), ...data };
        store.salaryRevision.push(created);
        return created;
      },
    },
    dutySession: {
      findMany: async ({ where }: any) =>
        store.dutySession.filter((d) => {
          if (where?.employeeId && typeof where.employeeId === "string" && d.employeeId !== where.employeeId) return false;
          if (where?.employeeId?.in && !where.employeeId.in.includes(d.employeeId)) return false;
          return true;
        }),
      create: async ({ data }: any) => {
        const created = { id: nextId("ds"), createdAt: new Date(), updatedAt: new Date(), ...data };
        store.dutySession.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const idx = store.dutySession.findIndex((d) => d.id === where.id);
        store.dutySession[idx] = { ...store.dutySession[idx], ...data, updatedAt: new Date() };
        return store.dutySession[idx];
      },
    },
    employeeLeaveRequest: {
      findUnique: async ({ where }: any) =>
        store.employeeLeaveRequest.find((l) => l.id === where.id) || null,
      findFirst: async ({ where }: any) =>
        store.employeeLeaveRequest.find(
          (l) =>
            (!where?.id?.not || l.id !== where.id.not) &&
            (!where?.employeeId || l.employeeId === where.employeeId) &&
            (!where?.status?.in || where.status.in.includes(l.status)) &&
            (!where?.startDate?.lte || new Date(l.startDate) <= new Date(where.startDate.lte)) &&
            (!where?.endDate?.gte || new Date(l.endDate) >= new Date(where.endDate.gte))
        ) || null,
      findMany: async ({ where }: any) =>
        store.employeeLeaveRequest.filter((l) => {
          if (where?.employeeId && typeof where.employeeId === "string" && l.employeeId !== where.employeeId) return false;
          if (where?.employeeId?.in && !where.employeeId.in.includes(l.employeeId)) return false;
          if (where?.status?.in && !where.status.in.includes(l.status)) return false;
          if (where?.startDate?.lte && new Date(l.startDate) > new Date(where.startDate.lte)) return false;
          if (where?.endDate?.gte && new Date(l.endDate) < new Date(where.endDate.gte)) return false;
          return true;
        }),
      create: async ({ data }: any) => {
        const created = { id: nextId("lv"), createdAt: new Date(), updatedAt: new Date(), ...data };
        store.employeeLeaveRequest.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const idx = store.employeeLeaveRequest.findIndex((l) => l.id === where.id);
        store.employeeLeaveRequest[idx] = { ...store.employeeLeaveRequest[idx], ...data, updatedAt: new Date() };
        return store.employeeLeaveRequest[idx];
      },
    },
    employeeAttendanceOverride: {
      findUnique: async ({ where }: any) => {
        const key = where?.employeeId_dateKey;
        return (
          store.employeeAttendanceOverride.find(
            (o) => o.employeeId === key?.employeeId && o.dateKey === key?.dateKey
          ) || null
        );
      },
      findMany: async ({ where }: any) =>
        store.employeeAttendanceOverride.filter(
          (o) =>
            (!where?.employeeId?.in || where.employeeId.in.includes(o.employeeId)) &&
            (!where?.dateKey?.in || where.dateKey.in.includes(o.dateKey))
        ),
      upsert: async ({ where, update, create }: any) => {
        const key = where?.employeeId_dateKey;
        const idx = store.employeeAttendanceOverride.findIndex(
          (o) => o.employeeId === key?.employeeId && o.dateKey === key?.dateKey
        );
        if (idx >= 0) {
          store.employeeAttendanceOverride[idx] = {
            ...store.employeeAttendanceOverride[idx],
            ...update,
            updatedAt: new Date(),
          };
          return store.employeeAttendanceOverride[idx];
        }
        const created = { id: nextId("ov"), createdAt: new Date(), updatedAt: new Date(), ...create };
        store.employeeAttendanceOverride.push(created);
        return created;
      },
      deleteMany: async ({ where }: any) => {
        store.employeeAttendanceOverride = store.employeeAttendanceOverride.filter(
          (o) =>
            !(
              (!where?.employeeId || o.employeeId === where.employeeId) &&
              (!where?.dateKey?.in || where.dateKey.in.includes(o.dateKey)) &&
              (!where?.status?.in || where.status.in.includes(o.status))
            )
        );
        return { count: 1 };
      },
    },
    attendanceCorrectionLog: {
      findMany: async ({ where }: any) =>
        store.attendanceCorrectionLog
          .filter((c) => !where?.employeeId || c.employeeId === where.employeeId)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      create: async ({ data }: any) => {
        const created = { id: nextId("aclog"), createdAt: new Date(), ...data };
        store.attendanceCorrectionLog.push(created);
        return created;
      },
    },
    payrollPeriod: {
      findUnique: async ({ where, include }: any) => {
        const p = store.payrollPeriod.find(
          (x) => (where.id && x.id === where.id) || (where.monthKey && x.monthKey === where.monthKey)
        );
        if (!p) return null;
        const entryWhere = include?.entries?.where || {};
        return {
          ...p,
          entries: store.payrollEntry
            .filter(
              (e) =>
                e.payrollPeriodId === p.id &&
                (entryWhere.isVoided === undefined || Boolean(e.isVoided) === entryWhere.isVoided) &&
                (!entryWhere.employeeId || e.employeeId === entryWhere.employeeId)
            )
            .map(hydrateEntry),
          auditLogs: store.payrollAuditLog.filter((a) => a.payrollPeriodId === p.id),
        };
      },
      findMany: async () =>
        store.payrollPeriod.map((p) => ({
          ...p,
          entries: store.payrollEntry
            .filter((e) => e.payrollPeriodId === p.id && !e.isVoided)
            .map(hydrateEntry),
          _count: {
            entries: store.payrollEntry.filter((e) => e.payrollPeriodId === p.id && !e.isVoided).length,
            payslips: store.payslip.filter((ps) => ps.payrollPeriodId === p.id && !ps.isVoided).length,
          },
        })),
      create: async ({ data }: any) => {
        const created = {
          id: nextId("per"),
          totalEmployees: 0,
          totalGrossPay: 0,
          totalDeductions: 0,
          totalNetPay: 0,
          totalPaidAmount: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        store.payrollPeriod.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const idx = store.payrollPeriod.findIndex((p) => p.id === where.id);
        store.payrollPeriod[idx] = { ...store.payrollPeriod[idx], ...data, updatedAt: new Date() };
        return store.payrollPeriod[idx];
      },
    },
    payrollEntry: {
      findUnique: async ({ where }: any) => {
        const e = store.payrollEntry.find((x) => x.id === where.id);
        return e ? hydrateEntry(e) : null;
      },
      findMany: async ({ where }: any) =>
        store.payrollEntry.filter(
          (e) =>
            (!where?.payrollPeriodId || e.payrollPeriodId === where.payrollPeriodId) &&
            (where?.isVoided === undefined || Boolean(e.isVoided) === where.isVoided)
        ),
      count: async ({ where }: any) =>
        store.payrollEntry.filter(
          (e) =>
            (!where?.payrollPeriodId || e.payrollPeriodId === where.payrollPeriodId) &&
            (where?.isVoided === undefined || Boolean(e.isVoided) === where.isVoided) &&
            (where?.isLocked === undefined || Boolean(e.isLocked) === where.isLocked)
        ).length,
      create: async ({ data }: any) => {
        const created = {
          id: nextId("ent"),
          revision: 1,
          entryStatus: "ACTIVE",
          isVoided: false,
          preTrackingDays: 0,
          isLocked: false,
          approvedSnapshot: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        store.payrollEntry.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const idx = store.payrollEntry.findIndex((e) => e.id === where.id);
        store.payrollEntry[idx] = { ...store.payrollEntry[idx], ...data, updatedAt: new Date() };
        return store.payrollEntry[idx];
      },
      delete: async ({ where }: any) => {
        const idx = store.payrollEntry.findIndex((e) => e.id === where.id);
        const [removed] = store.payrollEntry.splice(idx, 1);
        store.payrollAdjustment = store.payrollAdjustment.filter((a) => a.payrollEntryId !== where.id);
        return removed;
      },
    },
    payrollAdjustment: {
      findUnique: async ({ where }: any) => {
        const adj = store.payrollAdjustment.find((a) => a.id === where.id);
        if (!adj) return null;
        return { ...adj, payrollEntry: hydrateEntry(store.payrollEntry.find((e) => e.id === adj.payrollEntryId)) };
      },
      findFirst: async ({ where }: any) =>
        store.payrollAdjustment.find(
          (a) =>
            (!where?.payrollEntryId || a.payrollEntryId === where.payrollEntryId) &&
            (!where?.idempotencyKey || a.idempotencyKey === where.idempotencyKey)
        ) || null,
      findMany: async ({ where }: any) =>
        store.payrollAdjustment.filter((a) => a.payrollEntryId === where.payrollEntryId),
      create: async ({ data }: any) => {
        if (
          data.idempotencyKey &&
          store.payrollAdjustment.some(
            (a) => a.payrollEntryId === data.payrollEntryId && a.idempotencyKey === data.idempotencyKey
          )
        ) {
          throw new Error("Unique constraint failed on payrollEntryId_idempotencyKey");
        }
        const created = { id: nextId("adj"), createdAt: new Date(), ...data };
        store.payrollAdjustment.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const idx = store.payrollAdjustment.findIndex((a) => a.id === where.id);
        store.payrollAdjustment[idx] = { ...store.payrollAdjustment[idx], ...data };
        return store.payrollAdjustment[idx];
      },
      delete: async ({ where }: any) => {
        const idx = store.payrollAdjustment.findIndex((a) => a.id === where.id);
        const [removed] = store.payrollAdjustment.splice(idx, 1);
        return removed;
      },
    },
    payslip: {
      findUnique: async ({ where }: any) => {
        const ps = store.payslip.find((x) => x.id === where.id);
        if (!ps) return null;
        return {
          ...ps,
          employee: store.employee.find((e) => e.id === ps.employeeId),
          payrollPeriod: store.payrollPeriod.find((p) => p.id === ps.payrollPeriodId),
        };
      },
      create: async ({ data }: any) => {
        const dup = store.payslip.find(
          (ps) =>
            !ps.isVoided &&
            ps.payrollPeriodId === data.payrollPeriodId &&
            ps.employeeId === data.employeeId
        );
        if (dup) throw new Error("Duplicate active payslip for same period & employee");
        const created = {
          id: nextId("ps"),
          emailSentCount: 0,
          isVoided: false,
          lastEmailSentAt: null,
          lastEmailError: null,
          generatedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        store.payslip.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const idx = store.payslip.findIndex((ps) => ps.id === where.id);
        store.payslip[idx] = { ...store.payslip[idx], ...data, updatedAt: new Date() };
        return store.payslip[idx];
      },
    },
    payslipEmailLog: {
      create: async ({ data }: any) => {
        const created = { id: nextId("eml"), createdAt: new Date(), ...data };
        store.payslipEmailLog.push(created);
        return created;
      },
      findMany: async () => store.payslipEmailLog,
    },
    salaryPayment: {
      create: async ({ data }: any) => {
        const created = { id: nextId("pay"), createdAt: new Date(), ...data };
        store.salaryPayment.push(created);
        return created;
      },
    },
    payrollAuditLog: {
      create: async ({ data }: any) => {
        const created = { id: nextId("aud"), createdAt: new Date(), ...data };
        store.payrollAuditLog.push(created);
        return created;
      },
    },
  };

  return { store, dbMock };
}

async function runPayrollTests() {
  console.log("================================================================");
  console.log("Sunshine Eldercare — Redesigned Payroll & Payslip Test Suite");
  console.log("================================================================\n");

  // 1. Calendar Bounds & Monthly Fixed Salary Parity (28/29/30/31 days)
  const feb26 = getMonthBoundsIST(2026, 2);
  const feb28 = getMonthBoundsIST(2028, 2);
  const nov26 = getMonthBoundsIST(2026, 11);
  const dec26 = getMonthBoundsIST(2026, 12);
  assert.strictEqual(feb26.totalCalendarDays, 28);
  assert.strictEqual(feb28.totalCalendarDays, 29);
  assert.strictEqual(nov26.totalCalendarDays, 30);
  assert.strictEqual(dec26.totalCalendarDays, 31);
  assert.strictEqual(getWeekdayIST("2026-12-06"), 0);

  const comps = {
    basicSalary: 15000,
    hra: 6000,
    conveyanceAllowance: 1600,
    medicalAllowance: 1250,
    specialAllowance: 1150,
    otherAllowance: 0,
  };
  assert.strictEqual(computeFixedMonthlyGross(comps), 25000);
  for (const calDays of [28, 29, 30, 31]) {
    const res = calculateMonthlyPayroll({
      components: comps,
      statutory: {
        pfApplicable: false, pfEmployeeAmount: 1800, pfEmployerAmount: 1800,
        esiApplicable: false, esiEmployeeAmount: 200, esiEmployerAmount: 500,
        ptApplicable: false, ptAmount: 200, tdsApplicable: false, tdsAmount: 500,
      },
      attendance: {
        calendarDays: calDays,
        presentDays: calDays - 6,
        preTrackingDays: 0,
        weeklyOffDays: 4,
        holidayDays: 1,
        paidLeaveDays: 1,
        unpaidLeaveDays: 0,
        pendingLeaveDays: 0,
        unapprovedAbsenceDays: 0,
        reviewedUnapprovedDeductDays: 0,
        totalDutyMinutes: 9600,
      },
      adjustments: [],
      lwpDeductionBasis: "CALENDAR_DAYS",
    });
    assert.strictEqual(res.netPay, 25000);
    assert.strictEqual(res.deductions.lwpDeduction, 0);
  }
  console.log("PASS: 1. 28/29/30/31-day monthly fixed salary parity & statutory toggles");

  // Setup In-Memory DB & Mock Email
  const { store, dbMock } = createInMemoryPayrollMockDb();
  const sentEmails: any[] = [];
  setPayrollDb(dbMock);
  setDesignationSalaryDb(dbMock);
  setPayrollEmailService({
    send: async (req: any) => {
      sentEmails.push(req);
      return { success: true, messageId: `<msg-${sentEmails.length}@sunshine.test>`, providerConfigured: true };
    },
  });
  const actor = { userId: "admin_1", email: "info.sunshineeldercare@gmail.com" };

  // 2. Designation Salary Reference & Preservation of Individual Salaries
  await DesignationSalaryService.saveDesignationSalary(
    {
      designation: "ZC",
      basicSalary: 20000,
      hra: 2000,
      conveyanceAllowance: 1000,
      medicalAllowance: 500,
      mobileAllowance: 400,
      raincoatAllowance: 200,
      specialAllowance: 300,
      otherAllowance: 100,
      pfApplicable: true,
      pfEmployeeAmount: 1800,
      esiApplicable: true,
      esiEmployeeAmount: 150,
      ptApplicable: true,
      ptAmount: 200,
      tdsApplicable: true,
      tdsAmount: 500,
    },
    actor
  );
  const dsgList = await DesignationSalaryService.listDesignationSalaries();
  const zcDsg = dsgList.find((d: any) => d.designation === "ZC")?.config;
  assert.ok(zcDsg, "ZC designation config must exist");
  assert.strictEqual(zcDsg.grossMonthlySalary, 24500);
  assert.strictEqual(zcDsg.mobileAllowance, 400);
  assert.strictEqual(zcDsg.raincoatAllowance, 200);
  assert.strictEqual(zcDsg.tdsApplicable, true);
  assert.strictEqual(zcDsg.tdsAmount, 500);

  await DesignationSalaryService.saveDesignationSalary(
    { designation: "Manager", basicSalary: 32000, hra: 8000 },
    actor
  );

  // Configure individual employees (distinct salaries within same designation ZC!)
  await PayrollService.saveEmployeeSalaryStructure(
    {
      employeeId: "emp_1",
      department: "Operations",
      bankName: "HDFC Bank",
      accountNumber: "50100123456789",
      ifscCode: "HDFC0001234",
      basicSalary: 20000,
      hra: 5000, // 25000 individual salary
      revisionReason: "Initial approved salary",
    },
    actor
  );
  await PayrollService.saveEmployeeSalaryStructure(
    {
      employeeId: "emp_2",
      department: "Operations",
      basicSalary: 23000, // Different individual salary within ZC!
      revisionReason: "Initial approved salary",
    },
    actor
  );

  // Changing Designation "ZC" standard salary MUST NEVER overwrite existing individual employee salaries!
  await DesignationSalaryService.saveDesignationSalary(
    { designation: "ZC", basicSalary: 18000, hra: 2000 }, // now 20000 reference
    actor
  );
  const empsAfterDsgEdit = await PayrollService.listEmployeesWithSalaryStructures();
  const emp1Sal = empsAfterDsgEdit.find((e: any) => e.id === "emp_1").salaryStructure;
  const emp2Sal = empsAfterDsgEdit.find((e: any) => e.id === "emp_2").salaryStructure;
  assert.strictEqual(emp1Sal.grossMonthlySalary, 25000, "Changing designation salary must not overwrite emp_1");
  assert.strictEqual(emp2Sal.grossMonthlySalary, 23000, "Changing designation salary must not overwrite emp_2");
  console.log("PASS: 2. Designation salary benchmark does not overwrite individual employee salaries");

  // 3. Joining Date Single Source of Truth (no default to today!)
  const snapEmp1 = buildPayslipSnapshot({
    referenceNumber: "SE-PAY-202611-SE098TANA13",
    generatedAtISO: new Date().toISOString(),
    period: { monthKey: "2026-11", periodLabel: "November 2026", periodStart: nov26.periodStart, periodEnd: nov26.periodEnd },
    policy: store.payrollPolicy[0],
    employee: store.employee[0],
    salaryStructure: emp1Sal,
    entry: { calendarDays: 30, presentDays: 25, preTrackingDays: 18, weeklyOffDays: 5, holidayDays: 0, paidLeaveDays: 0, unpaidLeaveDays: 0, reviewedUnapprovedDeductDays: 0, totalPayableDays: 30, totalDutyMinutes: 0, basicSalary: 25000, grossSalary: 25000, totalDeductions: 0, netPay: 25000 },
  });
  const snapEmp2 = buildPayslipSnapshot({
    referenceNumber: "SE-PAY-202611-SE099SAGK20",
    generatedAtISO: new Date().toISOString(),
    period: { monthKey: "2026-11", periodLabel: "November 2026", periodStart: nov26.periodStart, periodEnd: nov26.periodEnd },
    policy: store.payrollPolicy[0],
    employee: store.employee[1], // joiningDate === null
    salaryStructure: emp2Sal,
    entry: { calendarDays: 30, presentDays: 25, preTrackingDays: 18, weeklyOffDays: 5, holidayDays: 0, paidLeaveDays: 0, unpaidLeaveDays: 0, reviewedUnapprovedDeductDays: 0, totalPayableDays: 30, totalDutyMinutes: 0, basicSalary: 23000, grossSalary: 23000, totalDeductions: 0, netPay: 23000 },
  });
  assert.strictEqual(snapEmp1.employee.dateOfJoiningISO, "2026-04-01T00:00:00.000Z");
  assert.strictEqual(snapEmp2.employee.dateOfJoiningISO, null, "Missing Employee.joiningDate must stay null, never default to today");
  console.log("PASS: 3. Single source of truth Date of Joining & null preservation");

  // 4. Historical Attendance Policy (tracking started 2026-11-23)
  // Activate tracking & test quotas explicitly for Tests 4..15 (default policy starts at false / 0)
  await PayrollService.updatePolicy(
    {
      attendanceTrackingEnabled: true,
      leaveTrackingEnabled: true,
      defaultClPerYear: 6,
      defaultSlPerYear: 6,
      defaultElPerYear: 12,
    },
    actor
  );

  // Populate DutySession for Nov 23..Nov 30 for emp_1 & emp_2 (excluding Sunday Nov 29).
  // Nov 1..Nov 22 has ZERO DutySessions -> MUST NOT trigger any absence flags or LWP deductions!
  for (let d = 23; d <= 30; d++) {
    const dk = `2026-11-${d}`;
    if (getWeekdayIST(dk) === 0) continue;
    for (const eid of ["emp_1", "emp_2"]) {
      store.dutySession.push({
        id: nextDutyId(),
        employeeId: eid,
        startTime: new Date(`${dk}T09:00:00+05:30`),
        endTime: new Date(`${dk}T18:00:00+05:30`),
        durationMinutes: 540,
        status: "COMPLETED",
      });
    }
  }
  function nextDutyId() {
    return `ds_${Math.random().toString(36).slice(2, 8)}`;
  }

  const novPrepared = await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2026, month: 11, todayISTOverride: "2026-11-30" },
    actor
  );
  assert.strictEqual(novPrepared.entries.length, 2);
  for (const e of novPrepared.entries) {
    assert.strictEqual(e.unapprovedAbsenceDays, 0, "Pre-tracking Nov 1-22 must NOT be flagged absent");
    assert.strictEqual(e.lwpDeduction, 0, "Pre-tracking Nov 1-22 must NOT trigger LWP deduction");
    assert.ok(e.preTrackingDays >= 18, "Pre-tracking covered days must be tracked cleanly");
  }
  console.log("PASS: 4. Historical attendance before 2026-11-23 never flags absence or deducts salary");

  // 5. Individual Draft Deletion & Individual Regeneration
  const emp2Draft = novPrepared.entries.find((e: any) => e.employeeCode === "SE099SAGK20");
  const delRes = await PayrollService.deleteOrVoidPayrollEntry(
    { payrollEntryId: emp2Draft.id, reason: "Wrong draft parameters", canApprove: true },
    actor
  );
  assert.strictEqual(delRes.mode, "DELETED");

  let afterDelPeriod = await PayrollService.getPayrollPeriodDetails(novPrepared.id);
  assert.strictEqual(afterDelPeriod.entries.length, 1, "Only emp_2 deleted; emp_1 must remain");
  assert.strictEqual(afterDelPeriod.missingEmployees.length, 1);
  assert.strictEqual(afterDelPeriod.missingEmployees[0].employeeId, "SE099SAGK20");

  // Regenerate ONLY emp_2 cleanly
  await PayrollService.regenerateSingleEmployeeEntry(
    { periodId: novPrepared.id, employeeId: "emp_2", todayISTOverride: "2026-11-30" },
    actor
  );
  afterDelPeriod = await PayrollService.getPayrollPeriodDetails(novPrepared.id);
  assert.strictEqual(afterDelPeriod.entries.length, 2);
  console.log("PASS: 5. Individual payroll entry deletion & single-employee regeneration");

  // 6. Approve Period + Individual Mid-Month Joiner Flow (Generate & Email 1 employee without affecting others)
  await PayrollService.approvePayrollPeriod(novPrepared.id, "Approved November payroll", actor);

  // Generate Payslip ONLY for emp_1 & verify emp_2 untouched
  const genOne = await PayrollService.generatePayslipsForPeriod(
    { periodId: novPrepared.id, employeeIds: ["emp_1"] },
    actor
  );
  assert.strictEqual(genOne.createdCount, 1);
  assert.strictEqual(store.payslip.filter((p) => !p.isVoided).length, 1);

  // Now bulk Generate Missing Payslips -> generates ONLY emp_2 & skips existing emp_1!
  const genBulk = await PayrollService.generatePayslipsForPeriod({ periodId: novPrepared.id }, actor);
  assert.strictEqual(genBulk.createdCount, 1);
  assert.strictEqual(genBulk.skippedExistingCount, 1);

  // Configure emp_3 (Manager) mid-month AFTER period approved -> generate single entry, approve single entry, generate & email single payslip!
  await PayrollService.saveEmployeeSalaryStructure(
    { employeeId: "emp_3", department: "Management", basicSalary: 40000, revisionReason: "Mid-month joiner" },
    actor
  );
  const regenEmp3 = await PayrollService.regenerateSingleEmployeeEntry(
    { periodId: novPrepared.id, employeeId: "emp_3", todayISTOverride: "2026-11-30" },
    actor
  );
  // Before approving emp_3 entry, generating emp_3 payslip fails cleanly while bulk skips already-generated emp_1/emp_2
  await assert.rejects(
    () => PayrollService.generatePayslipsForPeriod({ periodId: novPrepared.id, employeeIds: ["emp_3"] }, actor),
    /must be approved/
  );
  // Post-tracking absences on emp_3 require review first
  await assert.rejects(
    () => PayrollService.approveSinglePayrollEntry(regenEmp3.entryId, "Premature approve", actor),
    /Attendance\/Leave resolution required/
  );
  await PayrollService.reviewEntryAttendance(
    { payrollEntryId: regenEmp3.entryId, reviewedUnapprovedDeductDays: 0, attendanceReviewNotes: "Joined onboarding offline" },
    actor
  );
  await PayrollService.approveSinglePayrollEntry(regenEmp3.entryId, "Approved Manager", actor);
  const genEmp3 = await PayrollService.generatePayslipsForPeriod(
    { periodId: novPrepared.id, employeeIds: ["emp_3"] },
    actor
  );
  assert.strictEqual(genEmp3.createdCount, 1);
  console.log("PASS: 6. Bulk Generate Missing & independent mid-month employee entry approval/payslip");

  // 7. Bulk Email Missing Payslips + Authorised Void/Reversal + UTR & Cheque Payments
  const emailMissingRes = await PayrollService.sendMissingPayslipsForPeriod(novPrepared.id, actor);
  // emp_1 (sent), emp_2 (sent), emp_3 (null email -> failed NO_EMAIL)
  assert.strictEqual(emailMissingRes.sent, 2);
  assert.strictEqual(emailMissingRes.failed, 1);
  // Every email attached strictly that employee's own payslip PDF
  assert.ok(sentEmails[0].attachments[0].filename.includes("SE098TANA13"));
  assert.ok(sentEmails[1].attachments[0].filename.includes("SE099SAGK20"));

  // Payment with UTR & Cheque Number separately
  const novDetails = await PayrollService.getPayrollPeriodDetails(novPrepared.id);
  const novEmp1 = novDetails.entries.find((e: any) => e.employeeCode === "SE098TANA13");
  await PayrollService.recordSalaryPayment(
    {
      payrollEntryId: novEmp1.id,
      amount: 10000,
      paymentDate: "2026-12-02",
      paymentMode: "NEFT",
      referenceNumber: "UTR99887766",
      remarks: "Advance tranche",
    },
    actor
  );
  await PayrollService.recordSalaryPayment(
    {
      payrollEntryId: novEmp1.id,
      amount: 15000,
      paymentDate: "2026-12-03",
      paymentMode: "CHEQUE",
      chequeNumber: "CHQ-445566",
      remarks: "Final cheque settlement",
    },
    actor
  );
  const novAfterPay = await PayrollService.getPayrollPeriodDetails(novPrepared.id);
  const paidEmp1 = novAfterPay.entries.find((e: any) => e.employeeCode === "SE098TANA13");
  assert.strictEqual(paidEmp1.paymentStatus, "PAID");
  assert.strictEqual(paidEmp1.payments.length, 2);
  assert.strictEqual(paidEmp1.payments[0].referenceNumber, "UTR99887766");
  assert.strictEqual(paidEmp1.payments[1].chequeNumber, "CHQ-445566");

  // Void an approved entry preserves financial history & excludes from active totals
  const novEmp2 = novAfterPay.entries.find((e: any) => e.employeeCode === "SE099SAGK20");
  const voidRes = await PayrollService.deleteOrVoidPayrollEntry(
    { payrollEntryId: novEmp2.id, reason: "Recalculating after adjustment", canApprove: true },
    actor
  );
  assert.strictEqual(voidRes.mode, "VOIDED");
  const afterVoid = await PayrollService.getPayrollPeriodDetails(novPrepared.id);
  assert.strictEqual(afterVoid.entries.length, 2); // emp_1 & emp_3 remain active!
  assert.strictEqual(afterVoid.voidedEntries.length, 1);

  // Can regenerate emp_2 clean revision after authorised void!
  await PayrollService.regenerateSingleEmployeeEntry(
    { periodId: novPrepared.id, employeeId: "emp_2", todayISTOverride: "2026-11-30" },
    actor
  );
  const afterVoidRegen = await PayrollService.getPayrollPeriodDetails(novPrepared.id);
  const emp2Rev2 = afterVoidRegen.entries.find((e: any) => e.employeeCode === "SE099SAGK20");
  assert.strictEqual(emp2Rev2.revision, 2); // rev 1 voided (kept), rev 2 active!
  assert.strictEqual(afterVoidRegen.voidedEntries.length, 1);
  console.log("PASS: 7. Bulk/individual email isolation, UTR+Cheque payments, & authorised void+regeneration");

  // 8. PDF Generation + Traditional Tabular Reference Layout + WinAnsi + 4-Section Navigation Verification
  const emp1Payslip = store.payslip.find((ps) => ps.employeeId === "emp_1" && !ps.isVoided);
  const { pdfBytes } = await PayrollService.generatePayslipPdfBytes(emp1Payslip.id);
  const parsedPdf = await PDFDocument.load(pdfBytes);
  assert.strictEqual(parsedPdf.getPageCount(), 1);
  const pdfSize = parsedPdf.getPage(0).getSize();
  assert.ok(Math.abs(pdfSize.width - 595.28) < 1 && Math.abs(pdfSize.height - 841.89) < 1, "Payslip must use A4 Portrait");
  assert.strictEqual(maskBankAccount("50100123456789"), "XXXXXXXXXX6789");
  assert.strictEqual(maskAadhaarNumber("7012 7685 5678"), "XXXXXXXX5678");
  assert.strictEqual(amountToIndianWords(25000), "Rupees Twenty Five Thousand Only");
  assert.strictEqual(
    store.payslip[0]?.snapshotData?.company?.address,
    "1/67 Naktala, N.S.C Bose Road, Kolkata - 700047, West Bengal, India"
  );

  const payslipPdfSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/services/payroll/payslip-pdf.ts"),
    "utf-8"
  );
  for (const requiredMarker of [
    "logo-new.png",
    "Payslip for the month of",
    "Employee Code",
    "Employee Name",
    "Department",
    "Designation",
    "Date of Joining",
    "UAN Number",
    "Bank Name",
    "Bank Account Number",
    "PAN Number",
    "Aadhaar Number",
    "EPF Number",
    "ESIC Number",
    "Month Days",
    "Paid Days",
    "Present Days",
    "Holiday",
    "Off Day",
    "LWP/Absent",
    "Sick Leave",
    "Earn Leave",
    "Casual Leave",
    "Balance SL",
    "Balance EL",
    "Balance CL",
    "Total Earnings :",
    "Total Deductions :",
    "Net Pay :",
    "Advance Bonus",
    "Advance Salary",
    "*** System generated, signature is not required ***",
    "N.B.: The above leave balance is not applicable for staff under probationary period.",
    "You are required to report discrepancies or errors within 7 days, failing which the contents of this mail are deemed correct.",
    "In case of clarifications, please contact Sunshine Eldercare office.",
  ]) {
    assert.ok(payslipPdfSrc.includes(requiredMarker), `Missing payslip reference section/marker: ${requiredMarker}`);
  }
  assert.ok(!payslipPdfSrc.includes("SALARY SLIP"), "Old colourful SALARY SLIP banner must be replaced");

  const payrollServiceSrc = fs.readFileSync(
    path.join(process.cwd(), "lib/services/payroll/payroll-service.ts"),
    "utf-8"
  );
  assert.ok(
    payrollServiceSrc.includes("await this.generatePayslipPdfBytes(payslip.id)"),
    "Email delivery must reuse the exact same generatePayslipPdfBytes template"
  );

  const payrollClientSrc = fs.readFileSync(
    path.join(process.cwd(), "components/admin/payroll/PayrollClient.tsx"),
    "utf-8"
  );
  for (const label of [
    "Designation Salary",
    "Salary Setup",
    "Prepare & Approve",
    "Payslips, Emails & Salary Payments",
  ]) {
    assert.ok(payrollClientSrc.includes(label), `Missing 4-section nav tab: ${label}`);
  }
  assert.ok(!payrollClientSrc.includes("PayrollOverviewTab"), "Obsolete 6-tab references must be removed");
  assert.ok(PERMISSIONS.PAYROLL_VIEW && PERMISSIONS.PAYROLL_APPROVE);
  console.log("PASS: 8. Valid A4 PDF, 4-section navigation structure, & RBAC checks");

  // 9. Regression checks: Server Action timeout prevention, Joining Date safety, & UI try/catch/finally guards
  const payrollActionsSrc = fs.readFileSync(
    path.join(process.cwd(), "app/actions/payroll.ts"),
    "utf-8"
  );
  assert.ok(
    !payrollActionsSrc.includes("revalidatePath("),
    "Payroll mutations must not block Server Actions with synchronous revalidatePath re-renders"
  );
  assert.ok(
    payrollActionsSrc.includes("export async function getPayrollBootstrapAction"),
    "Single-roundtrip getPayrollBootstrapAction must be exported"
  );
  assert.ok(
    payrollActionsSrc.includes("export async function updateEmployeeJoiningDateFromPayrollAction"),
    "Joining date persistence Server Action must be exported"
  );

  for (const relPath of [
    "app/admin/payroll/page.tsx",
    "app/admin/employees/page.tsx",
  ]) {
    const pageSrc = fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");
    assert.ok(
      pageSrc.includes("export const maxDuration = 60"),
      `${relPath} must configure maxDuration = 60 for cold Supabase pooler resilience`
    );
  }

  for (const tabRel of [
    "components/admin/payroll/SalarySetupTab.tsx",
    "components/admin/payroll/DesignationSalaryTab.tsx",
    "components/admin/payroll/PayrollPrepareTab.tsx",
    "components/admin/payroll/PayslipsPaymentsTab.tsx",
  ]) {
    const tabSrc = fs.readFileSync(path.join(process.cwd(), tabRel), "utf-8");
    assert.ok(
      tabSrc.includes("try {") && tabSrc.includes("} finally {"),
      `${tabRel} must use try/finally around async handlers so buttons cannot stay stuck loading`
    );
  }

  const salarySetupSrc = fs.readFileSync(
    path.join(process.cwd(), "components/admin/payroll/SalarySetupTab.tsx"),
    "utf-8"
  );
  assert.ok(
    salarySetupSrc.includes("joiningSaving") && salarySetupSrc.includes("setSaving(false)"),
    "SalarySetupTab must isolate joiningSaving state and reset saving on modal open/finally"
  );

  // Verify cached getPayrollPeriodDetails + joiningDate preservation across salary revision updates
  const emp1Before = store.employee.find((e) => e.id === "emp_1");
  const originalEmp1Joining = emp1Before.joiningDate?.toISOString();
  await PayrollService.saveEmployeeSalaryStructure(
    {
      employeeId: "emp_1",
      basicSalary: 16000,
      hra: 0,
      conveyanceAllowance: 10000,
      medicalAllowance: 0,
      specialAllowance: 0,
      otherAllowance: 0,
      pfApplicable: false,
      pfEmployeeAmount: 0,
      esiApplicable: false,
      esiEmployeeAmount: 0,
      ptApplicable: false,
      ptAmount: 0,
      paymentPreference: "BANK_TRANSFER",
      effectiveFrom: "2026-12-01",
      revisionReason: "Regression check: salary revision preserves Employee.joiningDate",
    },
    actor
  );
  const emp1After = store.employee.find((e) => e.id === "emp_1");
  assert.strictEqual(
    emp1After.joiningDate?.toISOString(),
    originalEmp1Joining,
    "Saving employee salary structure must never alter or clear Employee.joiningDate"
  );

  const cachedNov = await PayrollService.getPayrollPeriodDetails(novPrepared.id, {
    policy: store.payrollPolicy[0],
    holidays: store.payrollHoliday,
    activeEmployees: store.employee,
  });
  assert.strictEqual(cachedNov.id, novPrepared.id);
  const recentEmailLogs = await PayrollService.getRecentEmailLogs(40);
  assert.ok(Array.isArray(recentEmailLogs));
  console.log("PASS: 9. Server Action timeout prevention, Joining Date preservation, cached details, & UI safety regressions");

  // 10. IST Period Defaults & Switching (Dec 2026, Jan 2027, Feb 2027, Nov 2026 processed in Dec 2026)
  const istDec26 = getCurrentISTMonthYear(new Date("2026-12-07T10:00:00Z"));
  assert.strictEqual(istDec26.year, 2026);
  assert.strictEqual(istDec26.month, 12);
  // 2026-12-31T19:00:00Z is 2027-01-01 00:30 IST -> must be January 2027 in Asia/Kolkata!
  const istJan27 = getCurrentISTMonthYear(new Date("2026-12-31T19:00:00Z"));
  assert.strictEqual(istJan27.year, 2027);
  assert.strictEqual(istJan27.month, 1);
  const istFeb27 = getCurrentISTMonthYear(new Date("2027-02-15T12:00:00+05:30"));
  assert.strictEqual(istFeb27.year, 2027);
  assert.strictEqual(istFeb27.month, 2);

  // Duplicate-period protection: approved Nov 2026 must reject recalculation & remain intact
  await assert.rejects(
    () => PayrollService.prepareOrRefreshPayrollPeriod({ year: 2026, month: 11, todayISTOverride: "2026-12-07" }, actor),
    /already .*locked against recalculation/
  );
  // Check Nov 2026 email subject/content & PDF filename carry November 2026 / 2026-11
  assert.ok(sentEmails[0].subject.includes("November 2026"));
  assert.ok(sentEmails[0].html.includes("November 2026"));
  assert.ok(sentEmails[0].attachments[0].filename.endsWith("-2026-11.pdf"));
  console.log("PASS: 10. Asia/Kolkata period defaults, duplicate-period lock, & period-accurate email/PDF");

  // 11. Fixed Allowances (Mobile + Raincoat combinations) & Statutory Deductions (All/None/Missing Config)
  await PayrollService.saveEmployeeSalaryStructure(
    {
      employeeId: "emp_1",
      basicSalary: 18000,
      hra: 4000,
      conveyanceAllowance: 1500,
      mobileAllowance: 500, // Mobile only
      raincoatAllowance: 0,
      medicalAllowance: 1000,
      specialAllowance: 1000,
      otherAllowance: 500,
      pfApplicable: true,
      pfEmployeeAmount: 1800,
      esiApplicable: true,
      esiEmployeeAmount: 200,
      ptApplicable: true,
      ptAmount: 200,
      tdsApplicable: true,
      tdsAmount: 500,
      revisionReason: "Test Mobile Allowance + all 4 statutory deductions",
    },
    actor
  );
  await PayrollService.saveEmployeeSalaryStructure(
    {
      employeeId: "emp_2",
      basicSalary: 16000,
      mobileAllowance: 0,
      raincoatAllowance: 300, // Raincoat only
      pfApplicable: true,
      pfEmployeeAmount: 0, // Missing statutory config! Must report safely and not invent rate
      esiApplicable: false,
      esiEmployeeAmount: 250, // Disabled -> must be 0
      ptApplicable: true,
      ptAmount: 150,
      tdsApplicable: false,
      tdsAmount: 300, // Disabled -> must be 0
      revisionReason: "Test Raincoat Allowance + partial/missing statutory config",
    },
    actor
  );
  await PayrollService.saveEmployeeSalaryStructure(
    {
      employeeId: "emp_3",
      basicSalary: 30000,
      mobileAllowance: 700, // Both Mobile & Raincoat
      raincoatAllowance: 400,
      pfApplicable: false,
      esiApplicable: false,
      ptApplicable: false,
      tdsApplicable: false,
      revisionReason: "Test both Mobile & Raincoat + all statutory disabled",
    },
    actor
  );

  // Prepare Dec 2026 and Jan 2027 without affecting Nov 2026
  for (let d = 1; d <= 7; d++) {
    const dk = `2026-12-${String(d).padStart(2, "0")}`;
    if (getWeekdayIST(dk) === 0) continue;
    for (const eid of ["emp_1", "emp_2", "emp_3"]) {
      store.dutySession.push({
        id: nextDutyId(),
        employeeId: eid,
        startTime: new Date(`${dk}T09:00:00+05:30`),
        endTime: new Date(`${dk}T18:00:00+05:30`),
        durationMinutes: 540,
        status: "COMPLETED",
      });
    }
  }
  const decPrepared = await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2026, month: 12, todayISTOverride: "2026-12-07" },
    actor
  );
  assert.strictEqual(decPrepared.entries.length, 3);
  const decEmp1 = decPrepared.entries.find((e: any) => e.employeeCode === "SE098TANA13");
  const decEmp2 = decPrepared.entries.find((e: any) => e.employeeCode === "SE099SAGK20");
  const decEmp3 = decPrepared.entries.find((e: any) => e.employeeCode === "SE101RAJK01");

  assert.strictEqual(decEmp1.mobileAllowance, 500);
  assert.strictEqual(decEmp1.raincoatAllowance, 0);
  assert.strictEqual(decEmp1.grossSalary, 26500); // 18000+4000+1500+500+0+1000+1000+500
  assert.strictEqual(decEmp1.pfDeduction, 1800);
  assert.strictEqual(decEmp1.esiDeduction, 200);
  assert.strictEqual(decEmp1.ptDeduction, 200);
  assert.strictEqual(decEmp1.tdsDeduction, 500);
  assert.strictEqual(decEmp1.totalStatutoryDeductions, 2700);
  assert.strictEqual(decEmp1.totalOtherDeductions, 0);
  assert.strictEqual(decEmp1.totalDeductions, 2700);
  assert.strictEqual(decEmp1.netPay, 23800);

  assert.strictEqual(decEmp2.mobileAllowance, 0);
  assert.strictEqual(decEmp2.raincoatAllowance, 300);
  assert.strictEqual(decEmp2.grossSalary, 16300);
  assert.strictEqual(decEmp2.pfDeduction, 0, "Missing PF amount must stay 0, never invented");
  assert.strictEqual(decEmp2.esiDeduction, 0, "Disabled ESI must never deduct");
  assert.strictEqual(decEmp2.ptDeduction, 150);
  assert.strictEqual(decEmp2.tdsDeduction, 0, "Disabled TDS must never deduct");
  assert.ok(
    decEmp2.missingStatutoryConfig.some((w: string) => w.includes("PF Applicable")),
    "Missing statutory config must be reported"
  );

  assert.strictEqual(decEmp3.mobileAllowance, 700);
  assert.strictEqual(decEmp3.raincoatAllowance, 400);
  assert.strictEqual(decEmp3.grossSalary, 31100);
  assert.strictEqual(decEmp3.totalDeductions, 0);
  console.log("PASS: 11. Mobile/Raincoat allowances & statutory deductions (all/none/combinations/missing config)");

  // 12. Variable Earnings Before Approval: All 7 categories, Multiple entries, Zero-value, Edit, Idempotency & Reimbursement
  const varEntries = [
    { category: "OVERTIME", title: "Sunday Night Shift", amount: 1200, reason: "Extra shift", idempotencyKey: "ot-1" },
    { category: "OVERTIME", title: "Holiday Overtime", amount: 800, reason: "Second OT entry", idempotencyKey: "ot-2" },
    { category: "EXTRA_DUTY", title: "ICU Coverage", amount: 1500, reason: "Extra duty", idempotencyKey: "ed-1" },
    { category: "BONUS", title: "Annual Bonus", amount: 2000, reason: "Festival", idempotencyKey: "bon-1" },
    { category: "INCENTIVE", title: "Performance Incentive", amount: 1000, reason: "KPI met", idempotencyKey: "inc-1" },
    { category: "ARREARS", title: "Oct Arrears", amount: 600, reason: "Back pay", idempotencyKey: "arr-1" },
    { category: "REIMBURSEMENT", title: "Travel Fuel", amount: 900, reason: "Field visit bills", idempotencyKey: "reimb-1" },
    { category: "OTHER_EARNING", title: "Uniform Allowance", amount: 400, reason: "Misc", idempotencyKey: "oth-1" },
    { category: "OTHER_EARNING", title: "Zero Placeholder", amount: 0, reason: "Should be omitted from PDF", idempotencyKey: "zero-1" },
  ];

  let firstAdjId = "";
  for (const ve of varEntries) {
    const res = await PayrollService.addAdjustment(
      { payrollEntryId: decEmp1.id, type: "EARNING", ...ve },
      actor
    );
    if (ve.idempotencyKey === "ot-1") firstAdjId = res.adjustmentId!;
  }
  // Repeat submission with same idempotencyKey must NOT create a duplicate!
  const dupRes = await PayrollService.addAdjustment(
    { payrollEntryId: decEmp1.id, type: "EARNING", ...varEntries[0] },
    actor
  );
  assert.strictEqual(dupRes.deduplicated, true);

  // Edit first overtime entry before approval (1200 -> 1400)
  await PayrollService.updateAdjustment(
    { adjustmentId: firstAdjId, category: "OVERTIME", title: "Sunday Night Shift (Revised)", amount: 1400, reason: "Verified hours" },
    actor
  );

  const decAfterVars = await PayrollService.getPayrollPeriodDetails(decPrepared.id);
  const updatedDecEmp1 = decAfterVars.entries.find((e: any) => e.employeeCode === "SE098TANA13");
  // Expected variable sum: (1400+800) + 1500 + 2000 + 1000 + 600 + 900 + 400 + 0 = 8600
  assert.strictEqual(updatedDecEmp1.overtimeAmount, 2200);
  assert.strictEqual(updatedDecEmp1.extraDutyAmount, 1500);
  assert.strictEqual(updatedDecEmp1.bonusAmount, 2000);
  assert.strictEqual(updatedDecEmp1.incentiveAmount, 1000);
  assert.strictEqual(updatedDecEmp1.arrearsAmount, 600);
  assert.strictEqual(updatedDecEmp1.reimbursementAmount, 900);
  assert.strictEqual(updatedDecEmp1.otherEarningsAmount, 400);
  assert.strictEqual(updatedDecEmp1.grossSalary, 26500 + 8600);
  assert.strictEqual(updatedDecEmp1.taxableGrossEarnings, 26500 + 8600 - 900, "Reimbursement must be excluded from taxable gross");
  assert.strictEqual(updatedDecEmp1.netPay, 35100 - 2700);
  console.log("PASS: 12. Pre-approval variable earnings (all 7 categories, multi-OT, zero-value, edit, idempotency, reimbursement)");

  // 13. Approve Dec 2026, Generate Snapshot & PDF, Controlled Post-Approval Correction, & Verify Jan 2027 isolation
  await PayrollService.approvePayrollPeriod(decPrepared.id, "Dec 2026 approved", actor);
  // Controlled post-approval correction on unpaid emp_3
  await PayrollService.addAdjustment(
    {
      payrollEntryId: decEmp3.id,
      type: "EARNING",
      category: "POST_APPROVAL_CORRECTION",
      title: "Late Shift Correction",
      amount: 500,
      reason: "Approved late log correction",
      allowPostApproval: true,
    },
    actor
  );

  const genDec = await PayrollService.generatePayslipsForPeriod({ periodId: decPrepared.id }, actor);
  assert.strictEqual(genDec.createdCount, 3);
  const decEmp1Payslip = store.payslip.find(
    (ps) => ps.payrollPeriodId === decPrepared.id && ps.employeeId === "emp_1" && !ps.isVoided
  );
  const snap = decEmp1Payslip.snapshotData;
  const earningLabels = snap.earnings.map((e: any) => e.label);
  assert.ok(earningLabels.includes("Basic Pay + DA"));
  assert.ok(earningLabels.includes("Mobile Allowance"));
  assert.ok(!earningLabels.includes("Raincoat Allowance"), "Zero-value Raincoat Allowance must not render");
  assert.ok(!earningLabels.some((l: string) => l.includes("Zero Placeholder")), "Zero-value variable earning must not render");
  assert.ok(earningLabels.includes("Overtime - Sunday Night Shift (Revised)"));
  assert.ok(earningLabels.includes("Overtime - Holiday Overtime"));
  assert.ok(earningLabels.includes("Reimbursement - Travel Fuel"));
  assert.ok(earningLabels.includes("Other Earnings - Uniform Allowance"));
  const dedLabels = snap.deductions.map((d: any) => d.label);
  assert.deepStrictEqual(dedLabels, ["PF", "ESI", "Professional Tax", "TDS"]);
  assert.strictEqual(snap.totals.netPay, 32400);
  assert.strictEqual(snap.totals.netPayInWords, amountToIndianWords(32400));

  const { pdfBytes: decPdfBytes, filename: decFilename } = await PayrollService.generatePayslipPdfBytes(
    decEmp1Payslip.id
  );
  assert.ok(decFilename.includes("2026-12"));
  const decPdfDoc = await PDFDocument.load(decPdfBytes);
  assert.strictEqual(decPdfDoc.getPageCount(), 1, "All 8 fixed + 8 variable items must fit cleanly on 1 A4 page");

  // Prepare Jan 2027 and ensure historical Nov 2026 & Dec 2026 remain untouched
  const janPrepared = await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2027, month: 1, todayISTOverride: "2027-01-05" },
    actor
  );
  assert.strictEqual(janPrepared.periodLabel, "January 2027");
  assert.strictEqual(janPrepared.totalCalendarDays, 31);
  const novCheck = await PayrollService.getPayrollPeriodDetails(novPrepared.id);
  assert.strictEqual(novCheck.periodLabel, "November 2026");
  assert.strictEqual(novCheck.status, "PAYMENT_PARTIALLY_COMPLETED");
  console.log("PASS: 13. Dec 2026 PDF/snapshot line items, Controlled Post-Approval Correction, & Jan 2027 period isolation");

  // 14. Admin-Controlled Attendance & Leave Management (Section 8 + Default Day Calculation Rules)
  const janEmp3 = janPrepared.entries.find((e: any) => e.employeeCode === "SE101RAJK01");
  // Initially Jan 2027 (todayISTOverride 2027-01-05): Jan 1, 2, 4, 5 are unmarked (Jan 3 is Sunday -> weekly off)
  // Unmarked days, Weekly Offs, and Holidays MUST count as 0 present days and 0 payable attendance days!
  assert.ok(janEmp3.unapprovedAbsenceDays >= 4);
  assert.strictEqual(janEmp3.presentDays, 0);
  assert.strictEqual(janEmp3.totalPayableDays, 0, "Unmarked/WeeklyOff days must not count as payable attendance days");
  assert.strictEqual(janEmp3.netPay, 0, "With 0 payable days & unreviewed unmarked days, fixed pay must not auto-pay");

  // (a) Mark 2027-01-01 as ABSENT -> LWP deduction active, 0 payable days
  await PayrollService.correctDailyAttendance(
    {
      payrollEntryId: janEmp3.id,
      dateKey: "2027-01-01",
      status: "ABSENT",
      reason: "Confirmed absence on New Year shift",
      todayISTOverride: "2027-01-05",
    },
    actor
  );
  let janDetail = await PayrollService.getEntryAttendanceDetail(janEmp3.id, "2027-01-05");
  assert.strictEqual(janDetail.summary.adminAbsentDays, 1);
  assert.strictEqual(janDetail.summary.totalPayableDays, 0);
  assert.ok(janDetail.summary.lwpDeduction > 0, "Admin-marked Absent must calculate LWP deduction");

  // (b) Correct the Absent day (2027-01-01) to PRESENT -> 1 present day, 1 payable day, netPay rises above 0!
  await PayrollService.correctDailyAttendance(
    {
      payrollEntryId: janEmp3.id,
      dateKey: "2027-01-01",
      status: "PRESENT",
      checkInTime: "09:00",
      checkOutTime: "18:00",
      reason: "Employee missed app punch-in, duty verified by supervisor",
      todayISTOverride: "2027-01-05",
    },
    actor
  );
  janDetail = await PayrollService.getEntryAttendanceDetail(janEmp3.id, "2027-01-05");
  assert.strictEqual(janDetail.summary.presentDays, 1);
  assert.strictEqual(janDetail.summary.totalPayableDays, 1);
  assert.strictEqual(janDetail.summary.adminAbsentDays, 0);
  assert.ok(janDetail.summary.netPay > 0 && janDetail.summary.netPay < 31100);

  // (c) Change unmarked day 2027-01-02 to PRESENT -> 2 present days, 2 payable days
  await PayrollService.correctDailyAttendance(
    {
      payrollEntryId: janEmp3.id,
      dateKey: "2027-01-02",
      status: "PRESENT",
      checkInTime: "08:45",
      checkOutTime: "17:45",
      reason: "Manual shift log recovery",
      todayISTOverride: "2027-01-05",
    },
    actor
  );
  janDetail = await PayrollService.getEntryAttendanceDetail(janEmp3.id, "2027-01-05");
  assert.strictEqual(janDetail.summary.presentDays, 2);
  assert.strictEqual(janDetail.summary.totalPayableDays, 2);

  // (d) Mark 2027-01-04 as PAID_LEAVE (SICK) -> 2 present + 1 paid leave = 3 payable days
  await PayrollService.correctDailyAttendance(
    {
      payrollEntryId: janEmp3.id,
      dateKey: "2027-01-04",
      status: "PAID_LEAVE",
      leaveCategory: "SICK",
      reason: "Medical certificate submitted",
      todayISTOverride: "2027-01-05",
    },
    actor
  );
  janDetail = await PayrollService.getEntryAttendanceDetail(janEmp3.id, "2027-01-05");
  assert.strictEqual(janDetail.summary.paidLeaveDays, 1);
  assert.strictEqual(janDetail.summary.totalPayableDays, 3);

  // (e) Mark 2027-01-05 as UNPAID_LEAVE (LWP) -> 0 unmarked left, 1 LWP deduction, 3 payable days
  await PayrollService.correctDailyAttendance(
    {
      payrollEntryId: janEmp3.id,
      dateKey: "2027-01-05",
      status: "UNPAID_LEAVE",
      reason: "Unpaid leave requested",
      todayISTOverride: "2027-01-05",
    },
    actor
  );
  janDetail = await PayrollService.getEntryAttendanceDetail(janEmp3.id, "2027-01-05");
  assert.strictEqual(janDetail.summary.unpaidLeaveDays, 1);
  assert.strictEqual(janDetail.summary.totalPayableDays, 3);
  const expectedOneDayLwp = Math.round(((31100 / 31) + Number.EPSILON) * 100) / 100;
  assert.strictEqual(janDetail.summary.lwpDeduction, expectedOneDayLwp);
  assert.strictEqual(janDetail.summary.netPay, Math.round((31100 - expectedOneDayLwp + Number.EPSILON) * 100) / 100);

  // (f) Correct that approved LWP leave entry on 2027-01-05 to CASUAL Paid Leave -> LWP deduction returns to 0, 4 payable days!
  const lwpLeave = janDetail.leaveRequests.find((l: any) => l.leaveCategory === "LWP" && l.status === "APPROVED");
  assert.ok(lwpLeave, "Approved LWP leave record must exist");
  await PayrollService.correctLeaveRequestFromPayroll(
    {
      payrollEntryId: janEmp3.id,
      leaveRequestId: lwpLeave.id,
      leaveCategory: "CASUAL",
      status: "APPROVED",
      reason: "Converted LWP to Casual Paid Leave after balance check",
      todayISTOverride: "2027-01-05",
    },
    actor
  );
  janDetail = await PayrollService.getEntryAttendanceDetail(janEmp3.id, "2027-01-05");
  assert.strictEqual(janDetail.summary.unpaidLeaveDays, 0);
  assert.strictEqual(janDetail.summary.paidLeaveDays, 2);
  assert.strictEqual(janDetail.summary.totalPayableDays, 4);
  assert.strictEqual(janDetail.summary.lwpDeduction, 0);
  assert.strictEqual(janDetail.summary.netPay, 31100);

  // (g) Verify Audit Trail retains original & modified records with admin identity & reason
  assert.ok(janDetail.correctionLogs.length >= 6, "Every manual attendance/leave correction must be audited");
  const latestLog = janDetail.correctionLogs[0];
  assert.strictEqual(latestLog.adminEmail, actor.email);
  assert.strictEqual(latestLog.reason, "Converted LWP to Casual Paid Leave after balance check");
  assert.ok(latestLog.previousStatus.includes("LWP") && latestLog.newStatus.includes("CASUAL"));

  // (h) Approve Jan 2027 & generate payslip PDF -> verify corrected attendance reflected on payslip, and locked entry blocks edits
  for (const e of janPrepared.entries) {
    await PayrollService.reviewEntryAttendance(
      { payrollEntryId: e.id, reviewedUnapprovedDeductDays: 0, attendanceReviewNotes: "Verified" },
      actor
    );
  }
  await PayrollService.approvePayrollPeriod(janPrepared.id, "Jan 2027 approved after attendance review", actor);
  await PayrollService.generatePayslipsForPeriod({ periodId: janPrepared.id, employeeIds: [janEmp3.employeeId] }, actor);
  const janEmp3Payslip = store.payslip.find(
    (ps) => ps.payrollPeriodId === janPrepared.id && ps.employeeId === janEmp3.employeeId && !ps.isVoided
  );
  assert.strictEqual(janEmp3Payslip.snapshotData.attendance.presentDays, 2);
  assert.strictEqual(janEmp3Payslip.snapshotData.attendance.paidLeaveDays, 2);
  assert.strictEqual(janEmp3Payslip.snapshotData.attendance.unpaidLeaveDays, 0);
  assert.strictEqual(janEmp3Payslip.snapshotData.attendance.totalPayableDays, 4);
  const { pdfBytes: janPdfBytes } = await PayrollService.generatePayslipPdfBytes(janEmp3Payslip.id);
  const janPdf = await PDFDocument.load(janPdfBytes);
  assert.strictEqual(janPdf.getPageCount(), 1);

  await assert.rejects(
    () =>
      PayrollService.correctDailyAttendance(
        {
          payrollEntryId: janEmp3.id,
          dateKey: "2027-01-01",
          status: "ABSENT",
          reason: "Unauthorized post-lock attempt",
        },
        actor
      ),
    /approved and locked/
  );

  // (i) Verify Server Actions enforce PERMISSIONS.PAYROLL_PREPARE authorization guard
  assert.ok(
    payrollActionsSrc.includes("correctDailyAttendanceAction") &&
      payrollActionsSrc.includes("correctLeaveRequestFromPayrollAction") &&
      payrollActionsSrc.includes("updateEmployeeWeeklyOffFromPayrollAction") &&
      payrollActionsSrc.includes("managePayrollHolidayFromPayrollAction") &&
      payrollActionsSrc.includes("requirePayrollPermission(PERMISSIONS.PAYROLL_PREPARE)"),
    "Attendance, Weekly Off, Holiday & leave correction actions must enforce PAYROLL_PREPARE permission"
  );
  console.log("PASS: 14. Admin-controlled attendance/leave corrections, payroll/payslip sync, audit trail, & RBAC guard");

  // 15. Multi-Employee Default Day Rules, Audited Weekly Off & Holiday Edits, & PAN Display ("Not Provided" fallback)
  // Configure PAN on emp_1 only; leave emp_2 & emp_3 without PAN
  await PayrollService.saveEmployeeSalaryStructure(
    {
      employeeId: "emp_1",
      panNumber: "abcde1234f",
      basicSalary: 18000,
      hra: 4000,
      conveyanceAllowance: 1500,
      mobileAllowance: 500,
      medicalAllowance: 1000,
      specialAllowance: 1000,
      otherAllowance: 500,
      pfApplicable: true,
      pfEmployeeAmount: 1800,
      esiApplicable: true,
      esiEmployeeAmount: 200,
      ptApplicable: true,
      ptAmount: 200,
      tdsApplicable: true,
      tdsAmount: 500,
      revisionReason: "Set employee PAN for payslip test",
    },
    actor
  );

  // Seed Feb 2027 attendance:
  // - emp_1 (ZC): 0 recorded DutySessions, 0 paid leave -> strictly 0 present, 0 payable
  // - emp_2 (ZC): 2 DutySessions (2027-02-02, 2027-02-03) -> strictly 2 present, 2 payable
  // - emp_3 (Manager): 1 Approved Paid Leave (2027-02-05 CASUAL) -> 0 present, 1 payable
  for (const dk of ["2027-02-02", "2027-02-03"]) {
    store.dutySession.push({
      id: nextDutyId(),
      employeeId: "emp_2",
      startTime: new Date(`${dk}T09:00:00+05:30`),
      endTime: new Date(`${dk}T18:00:00+05:30`),
      durationMinutes: 540,
      status: "COMPLETED",
    });
  }
  store.employeeLeaveRequest.push({
    id: `lv_feb_emp3`,
    employeeId: "emp_3",
    leaveType: "CL",
    leaveCategory: "CASUAL",
    status: "APPROVED",
    startDate: new Date("2027-02-05T00:00:00+05:30"),
    endDate: new Date("2027-02-05T23:59:59+05:30"),
    totalDays: 1,
    reason: "Personal work",
    adminRemarks: "Approved CL",
  });

  const febPrepared = await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2027, month: 2, todayISTOverride: "2027-02-10" },
    actor
  );
  const febEmp1 = febPrepared.entries.find((e: any) => e.employeeCode === "SE098TANA13");
  const febEmp2 = febPrepared.entries.find((e: any) => e.employeeCode === "SE099SAGK20");
  const febEmp3 = febPrepared.entries.find((e: any) => e.employeeCode === "SE101RAJK01");

  // Unmarked, Weekly Offs (4 Sundays in Feb 2027), and Holidays count as 0 present & 0 payable across ALL designations!
  assert.strictEqual(febEmp1.presentDays, 0);
  assert.strictEqual(febEmp1.weeklyOffDays, 4);
  assert.strictEqual(febEmp1.totalPayableDays, 0);
  assert.strictEqual(febEmp1.netPay, 0, "emp_1 with 0 present & unreviewed unmarked must not auto-pay");

  assert.strictEqual(febEmp2.presentDays, 2);
  assert.strictEqual(febEmp2.weeklyOffDays, 4);
  assert.strictEqual(febEmp2.totalPayableDays, 2);

  assert.strictEqual(febEmp3.presentDays, 0);
  assert.strictEqual(febEmp3.paidLeaveDays, 1);
  assert.strictEqual(febEmp3.weeklyOffDays, 4);
  assert.strictEqual(febEmp3.totalPayableDays, 1);

  // Admin Edit / Manage Holiday from Attendance & Leave Management (requires reason + logs audit + syncs period!)
  await PayrollService.managePayrollHolidayFromPayroll(
    {
      payrollEntryId: febEmp3.id,
      mode: "UPSERT",
      dateKey: "2027-02-04",
      name: "Founder Anniversary",
      isPaid: true,
      reason: "Declared paid company holiday for Feb 2027",
      todayISTOverride: "2027-02-10",
    },
    actor
  );
  const febDetailEmp3 = await PayrollService.getEntryAttendanceDetail(febEmp3.id, "2027-02-10");
  const febDetailEmp1AfterHol = await PayrollService.getEntryAttendanceDetail(febEmp1.id, "2027-02-10");
  assert.strictEqual(febDetailEmp3.summary.holidayDays, 1);
  assert.strictEqual(febDetailEmp3.summary.presentDays, 0, "Holiday must count as 0 present days");
  assert.strictEqual(febDetailEmp3.summary.totalPayableDays, 1, "Holiday must count as 0 payable attendance days");
  assert.strictEqual(febDetailEmp1AfterHol.summary.holidayDays, 1, "Period holiday syncs all unlocked employees");

  // Admin Edit / Manage Weekly Off for emp_2 (requires reason + logs previous -> new + recalculates!)
  await PayrollService.updateEmployeeWeeklyOffFromPayroll(
    {
      payrollEntryId: febEmp2.id,
      useCompanyDefault: false,
      weeklyOffDays: [6, 0], // Sat & Sun weekly off
      reason: "Assigned 5-day Sat+Sun weekly off roster for field supervisor",
      todayISTOverride: "2027-02-10",
    },
    actor
  );
  const febDetailEmp2AfterWo = await PayrollService.getEntryAttendanceDetail(febEmp2.id, "2027-02-10");
  assert.strictEqual(febDetailEmp2AfterWo.summary.weeklyOffDays, 8, "Feb 2027 has 4 Saturdays + 4 Sundays");
  assert.strictEqual(febDetailEmp2AfterWo.summary.presentDays, 2);
  assert.strictEqual(febDetailEmp2AfterWo.summary.totalPayableDays, 2, "Weekly Offs still count as 0 payable attendance days");
  assert.ok(
    febDetailEmp2AfterWo.correctionLogs.some(
      (l: any) =>
        l.adminEmail === actor.email &&
        l.reason === "Assigned 5-day Sat+Sun weekly off roster for field supervisor" &&
        l.newStatus.includes("Sat")
    ),
    "Weekly Off modification must be audited with admin email, change, and reason"
  );

  // Restore emp_2 back to company default weekly off pattern
  await PayrollService.updateEmployeeWeeklyOffFromPayroll(
    {
      payrollEntryId: febEmp2.id,
      useCompanyDefault: true,
      reason: "Restored standard company Sunday weekly off schedule",
      todayISTOverride: "2027-02-10",
    },
    actor
  );
  const febDetailEmp2Restored = await PayrollService.getEntryAttendanceDetail(febEmp2.id, "2027-02-10");
  assert.strictEqual(febDetailEmp2Restored.summary.weeklyOffDays, 4);
  assert.strictEqual(febDetailEmp2Restored.hasWeeklyOffOverride, false);

  // Also test Payslip PDF PAN rendering & hydration + Not Provided fallback + no giant 31-row calendar requirement in UI
  for (const e of [febEmp1, febEmp2, febEmp3]) {
    await PayrollService.reviewEntryAttendance(
      { payrollEntryId: e.id, reviewedUnapprovedDeductDays: 0, attendanceReviewNotes: "Verified Feb rules" },
      actor
    );
  }
  await PayrollService.approvePayrollPeriod(febPrepared.id, "Approved Feb 2027", actor);
  await PayrollService.generatePayslipsForPeriod({ periodId: febPrepared.id }, actor);

  const febEmp1Payslip = store.payslip.find(
    (ps) => ps.payrollPeriodId === febPrepared.id && ps.employeeId === "emp_1" && !ps.isVoided
  );
  const febEmp2Payslip = store.payslip.find(
    (ps) => ps.payrollPeriodId === febPrepared.id && ps.employeeId === "emp_2" && !ps.isVoided
  );
  assert.strictEqual(febEmp1Payslip.snapshotData.employee.panNumber, "ABCDE1234F");
  assert.strictEqual(febEmp2Payslip.snapshotData.employee.panNumber, null);

  // Even when a legacy snapshot had panNumber = null, generatePayslipPdfBytes hydrates current PAN cleanly
  const { pdfBytes: feb1Pdf } = await PayrollService.generatePayslipPdfBytes(febEmp1Payslip.id);
  const { pdfBytes: feb2Pdf } = await PayrollService.generatePayslipPdfBytes(febEmp2Payslip.id);
  assert.strictEqual((await PDFDocument.load(feb1Pdf)).getPageCount(), 1);
  assert.strictEqual((await PDFDocument.load(feb2Pdf)).getPageCount(), 1);

  assert.ok(
    payslipPdfSrc.includes('"Not Provided"'),
    "Payslip PDF must display 'Not Provided' when employee PAN Number is unavailable"
  );
  const reviewModalSrc = fs.readFileSync(
    path.join(process.cwd(), "components/admin/payroll/AttendanceReviewModal.tsx"),
    "utf-8"
  );
  assert.ok(
    reviewModalSrc.includes("Edit / Manage") &&
      reviewModalSrc.includes("updateEmployeeWeeklyOffFromPayrollAction") &&
      reviewModalSrc.includes("managePayrollHolidayFromPayrollAction"),
    "AttendanceReviewModal must include direct Edit / Manage controls under Weekly Off and Holiday entries"
  );
  console.log("PASS: 15. Multi-employee default day rules, audited Weekly Off/Holiday management, & PAN display");

  // 16. Untracked Mode (0 Leave Balances + 0 Default Attendance Counters) + Full 7-Status Admin Editing + Voided Payslip Blocking
  await PayrollService.updatePolicy(
    {
      attendanceTrackingEnabled: false,
      leaveTrackingEnabled: false,
      defaultClPerYear: 0,
      defaultSlPerYear: 0,
      defaultElPerYear: 0,
    },
    actor
  );

  // Seed unverified DutySessions & LeaveRequests in March 2027 to ensure untracked mode ignores unverified data
  for (const dk of ["2027-03-02", "2027-03-03", "2027-03-04"]) {
    store.dutySession.push({
      id: nextDutyId(),
      employeeId: "emp_1",
      startTime: new Date(`${dk}T09:00:00+05:30`),
      endTime: new Date(`${dk}T18:00:00+05:30`),
      durationMinutes: 540,
      status: "COMPLETED",
    });
  }
  store.employeeLeaveRequest.push({
    id: "lv_mar_unverified",
    employeeId: "emp_3",
    leaveType: "SL",
    leaveCategory: "SICK",
    status: "APPROVED",
    startDate: new Date("2027-03-05T00:00:00+05:30"),
    endDate: new Date("2027-03-06T23:59:59+05:30"),
    totalDays: 2,
    reason: "Unverified test leave",
  });

  const marPrepared = await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2027, month: 3, todayISTOverride: "2027-03-10" },
    actor
  );
  assert.strictEqual(marPrepared.entries.length, 3);
  for (const e of marPrepared.entries) {
    assert.strictEqual(e.calendarDays, 31, "Calendar days must equal actual month days (31)");
    assert.strictEqual(e.presentDays, 0, "Untracked presentDays must start at 0");
    assert.strictEqual(e.preTrackingDays, 0, "Untracked preTrackingDays must start at 0");
    assert.strictEqual(e.weeklyOffDays, 0, "Untracked weeklyOffDays must start at 0");
    assert.strictEqual(e.holidayDays, 0, "Untracked holidayDays must start at 0");
    assert.strictEqual(e.paidLeaveDays, 0, "Untracked paidLeaveDays must start at 0");
    assert.strictEqual(e.unpaidLeaveDays, 0, "Untracked unpaidLeaveDays must start at 0");
    assert.strictEqual(e.unapprovedAbsenceDays, 0, "Untracked unmarked/absent days must start at 0");
    assert.strictEqual(e.totalPayableDays, 0, "Untracked payable attendance days must start at 0");
    assert.ok(e.netPay > 0, "Untracked fixed monthly salary must not be wrongly withheld");
  }

  // Test full admin editing controls across all 7 attendance statuses in untracked mode on emp_2 (not just Raja Kar!)
  const marEmp2 = marPrepared.entries.find((e: any) => e.employeeCode === "SE099SAGK20");
  await PayrollService.correctDailyAttendance(
    { payrollEntryId: marEmp2.id, dateKey: "2027-03-02", status: "PRESENT", checkInTime: "09:00", checkOutTime: "18:00", reason: "Verified shift", todayISTOverride: "2027-03-10" },
    actor
  );
  await PayrollService.correctDailyAttendance(
    { payrollEntryId: marEmp2.id, dateKey: "2027-03-03", status: "ABSENT", reason: "Confirmed absent", todayISTOverride: "2027-03-10" },
    actor
  );
  await PayrollService.correctDailyAttendance(
    { payrollEntryId: marEmp2.id, dateKey: "2027-03-04", status: "UNMARKED", reason: "Reset to unmarked pending check", todayISTOverride: "2027-03-10" },
    actor
  );
  await PayrollService.correctDailyAttendance(
    { payrollEntryId: marEmp2.id, dateKey: "2027-03-05", status: "WEEKLY_OFF", reason: "Special weekly off", todayISTOverride: "2027-03-10" },
    actor
  );
  await PayrollService.correctDailyAttendance(
    { payrollEntryId: marEmp2.id, dateKey: "2027-03-06", status: "HOLIDAY", reason: "Local holiday", todayISTOverride: "2027-03-10" },
    actor
  );
  await PayrollService.correctDailyAttendance(
    { payrollEntryId: marEmp2.id, dateKey: "2027-03-08", status: "PAID_LEAVE", leaveCategory: "CASUAL", reason: "Approved casual leave", todayISTOverride: "2027-03-10" },
    actor
  );
  await PayrollService.correctDailyAttendance(
    { payrollEntryId: marEmp2.id, dateKey: "2027-03-09", status: "UNPAID_LEAVE", reason: "Approved LWP", todayISTOverride: "2027-03-10" },
    actor
  );

  const marEmp2Detail = await PayrollService.getEntryAttendanceDetail(marEmp2.id, "2027-03-10");
  assert.strictEqual(marEmp2Detail.summary.presentDays, 1);
  assert.strictEqual(marEmp2Detail.summary.adminAbsentDays, 1);
  assert.strictEqual(marEmp2Detail.summary.unmarkedDays, 1);
  assert.strictEqual(marEmp2Detail.summary.weeklyOffDays, 1);
  assert.strictEqual(marEmp2Detail.summary.holidayDays, 1);
  assert.strictEqual(marEmp2Detail.summary.paidLeaveDays, 1);
  assert.strictEqual(marEmp2Detail.summary.unpaidLeaveDays, 1);
  assert.strictEqual(marEmp2Detail.summary.totalPayableDays, 2); // 1 present + 1 paid leave

  // Review marEmp2 unmarked day -> approve March -> generate payslips -> verify SL/EL/CL taken & balance ALL 0!
  await PayrollService.reviewEntryAttendance(
    { payrollEntryId: marEmp2.id, reviewedUnapprovedDeductDays: 1, attendanceReviewNotes: "Confirmed 1 absent" },
    actor
  );
  await PayrollService.approvePayrollPeriod(marPrepared.id, "Approved March 2027", actor);
  await PayrollService.generatePayslipsForPeriod({ periodId: marPrepared.id }, actor);

  const marEmp1Payslip = store.payslip.find(
    (ps) => ps.payrollPeriodId === marPrepared.id && ps.employeeId === "emp_1" && !ps.isVoided
  );
  const marEmp3Payslip = store.payslip.find(
    (ps) => ps.payrollPeriodId === marPrepared.id && ps.employeeId === "emp_3" && !ps.isVoided
  );
  for (const ps of [marEmp1Payslip, marEmp3Payslip]) {
    const ls = ps.snapshotData.attendance.leaveSummary;
    assert.deepStrictEqual(ls, {
      sickLeaveUsed: 0,
      earnedLeaveUsed: 0,
      casualLeaveUsed: 0,
      balanceSl: 0,
      balanceEl: 0,
      balanceCl: 0,
    });
  }

  // Record a genuine payment on emp_1's March entry, then VOID it & verify payment preserved + voided payslip cannot be downloaded or emailed!
  const marEmp1Entry = (await PayrollService.getPayrollPeriodDetails(marPrepared.id)).entries.find(
    (e: any) => e.employeeCode === "SE098TANA13"
  );
  await PayrollService.recordSalaryPayment(
    {
      payrollEntryId: marEmp1Entry.id,
      amount: 5000,
      paymentDate: "2027-03-31",
      paymentMode: "NEFT",
      referenceNumber: "UTR-MAR-PRESERVE-1",
      remarks: "Advance paid before payslip correction",
    },
    actor
  );
  await PayrollService.deleteOrVoidPayrollEntry(
    { payrollEntryId: marEmp1Entry.id, reason: "Replacing incorrect payslip while preserving payment", canApprove: true },
    actor
  );
  assert.ok(
    store.salaryPayment.some((p) => p.referenceNumber === "UTR-MAR-PRESERVE-1"),
    "Genuine payment history & UTR must never be deleted when voiding an incorrect payslip"
  );
  await assert.rejects(() => PayrollService.generatePayslipPdfBytes(marEmp1Payslip.id), /voided/);
  await assert.rejects(() => PayrollService.sendPayslipEmail(marEmp1Payslip.id, actor), /voided/);

  // Regenerate emp_1, approve, generate single new payslip -> zero duplicate active payslips!
  const marEmp1Regen = await PayrollService.regenerateSingleEmployeeEntry(
    { periodId: marPrepared.id, employeeId: "emp_1", todayISTOverride: "2027-03-10" },
    actor
  );
  await PayrollService.approveSinglePayrollEntry(marEmp1Regen.entryId, "Corrected March approval", actor);
  await PayrollService.generatePayslipsForPeriod({ periodId: marPrepared.id, employeeIds: ["emp_1"] }, actor);
  const activeMarEmp1Payslips = store.payslip.filter(
    (ps) => ps.payrollPeriodId === marPrepared.id && ps.employeeId === "emp_1" && !ps.isVoided
  );
  assert.strictEqual(activeMarEmp1Payslips.length, 1, "Must have exactly 1 active payslip per employee+period");
  console.log("PASS: 16. Untracked zero-defaults, zero SL/EL/CL balances, 7-status admin editing, & voided payslip protection");

  // 17. Editable Paid Days (Month Auto-Population, Validation, Persistence Across Recalculation, Formula, Audit & PDF)
  // Verify month calendar-day auto-population on 2028 leap Feb (29) vs 2027 Feb (28) vs Dec (31) vs Nov (30)
  const feb28Prepared = await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2028, month: 2, todayISTOverride: "2028-02-15" },
    actor
  );
  for (const e of feb28Prepared.entries) {
    assert.strictEqual(e.calendarDays, 29, "Leap Feb 2028 month days must be 29");
    assert.strictEqual(e.paidDays, 29, "Leap Feb 2028 default Paid Days must auto-populate to 29");
    assert.strictEqual(e.paidDaysManualOverride, false);
  }

  // Test December 2026 example in fresh April 2027 (30) vs May 2027 (31) & Dec 2027 (31)
  const dec27Prepared = await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2027, month: 12, todayISTOverride: "2027-12-10" },
    actor
  );
  const dec27Emp1 = dec27Prepared.entries.find((e: any) => e.employeeCode === "SE098TANA13");
  const dec27Emp2 = dec27Prepared.entries.find((e: any) => e.employeeCode === "SE099SAGK20");
  assert.strictEqual(dec27Emp2.paidDays, 31, "December must initially populate Paid Days to 31");
  assert.strictEqual(dec27Emp2.presentDays, 0, "Untracked Present Days stays separate at 0");
  assert.strictEqual(dec27Emp2.weeklyOffDays, 0, "Untracked Weekly Offs stays separate at 0");
  assert.strictEqual(dec27Emp2.holidayDays, 0, "Untracked Holidays stays separate at 0");

  // Validation: reject negative, non-numeric, exceeding month calendar days, and missing reason
  await assert.rejects(
    () =>
      PayrollService.updateEntryPaidDays(
        { payrollEntryId: dec27Emp2.id, paidDays: -1, reason: "Invalid negative test" },
        actor
      ),
    /cannot be negative/
  );
  await assert.rejects(
    () =>
      PayrollService.updateEntryPaidDays(
        { payrollEntryId: dec27Emp2.id, paidDays: Number.NaN, reason: "Invalid NaN test" },
        actor
      ),
    /valid numeric value/
  );
  await assert.rejects(
    () =>
      PayrollService.updateEntryPaidDays(
        { payrollEntryId: dec27Emp2.id, paidDays: 32, reason: "Exceeds December days" },
        actor
      ),
    /cannot exceed 31 calendar days/
  );
  await assert.rejects(
    () =>
      PayrollService.updateEntryPaidDays(
        { payrollEntryId: dec27Emp2.id, paidDays: 28, reason: "ok" },
        actor
      ),
    /reason/i
  );

  // Edit dec27Emp2 Paid Days from 31 -> 28 and verify fixed monthly salary & gross remain UNCHANGED (zero proportional LWP deduction!)
  const emp2FixedGross = roundINR(
    dec27Emp2.basicSalary +
      dec27Emp2.hra +
      dec27Emp2.conveyanceAllowance +
      (dec27Emp2.mobileAllowance || 0) +
      (dec27Emp2.raincoatAllowance || 0) +
      dec27Emp2.medicalAllowance +
      dec27Emp2.specialAllowance +
      dec27Emp2.otherAllowance
  );
  const emp2StatDeductions = roundINR(
    (dec27Emp2.pfDeduction || 0) +
      (dec27Emp2.esiDeduction || 0) +
      (dec27Emp2.ptDeduction || 0) +
      (dec27Emp2.tdsDeduction || 0)
  );
  const expectedDec27Emp2Net = roundINR(Math.max(0, emp2FixedGross - emp2StatDeductions));

  const paidDaysRes = await PayrollService.updateEntryPaidDays(
    { payrollEntryId: dec27Emp2.id, paidDays: 28, reason: "Joined late; approved 28 paid days for December" },
    actor
  );
  assert.strictEqual(paidDaysRes.paidDays, 28);
  assert.strictEqual(paidDaysRes.paidDaysManualOverride, true);
  assert.strictEqual(paidDaysRes.netPay, expectedDec27Emp2Net, "Changing Paid Days must NOT reduce fixed monthly salary");

  // Refreshing the period (or recalculating attendance) MUST NOT overwrite saved Paid Days = 28!
  await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2027, month: 12, todayISTOverride: "2027-12-10" },
    actor
  );
  await PayrollService.managePayrollHolidayFromPayroll(
    {
      payrollEntryId: dec27Emp1.id,
      mode: "UPSERT",
      dateKey: "2027-12-25",
      name: "Christmas",
      isPaid: true,
      reason: "Official public holiday",
      todayISTOverride: "2027-12-10",
    },
    actor
  );

  const dec27AfterRefresh = await PayrollService.getPayrollPeriodDetails(dec27Prepared.id);
  const refreshedEmp1 = dec27AfterRefresh.entries.find((e: any) => e.employeeCode === "SE098TANA13");
  const refreshedEmp2 = dec27AfterRefresh.entries.find((e: any) => e.employeeCode === "SE099SAGK20");
  assert.strictEqual(refreshedEmp1.paidDays, 31, "Other employee Paid Days stays 31");
  assert.strictEqual(refreshedEmp2.paidDays, 28, "Saved Paid Days = 28 must survive period refresh & attendance sync");
  assert.strictEqual(refreshedEmp2.paidDaysManualOverride, true);
  assert.strictEqual(refreshedEmp2.lwpDeduction, 0, "Zero automatic per-day deduction when Paid Days < Calendar Days");
  assert.strictEqual(refreshedEmp2.grossSalary, emp2FixedGross, "Monthly gross salary must stay unchanged");
  assert.strictEqual(refreshedEmp2.netPay, expectedDec27Emp2Net);
  assert.strictEqual(refreshedEmp2.presentDays, 0, "Paid Days edit must not pollute Present Days");
  assert.strictEqual(refreshedEmp2.weeklyOffDays, 0, "Paid Days edit must not pollute Weekly Offs");

  // Verify AttendanceReviewModal detail & dual audit trail (PayrollAuditLog + AttendanceCorrectionLog)
  const dec27Emp2Detail = await PayrollService.getEntryAttendanceDetail(refreshedEmp2.id, "2027-12-10");
  assert.strictEqual(dec27Emp2Detail.summary.paidDays, 28);
  assert.strictEqual(dec27Emp2Detail.summary.paidDaysManualOverride, true);
  assert.strictEqual(dec27Emp2Detail.summary.netPay, expectedDec27Emp2Net);

  const paidDaysAudit = store.payrollAuditLog.find(
    (l) => l.payrollEntryId === refreshedEmp2.id && l.action === "PAID_DAYS_UPDATED"
  );
  assert.ok(paidDaysAudit, "PAID_DAYS_UPDATED audit log must exist");
  assert.strictEqual(paidDaysAudit.actorEmail, actor.email);
  assert.strictEqual(paidDaysAudit.metadata.previousPaidDays, 31);
  assert.strictEqual(paidDaysAudit.metadata.newPaidDays, 28);
  assert.strictEqual(paidDaysAudit.metadata.reason, "Joined late; approved 28 paid days for December");
  assert.ok(paidDaysAudit.createdAt instanceof Date, "Audit timestamp must be recorded");
  assert.ok(
    dec27Emp2Detail.correctionLogs.some(
      (c: any) =>
        c.adminEmail === actor.email &&
        c.reason === "Joined late; approved 28 paid days for December" &&
        c.newStatus === "Paid Days: 28"
    ),
    "Attendance correction log must record Paid Days edit with admin identity and reason"
  );

  // Approve & Generate Payslip -> Snapshot and PDF must reflect administrator-selected Paid Days (28) & full salary
  await PayrollService.approvePayrollPeriod(dec27Prepared.id, "Approved Dec 2027 with 28 Paid Days", actor);
  await PayrollService.generatePayslipsForPeriod({ periodId: dec27Prepared.id, employeeIds: [refreshedEmp2.employeeId] }, actor);
  const dec27Emp2Payslip = store.payslip.find(
    (ps) => ps.payrollPeriodId === dec27Prepared.id && ps.employeeId === refreshedEmp2.employeeId && !ps.isVoided
  );
  assert.strictEqual(dec27Emp2Payslip.snapshotData.attendance.calendarDays, 31);
  assert.strictEqual(dec27Emp2Payslip.snapshotData.attendance.paidDays, 28);
  assert.strictEqual(dec27Emp2Payslip.snapshotData.totals.grossSalary, emp2FixedGross);
  assert.strictEqual(dec27Emp2Payslip.snapshotData.totals.netPay, expectedDec27Emp2Net);
  const { pdfBytes: dec27Pdf } = await PayrollService.generatePayslipPdfBytes(dec27Emp2Payslip.id);
  assert.strictEqual((await PDFDocument.load(dec27Pdf)).getPageCount(), 1);

  // Also verify Controlled Void-and-Regenerate on the locked entry (parity for November 2026 & locked months!)
  const voidRegenRes = await PayrollService.voidAndRegenerateWithPaidDays(
    { payrollEntryId: refreshedEmp2.id, paidDays: 27, reason: "Testing controlled void & regenerate to 27 paid days" },
    actor
  );
  assert.strictEqual(voidRegenRes.voidedPrevious, true);
  assert.strictEqual(voidRegenRes.paidDays, 27);
  assert.strictEqual(voidRegenRes.netPay, expectedDec27Emp2Net);

  // Also test resetToDefault restores full month days & net pay on unlocked entry (Apr 2027 = 30 days)
  const apr27Prepared = await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2027, month: 4, todayISTOverride: "2027-04-15" },
    actor
  );
  const apr27Emp2 = apr27Prepared.entries.find((e: any) => e.employeeCode === "SE099SAGK20");
  assert.strictEqual(apr27Emp2.paidDays, 30);
  await PayrollService.updateEntryPaidDays(
    { payrollEntryId: apr27Emp2.id, paidDays: 27, reason: "Temporary 27 paid days adjustment" },
    actor
  );
  const resetRes = await PayrollService.updateEntryPaidDays(
    { payrollEntryId: apr27Emp2.id, paidDays: 30, reason: "Restored full month paid days", resetToDefault: true },
    actor
  );
  assert.strictEqual(resetRes.paidDays, 30);
  assert.strictEqual(resetRes.paidDaysManualOverride, false);
  assert.strictEqual(resetRes.netPay, roundINR(Math.max(0, emp2FixedGross - emp2StatDeductions)));

  // Verify UI labels, PDF rendering source, and RBAC permission guard
  const prepareTabSrc = fs.readFileSync(
    path.join(process.cwd(), "components/admin/payroll/PayrollPrepareTab.tsx"),
    "utf-8"
  );
  const reviewModalSrcUpdated = fs.readFileSync(
    path.join(process.cwd(), "components/admin/payroll/AttendanceReviewModal.tsx"),
    "utf-8"
  );
  assert.ok(
    prepareTabSrc.includes("Paid Days:") &&
      prepareTabSrc.includes("updatePayrollEntryPaidDaysAction") &&
      !prepareTabSrc.includes("Calendar Days:"),
    "PayrollPrepareTab must rename Calendar Days to Paid Days and support editing"
  );
  assert.ok(
    reviewModalSrcUpdated.includes(">Paid Days<") &&
      reviewModalSrcUpdated.includes("updatePayrollEntryPaidDaysAction") &&
      !reviewModalSrcUpdated.includes(">Calendar Days<"),
    "AttendanceReviewModal must rename Calendar Days card to Paid Days and support editing"
  );
  assert.ok(
    payslipPdfSrc.includes("snapshot.attendance?.paidDays") &&
      payrollActionsSrc.includes("updatePayrollEntryPaidDaysAction"),
    "Payslip PDF and Server Actions must integrate Paid Days cleanly"
  );
  console.log("PASS: 17. Editable Paid Days (defaults, bounds validation, persistence, calculation, PDF & audit trail)");

  setPayrollDb(undefined);
  setDesignationSalaryDb(undefined);
  console.log("\nALL REDESIGNED PAYROLL TESTS PASSED SUCCESSFULLY!");
}

runPayrollTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
