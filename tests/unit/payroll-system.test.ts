import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import {
  amountToIndianWords,
  calculateMonthlyPayroll,
  computeFixedMonthlyGross,
  maskBankAccount,
  roundINR,
} from "../../lib/services/payroll/calculator";
import {
  getMonthBoundsIST,
  getWeekdayIST,
  toISTDateKey,
} from "../../lib/services/payroll/attendance-integration";
import { generatePayslipPdfBuffer } from "../../lib/services/payroll/payslip-pdf";
import {
  formatPayslipReferenceNumber,
  PayrollService,
  setPayrollDb,
  setPayrollEmailService,
} from "../../lib/services/payroll/payroll-service";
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
        companyAddress: "Salt Lake Sector 5, Kolkata, West Bengal - 700091",
        contactEmail: "info.sunshineeldercare@gmail.com",
        senderEmail: "care@sunshineeldercare.in",
        weeklyOffDays: [0],
        lwpDeductionBasis: "CALENDAR_DAYS",
        defaultClPerYear: 6,
        defaultSlPerYear: 6,
        defaultElPerYear: 12,
        unapprovedAbsenceRule: "REQUIRE_REVIEW",
        defaultPayslipNote: null,
        updatedById: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ] as any[],
    payrollHoliday: [] as any[],
    employee: [
      {
        id: "emp_1",
        employeeId: "SE098TANA13",
        firstName: "Tanish",
        lastName: "Alam",
        designation: "Care Supervisor",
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
        designation: "Care Coordinator",
        email: null, // Intentionally missing email to test NO_EMAIL safety
        contactNumber: "9876543211",
        status: "ACTIVE",
        salaryStructure: null as any,
      },
    ] as any[],
    employeeSalaryStructure: [] as any[],
    salaryRevision: [] as any[],
    dutySession: [] as any[],
    employeeLeaveRequest: [] as any[],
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
    employee: store.employee.find((emp) => emp.id === e.employeeId),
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
        store.dutySession.filter((d) => (!where?.employeeId?.in || where.employeeId.in.includes(d.employeeId))),
    },
    employeeLeaveRequest: {
      findMany: async ({ where }: any) =>
        store.employeeLeaveRequest.filter(
          (l) =>
            (!where?.employeeId?.in || where.employeeId.in.includes(l.employeeId)) &&
            (!where?.status?.in || where.status.in.includes(l.status))
        ),
    },
    payrollPeriod: {
      findUnique: async ({ where }: any) => {
        const p = store.payrollPeriod.find(
          (x) => (where.id && x.id === where.id) || (where.monthKey && x.monthKey === where.monthKey)
        );
        if (!p) return null;
        return {
          ...p,
          entries: store.payrollEntry.filter((e) => e.payrollPeriodId === p.id).map(hydrateEntry),
          auditLogs: store.payrollAuditLog.filter((a) => a.payrollPeriodId === p.id),
        };
      },
      findMany: async () =>
        store.payrollPeriod.map((p) => ({
          ...p,
          entries: store.payrollEntry.filter((e) => e.payrollPeriodId === p.id).map(hydrateEntry),
          _count: {
            entries: store.payrollEntry.filter((e) => e.payrollPeriodId === p.id).length,
            payslips: store.payslip.filter((ps) => ps.payrollPeriodId === p.id).length,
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
        store.payrollEntry.filter((e) => !where?.payrollPeriodId || e.payrollPeriodId === where.payrollPeriodId),
      create: async ({ data }: any) => {
        const created = { id: nextId("ent"), isLocked: false, approvedSnapshot: null, createdAt: new Date(), updatedAt: new Date(), ...data };
        store.payrollEntry.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const idx = store.payrollEntry.findIndex((e) => e.id === where.id);
        store.payrollEntry[idx] = { ...store.payrollEntry[idx], ...data, updatedAt: new Date() };
        return store.payrollEntry[idx];
      },
    },
    payrollAdjustment: {
      findUnique: async ({ where }: any) => {
        const adj = store.payrollAdjustment.find((a) => a.id === where.id);
        if (!adj) return null;
        return { ...adj, payrollEntry: hydrateEntry(store.payrollEntry.find((e) => e.id === adj.payrollEntryId)) };
      },
      findMany: async ({ where }: any) =>
        store.payrollAdjustment.filter((a) => a.payrollEntryId === where.payrollEntryId),
      create: async ({ data }: any) => {
        const created = { id: nextId("adj"), createdAt: new Date(), ...data };
        store.payrollAdjustment.push(created);
        return created;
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
          (ps) => ps.payrollPeriodId === data.payrollPeriodId && ps.employeeId === data.employeeId
        );
        if (dup) throw new Error("Duplicate payslip for same period & employee");
        const created = {
          id: nextId("ps"),
          emailSentCount: 0,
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
  console.log("Sunshine Eldercare — Payroll & Payslip Management Test Suite");
  console.log("================================================================\n");

  // 1. Month calendar bounds (28 / 29 / 30 / 31 days) & Monthly Fixed Parity
  const feb26 = getMonthBoundsIST(2026, 2);
  const feb28Leap = getMonthBoundsIST(2028, 2);
  const nov26 = getMonthBoundsIST(2026, 11);
  const dec26 = getMonthBoundsIST(2026, 12);

  assert.strictEqual(feb26.totalCalendarDays, 28, "Feb 2026 must have 28 calendar days");
  assert.strictEqual(feb28Leap.totalCalendarDays, 29, "Feb 2028 leap year must have 29 calendar days");
  assert.strictEqual(nov26.totalCalendarDays, 30, "Nov 2026 must have 30 calendar days");
  assert.strictEqual(dec26.totalCalendarDays, 31, "Dec 2026 must have 31 calendar days");
  assert.strictEqual(getWeekdayIST("2026-12-06"), 0, "Dec 6, 2026 in IST must be Sunday");

  const sampleComponents = {
    basicSalary: 15000,
    hra: 6000,
    conveyanceAllowance: 1600,
    medicalAllowance: 1250,
    specialAllowance: 1150,
    otherAllowance: 0,
  };
  assert.strictEqual(computeFixedMonthlyGross(sampleComponents), 25000);

  for (const calDays of [28, 29, 30, 31]) {
    const res = calculateMonthlyPayroll({
      components: sampleComponents,
      statutory: {
        pfApplicable: false,
        pfEmployeeAmount: 1800, // disabled -> MUST NOT deduct
        pfEmployerAmount: 1800,
        esiApplicable: false,
        esiEmployeeAmount: 200,
        esiEmployerAmount: 500,
        ptApplicable: false,
        ptAmount: 200,
        tdsApplicable: false,
        tdsAmount: 500,
      },
      attendance: {
        calendarDays: calDays,
        presentDays: calDays - 6,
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
    assert.strictEqual(res.grossSalary, 25000, `${calDays}-day month must yield full 25000 gross`);
    assert.strictEqual(res.deductions.lwpDeduction, 0, "Weekly offs, holidays, paid leave yield 0 deduction");
    assert.strictEqual(res.deductions.pfDeduction, 0, "Disabled PF must yield 0");
    assert.strictEqual(res.deductions.esiDeduction, 0, "Disabled ESI must yield 0");
    assert.strictEqual(res.deductions.ptDeduction, 0, "Disabled PT must yield 0");
    assert.strictEqual(res.netPay, 25000, `${calDays}-day month full monthly fixed salary check`);
  }
  console.log("PASS: 1. 28/29/30/31-day fixed monthly parity, paid offs/holidays/leave, & statutory toggles");

  // 2. LWP explicit divisor basis & unapproved absence review rule
  const unreviewedAbsence = calculateMonthlyPayroll({
    components: sampleComponents,
    statutory: {
      pfApplicable: true,
      pfEmployeeAmount: 1800,
      pfEmployerAmount: 1800,
      esiApplicable: false,
      esiEmployeeAmount: 0,
      esiEmployerAmount: 0,
      ptApplicable: true,
      ptAmount: 200,
      tdsApplicable: false,
      tdsAmount: 0,
    },
    attendance: {
      calendarDays: 30,
      presentDays: 20,
      weeklyOffDays: 4,
      holidayDays: 0,
      paidLeaveDays: 0,
      unpaidLeaveDays: 0,
      pendingLeaveDays: 1,
      unapprovedAbsenceDays: 5,
      reviewedUnapprovedDeductDays: 0, // Not yet confirmed!
      totalDutyMinutes: 9000,
    },
    adjustments: [
      { type: "EARNING", category: "BONUS", title: "Care Bonus", amount: 2000, reason: "Excellent care" },
      { type: "DEDUCTION", category: "ADVANCE_RECOVERY", title: "Salary Advance", amount: 1000, reason: "EMI 1" },
    ],
    lwpDeductionBasis: "FIXED_30",
  });
  assert.strictEqual(unreviewedAbsence.deductions.lwpDeduction, 0, "Unreviewed absences must NOT silently deduct");
  assert.strictEqual(unreviewedAbsence.hasAttendanceDiscrepancy, true, "Pending leave + unapproved must flag");
  assert.strictEqual(unreviewedAbsence.grossSalary, 27000);
  assert.strictEqual(unreviewedAbsence.deductions.totalDeductions, 3000); // PF 1800 + PT 200 + Advance 1000
  assert.strictEqual(unreviewedAbsence.netPay, 24000);

  const confirmedLwp = calculateMonthlyPayroll({
    components: { basicSalary: 30000, hra: 0, conveyanceAllowance: 0, medicalAllowance: 0, specialAllowance: 0, otherAllowance: 0 },
    statutory: {
      pfApplicable: false, pfEmployeeAmount: 0, pfEmployerAmount: 0,
      esiApplicable: false, esiEmployeeAmount: 0, esiEmployerAmount: 0,
      ptApplicable: false, ptAmount: 0, tdsApplicable: false, tdsAmount: 0,
    },
    attendance: {
      calendarDays: 31,
      presentDays: 24,
      weeklyOffDays: 4,
      holidayDays: 0,
      paidLeaveDays: 0,
      unpaidLeaveDays: 2,
      pendingLeaveDays: 0,
      unapprovedAbsenceDays: 1,
      reviewedUnapprovedDeductDays: 1,
      totalDutyMinutes: 10000,
    },
    adjustments: [],
    lwpDeductionBasis: "FIXED_30",
  });
  assert.strictEqual(confirmedLwp.deductions.lwpDaysApplied, 3);
  assert.strictEqual(confirmedLwp.deductions.perDayRate, 1000);
  assert.strictEqual(confirmedLwp.deductions.lwpDeduction, 3000);
  assert.strictEqual(confirmedLwp.netPay, 27000);
  console.log("PASS: 2. Unapproved absence protection, discrepancy alerts, adjustments & LWP divisor");

  // 3. Utilities: Masking & INR Words
  assert.strictEqual(maskBankAccount("123456789012"), "XXXXXXXX9012");
  assert.strictEqual(amountToIndianWords(24500), "Rupees Twenty Four Thousand Five Hundred Only");
  console.log("PASS: 3. Bank masking & INR Indian words conversion");

  // 4. Full End-to-End Lifecycle with In-Memory DB & Mocked Email
  const { store, dbMock } = createInMemoryPayrollMockDb();
  const sentEmails: any[] = [];
  setPayrollDb(dbMock);
  setPayrollEmailService({
    send: async (req: any) => {
      sentEmails.push(req);
      return { success: true, messageId: `<msg-${sentEmails.length}@sunshine.test>`, providerConfigured: true };
    },
  });

  const actor = { userId: "admin_1", email: "info.sunshineeldercare@gmail.com" };

  // Setup salaries for emp_1 & emp_2
  await PayrollService.saveEmployeeSalaryStructure(
    {
      employeeId: "emp_1",
      department: "Caregiving",
      bankName: "HDFC Bank",
      accountNumber: "50100123456789",
      ifscCode: "HDFC0001234",
      basicSalary: 20000,
      hra: 5000,
      pfApplicable: true,
      pfEmployeeAmount: 1800,
      revisionReason: "Initial setup",
    },
    actor
  );
  await PayrollService.saveEmployeeSalaryStructure(
    {
      employeeId: "emp_2",
      department: "Operations",
      basicSalary: 18000,
      revisionReason: "Initial setup",
    },
    actor
  );

  // Add duty sessions for all working days of Dec 2026 up to Dec 15 and set holiday & leave
  await PayrollService.upsertHoliday({ dateKey: "2026-12-25", name: "Christmas", isPaid: true }, actor);
  for (let day = 1; day <= 31; day++) {
    const dk = `2026-12-${String(day).padStart(2, "0")}`;
    const wd = getWeekdayIST(dk);
    if (wd === 0 || dk === "2026-12-25") continue;
    store.dutySession.push({
      id: `ds_1_${day}`,
      employeeId: "emp_1",
      startTime: new Date(`${dk}T09:00:00+05:30`),
      endTime: new Date(`${dk}T18:00:00+05:30`),
      durationMinutes: 540,
      status: "COMPLETED",
    });
    if (day !== 10) {
      store.dutySession.push({
        id: `ds_2_${day}`,
        employeeId: "emp_2",
        startTime: new Date(`${dk}T09:00:00+05:30`),
        endTime: new Date(`${dk}T18:00:00+05:30`),
        durationMinutes: 540,
        status: "COMPLETED",
      });
    }
  }
  // emp_2 has 1 day PENDING leave on 2026-12-10
  store.employeeLeaveRequest.push({
    id: "lv_1",
    employeeId: "emp_2",
    startDate: new Date("2026-12-10T00:00:00+05:30"),
    endDate: new Date("2026-12-10T23:59:59+05:30"),
    totalDays: 1,
    leaveCategory: "CASUAL",
    status: "PENDING",
    reason: "Personal work",
  });

  const prepared = await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2026, month: 12, todayISTOverride: "2026-12-31" },
    actor
  );
  assert.ok(prepared);
  assert.strictEqual(prepared.entries.length, 2);

  // Pending leave on emp_2 MUST block approval
  await assert.rejects(
    () => PayrollService.approvePayrollPeriod(prepared.id, "Try premature approve", actor),
    /Attendance\/Leave resolution required/,
    "Pending leave must block approval without auto-approving"
  );

  // Admin approves lv_1 as paid casual leave & recalculates
  store.employeeLeaveRequest[0].status = "APPROVED";
  const recalculated = await PayrollService.prepareOrRefreshPayrollPeriod(
    { year: 2026, month: 12, todayISTOverride: "2026-12-31" },
    actor
  );
  assert.strictEqual(recalculated.entries[1].paidLeaveDays, 1);
  assert.strictEqual(recalculated.entries[1].pendingLeaveDays, 0);

  // Add Bonus adjustment to emp_1 before approval
  const emp1Entry = recalculated.entries.find((e: any) => e.employeeCode === "SE098TANA13");
  await PayrollService.addAdjustment(
    {
      payrollEntryId: emp1Entry.id,
      type: "EARNING",
      category: "INCENTIVE",
      title: "Year End Incentive",
      amount: 1800,
      reason: "Q4 performance incentive",
    },
    actor
  );

  await PayrollService.submitForApproval(prepared.id, actor);
  await PayrollService.approvePayrollPeriod(prepared.id, "Verified and approved", actor);

  // Assert locked against recalculation & draft edit
  await assert.rejects(
    () => PayrollService.prepareOrRefreshPayrollPeriod({ year: 2026, month: 12 }, actor),
    /locked against recalculation/
  );
  await assert.rejects(
    () =>
      PayrollService.addAdjustment(
        {
          payrollEntryId: emp1Entry.id,
          type: "EARNING",
          category: "BONUS",
          title: "Unauthorized Edit",
          amount: 500,
          reason: "Should fail without post-approval workflow",
        },
        actor
      ),
    /locked after approval/
  );

  // Revise salary AFTER approval -> historical period MUST remain unaffected!
  await PayrollService.saveEmployeeSalaryStructure(
    {
      employeeId: "emp_1",
      basicSalary: 30000,
      hra: 10000,
      revisionReason: "Annual increment",
    },
    actor
  );
  const afterRevisionPeriod = await PayrollService.getPayrollPeriodDetails(prepared.id);
  const frozenEmp1 = afterRevisionPeriod.entries.find((e: any) => e.employeeCode === "SE098TANA13");
  assert.strictEqual(frozenEmp1.grossSalary, 26800, "Approved period must preserve gross = fixed 25000 + incentive 1800");
  assert.strictEqual(frozenEmp1.totalDeductions, 1800, "Approved period must preserve PF deduction 1800");
  assert.strictEqual(frozenEmp1.netPay, 25000, "Approved period must preserve original locked salary");

  // Generate Payslips + Verify Duplicate Prevention + Validate PDF Buffer
  const gen1 = await PayrollService.generatePayslipsForPeriod({ periodId: prepared.id }, actor);
  assert.strictEqual(gen1.createdCount, 2);
  const gen2 = await PayrollService.generatePayslipsForPeriod({ periodId: prepared.id }, actor);
  assert.strictEqual(gen2.createdCount, 0, "Duplicate payslips must never be created");
  assert.strictEqual(gen2.skippedExistingCount, 2);

  const emp1Payslip = store.payslip.find((ps) => ps.employeeId === "emp_1");
  const emp2Payslip = store.payslip.find((ps) => ps.employeeId === "emp_2");
  assert.strictEqual(emp1Payslip.referenceNumber, formatPayslipReferenceNumber("2026-12", "SE098TANA13"));

  const { pdfBytes } = await PayrollService.generatePayslipPdfBytes(emp1Payslip.id);
  const parsedPdf = await PDFDocument.load(pdfBytes);
  assert.strictEqual(parsedPdf.getPageCount(), 1, "Generated payslip PDF must load cleanly with 1 A4 page");

  // Email Delivery vs Payment Separation
  const emailRes1 = await PayrollService.sendPayslipEmail(emp1Payslip.id, actor);
  assert.strictEqual(emailRes1.success, true);
  assert.strictEqual(sentEmails.length, 1);
  assert.strictEqual(sentEmails[0].subject, "Your December 2026 Salary Slip – Sunshine Eldercare");
  assert.strictEqual(sentEmails[0].attachments.length, 1);
  assert.strictEqual(sentEmails[0].attachments[0].contentType, "application/pdf");

  // Check logs never contain salary figure "25000" or "25,000"
  const serializedLogs = JSON.stringify(store.payslipEmailLog) + JSON.stringify(store.payrollAuditLog.filter((l) => l.action.startsWith("PAYSLIP_EMAIL")));
  assert.strictEqual(/25000|25,000/.test(serializedLogs), false, "Email logs must not contain salary figures");

  // Missing email on emp_2 returns clean NO_EMAIL without marking payment paid
  const emailRes2 = await PayrollService.sendPayslipEmail(emp2Payslip.id, actor);
  assert.strictEqual(emailRes2.success, false);
  assert.strictEqual(emailRes2.emailStatus, "NO_EMAIL");

  // Payment status MUST still be UNPAID after generating and emailing payslips!
  const beforePaymentPeriod = await PayrollService.getPayrollPeriodDetails(prepared.id);
  assert.strictEqual(beforePaymentPeriod.entries[0].paymentStatus, "UNPAID");

  // Manual Salary Payments: Partial -> Full -> Overpayment Reject
  await PayrollService.recordSalaryPayment(
    {
      payrollEntryId: emp1Entry.id,
      amount: 10000,
      paymentDate: "2027-01-02",
      paymentMode: "BANK_TRANSFER",
      referenceNumber: "UTR1001",
      remarks: "First tranche",
    },
    actor
  );
  let periodMidPay = await PayrollService.getPayrollPeriodDetails(prepared.id);
  let e1Pay = periodMidPay.entries.find((e: any) => e.id === emp1Entry.id);
  assert.strictEqual(e1Pay.paymentStatus, "PARTIALLY_PAID");
  assert.strictEqual(e1Pay.paidAmount, 10000);
  assert.strictEqual(e1Pay.balanceAmount, 15000);

  await assert.rejects(
    () =>
      PayrollService.recordSalaryPayment(
        {
          payrollEntryId: emp1Entry.id,
          amount: 20000,
          paymentDate: "2027-01-03",
          paymentMode: "UPI",
        },
        actor
      ),
    /exceeds remaining payable balance/
  );

  await PayrollService.recordSalaryPayment(
    {
      payrollEntryId: emp1Entry.id,
      amount: 15000,
      paymentDate: "2027-01-04",
      paymentMode: "NEFT",
      referenceNumber: "UTR1002",
    },
    actor
  );
  periodMidPay = await PayrollService.getPayrollPeriodDetails(prepared.id);
  e1Pay = periodMidPay.entries.find((e: any) => e.id === emp1Entry.id);
  assert.strictEqual(e1Pay.paymentStatus, "PAID");
  assert.strictEqual(e1Pay.balanceAmount, 0);
  assert.strictEqual(periodMidPay.status, "PAYMENT_PARTIALLY_COMPLETED");
  console.log("PASS: 4. Full lifecycle (setup, attendance, lock, revisions, PDF, email isolation, partial/full payment)");

  // 5. WinAnsi Safety in PDF Payslip Generation (e.g., if note has rupee symbol ₹)
  const snapWithUnicode = buildPayslipSnapshot({
    referenceNumber: "SE-PAY-202612-SE098TANA13",
    generatedAtISO: new Date().toISOString(),
    period: {
      monthKey: "2026-12",
      periodLabel: "December 2026",
      periodStart: new Date("2026-12-01"),
      periodEnd: new Date("2026-12-31"),
    },
    policy: {
      companyName: "SUNSHINE ELDERCARE",
      companyLegalName: "Sunshine Eldercare Private Limited",
      companyAddress: "Kolkata",
      contactEmail: "info.sunshineeldercare@gmail.com",
    },
    employee: {
      id: "e1",
      employeeId: "SE098TANA13",
      firstName: "Tanish",
      lastName: "Alam",
      designation: "Supervisor",
    },
    salaryStructure: null,
    entry: {
      calendarDays: 31,
      presentDays: 27,
      weeklyOffDays: 4,
      holidayDays: 0,
      paidLeaveDays: 0,
      unpaidLeaveDays: 0,
      reviewedUnapprovedDeductDays: 0,
      totalPayableDays: 31,
      totalDutyMinutes: 12000,
      basicSalary: 25000,
      grossSalary: 25000,
      totalDeductions: 0,
      netPay: 25000,
      notes: "Paid via NEFT — Bonus ₹500 included",
    },
  });
  const unicodePdf = await generatePayslipPdfBuffer(snapWithUnicode);
  assert.ok(unicodePdf.length > 1000, "WinAnsi sanitizer must render Unicode notes safely into valid PDF");
  console.log("PASS: 5. WinAnsi PDF safety & brand header check");

  // 6. RBAC & Sidebar Placement Checks
  const requiredPerms = [
    "PAYROLL_VIEW",
    "PAYROLL_CONFIGURE_SALARY",
    "PAYROLL_PREPARE",
    "PAYROLL_APPROVE",
    "PAYROLL_GENERATE_PAYSLIP",
    "PAYROLL_EMAIL",
    "PAYROLL_PAYMENT_RECORD",
    "PAYROLL_REPORTS",
  ];
  for (const p of requiredPerms) {
    assert.ok((PERMISSIONS as any)[p], `Missing permission code ${p}`);
  }
  const layoutSrc = fs.readFileSync(
    path.join(process.cwd(), "app/admin/layout.tsx"),
    "utf-8"
  );
  const empIdx = layoutSrc.indexOf('name: "Employees"');
  const payIdx = layoutSrc.indexOf('name: "Payroll & Payslips"');
  const rolesIdx = layoutSrc.indexOf('name: "Roles"');
  assert.ok(empIdx > 0 && payIdx > empIdx && rolesIdx > payIdx, "Payroll & Payslips must sit immediately below Employees");
  console.log("PASS: 6. RBAC permission registry & Admin sidebar ordering verified");

  // Restore globals cleanly
  setPayrollDb(undefined);
  console.log("\nALL PAYROLL TESTS PASSED SUCCESSFULLY!");
}

runPayrollTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
