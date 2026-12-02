import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  parseCalendarDateKey,
  parseCalendarDateToUTC,
  toCalendarDateInputValue,
  formatCalendarDate,
} from "../../lib/utils/calendar-date";
import { buildPayslipSnapshot } from "../../lib/services/payroll/snapshot";
import { generatePayslipPdfBuffer } from "../../lib/services/payroll/payslip-pdf";
import { formatShortDate } from "../../components/admin/payroll/formatters";
import { createEmployeeCore, updateEmployeeCore } from "../../app/actions/employee";

async function runCalendarDateTests() {
  console.log("================================================================");
  console.log("Sunshine Eldercare — Calendar Joining Date & Timezone Test Suite");
  console.log("================================================================\n");

  // 1. Canonical 2026-11-01 / 01/11/2026 must NEVER shift to 2026-10-31
  const nov1Date = parseCalendarDateToUTC("2026-11-01")!;
  assert.ok(nov1Date);
  assert.strictEqual(nov1Date.toISOString(), "2026-11-01T00:00:00.000Z");
  assert.strictEqual(toCalendarDateInputValue(nov1Date), "2026-11-01");
  assert.strictEqual(formatCalendarDate(nov1Date, "slash"), "01/11/2026");
  assert.strictEqual(formatCalendarDate(nov1Date, "short"), "01 Nov 2026");
  assert.strictEqual(formatShortDate(nov1Date), "01 Nov 2026");

  // DD/MM/YYYY parsing
  assert.strictEqual(parseCalendarDateKey("01/11/2026"), "2026-11-01");
  assert.strictEqual(parseCalendarDateToUTC("01/11/2026")!.toISOString(), "2026-11-01T00:00:00.000Z");

  // Legacy IST-midnight UTC artifact ("2026-10-31T18:30:00.000Z") heals to 2026-11-01
  const legacyArtifact = "2026-10-31T18:30:00.000Z";
  assert.strictEqual(parseCalendarDateKey(legacyArtifact), "2026-11-01");
  assert.strictEqual(toCalendarDateInputValue(legacyArtifact), "2026-11-01");
  assert.strictEqual(formatCalendarDate(legacyArtifact, "slash"), "01/11/2026");
  assert.strictEqual(formatCalendarDate(legacyArtifact, "short"), "01 Nov 2026");
  assert.strictEqual(formatShortDate(legacyArtifact), "01 Nov 2026");
  console.log("PASS: 1. 01/11/2026 stays 01/11/2026 & legacy T18:30:00.000Z timestamps heal cleanly");

  // 2. Month-end and year-end boundary dates
  const boundaryCases: Array<[string, string, string]> = [
    ["2026-01-31", "31/01/2026", "31 Jan 2026"],
    ["2026-02-28", "28/02/2026", "28 Feb 2026"],
    ["2024-02-29", "29/02/2024", "29 Feb 2024"],
    ["2026-10-31", "31/10/2026", "31 Oct 2026"],
    ["2026-12-31", "31/12/2026", "31 Dec 2026"],
    ["2027-01-01", "01/01/2027", "01 Jan 2027"],
  ];

  for (const [ymd, slash, short] of boundaryCases) {
    const parsed = parseCalendarDateToUTC(ymd)!;
    assert.strictEqual(parsed.toISOString(), `${ymd}T00:00:00.000Z`);
    assert.strictEqual(toCalendarDateInputValue(parsed), ymd);
    assert.strictEqual(formatCalendarDate(parsed, "slash"), slash);
    assert.strictEqual(formatCalendarDate(parsed, "short"), short);

    // Simulated legacy IST midnight write for that calendar day
    const istArtifact = new Date(parsed.getTime() - (5 * 60 + 30) * 60 * 1000).toISOString();
    assert.strictEqual(parseCalendarDateKey(istArtifact), ymd);
    assert.strictEqual(formatCalendarDate(istArtifact, "slash"), slash);
  }

  // Invalid Gregorian dates rejected
  assert.strictEqual(parseCalendarDateKey("2026-02-30"), null);
  assert.strictEqual(parseCalendarDateKey("2026-04-31"), null);
  assert.strictEqual(parseCalendarDateKey("2026-13-01"), null);
  console.log("PASS: 2. Month-end, leap-year, year-end, & invalid calendar date boundaries verified");

  // 3. Employee Joining Date flow into Payroll snapshot & PDF generation
  const snapshot = buildPayslipSnapshot({
    referenceNumber: "SE-PAY-202612-SE098TANA13",
    generatedAtISO: "2026-12-01T10:00:00.000Z",
    period: {
      monthKey: "2026-12",
      periodLabel: "December 2026",
      periodStart: new Date("2026-12-01T00:00:00.000Z"),
      periodEnd: new Date("2026-12-31T23:59:59.000Z"),
    },
    policy: {
      companyName: "SUNSHINE ELDERCARE",
      companyLegalName: "Sunshine Eldercare Private Limited",
      companyAddress: "1/67 Naktala, N.S.C Bose Road, Kolkata - 700047, West Bengal, India",
      contactEmail: "info.sunshineeldercare@gmail.com",
    },
    employee: {
      id: "emp_tanish",
      employeeId: "SE098TANA13",
      firstName: "Tanish",
      lastName: "Alam",
      designation: "ZC",
      joiningDate: new Date("2026-11-01T00:00:00.000Z"),
    },
    salaryStructure: {
      department: "Operations",
      paymentPreference: "BANK_TRANSFER",
    },
    entry: {
      basicSalary: 15000,
      hra: 0,
      conveyanceAllowance: 10000,
      medicalAllowance: 0,
      specialAllowance: 0,
      otherAllowance: 0,
      grossSalary: 25000,
      totalDeductions: 0,
      netPay: 25000,
      totalCalendarDays: 31,
      payableDays: 31,
      presentDays: 20,
      paidLeaveDays: 0,
      holidayDays: 0,
      weeklyOffDays: 4,
      unapprovedLeaveDays: 0,
    },
    adjustments: [],
  });

  assert.strictEqual(snapshot.employee.dateOfJoiningISO, "2026-11-01T00:00:00.000Z");
  assert.strictEqual(
    snapshot.company.address,
    "1/67 Naktala, N.S.C Bose Road, Kolkata - 700047, West Bengal, India"
  );
  const pdfBytes = await generatePayslipPdfBuffer(snapshot);
  assert.ok(pdfBytes.byteLength > 1000);
  console.log("PASS: 3. Payroll snapshot & PDF preserve 2026-11-01 canonical Date of Joining");

  // 4. Verify source actions/UI no longer convert joiningDate with +05:30 shift or dead-end delete block
  const empActionsSrc = fs.readFileSync(path.join(process.cwd(), "app/actions/employee.ts"), "utf-8");
  const payrollActionsSrc = fs.readFileSync(path.join(process.cwd(), "app/actions/payroll.ts"), "utf-8");
  const lifecycleModalSrc = fs.readFileSync(
    path.join(process.cwd(), "components/admin/member-lifecycle-actions.tsx"),
    "utf-8"
  );

  assert.ok(!empActionsSrc.includes("T00:00:00.000+05:30"), "employee actions must use parseCalendarDateToUTC");
  assert.ok(!payrollActionsSrc.includes("T00:00:00.000+05:30"), "payroll actions must use parseCalendarDateToUTC");
  assert.ok(
    !lifecycleModalSrc.includes("Permanent Deletion Blocked"),
    "Delete Member modal must never show dead-end Permanent Deletion Blocked message"
  );
  console.log("PASS: 4. Source safeguards for calendar date parsing & non-blocking member deletion UI verified");

  // 5. Full Employee Create -> Reload -> Edit -> Reopen round-trip across 01 Nov 2026, 31 Dec 2026, 01 Jan 2027
  const employeesStore: any[] = [];
  const auditStore: any[] = [];
  let empSeqNum = 120;
  const mockEmpDb: any = {
    $transaction: async (fn: any) => fn(mockEmpDb),
    auditLog: {
      create: async ({ data }: any) => {
        auditStore.push(data);
        return data;
      },
    },
    employeeSequence: {
      findUnique: async () => ({ id: "EMP_SEQ", current: empSeqNum }),
      create: async ({ data }: any) => data,
      upsert: async () => {
        empSeqNum += 1;
        return { id: "EMP_SEQ", current: empSeqNum };
      },
      update: async ({ data }: any) => {
        if (typeof data?.current?.increment === "number") {
          empSeqNum += data.current.increment;
        } else if (typeof data?.current === "number") {
          empSeqNum = data.current;
        }
        return { id: "EMP_SEQ", current: empSeqNum };
      },
    },
    employee: {
      findFirst: async ({ where }: any) => {
        if (where?.email?.equals) {
          return (
            employeesStore.find(
              (e) => e.email?.toLowerCase() === where.email.equals.toLowerCase() && (!where.id?.not || e.id !== where.id.not)
            ) || null
          );
        }
        return null;
      },
      findUnique: async ({ where }: any) => {
        if (where?.id) return employeesStore.find((e) => e.id === where.id) || null;
        if (where?.employeeId) return employeesStore.find((e) => e.employeeId === where.employeeId) || null;
        return null;
      },
      create: async ({ data }: any) => {
        const created = { id: `emp_${employeesStore.length + 1}`, ...data };
        employeesStore.push(created);
        return created;
      },
      update: async ({ where, data }: any) => {
        const idx = employeesStore.findIndex((e) => e.id === where.id);
        employeesStore[idx] = { ...employeesStore[idx], ...data };
        return employeesStore[idx];
      },
    },
  };

  const createdEmpRes = await createEmployeeCore(
    {
      firstName: "Asha",
      lastName: "Sen",
      designation: "Care Coordinator",
      contactNumber: "9876543210",
      email: "asha.sen@example.com",
      dateOfBirth: "1990-05-15",
      joiningDate: "2026-11-01",
      status: "ACTIVE",
    },
    "admin_001",
    mockEmpDb
  );
  assert.strictEqual(createdEmpRes.success, true);
  assert.strictEqual(createdEmpRes.employee.joiningDate.toISOString(), "2026-11-01T00:00:00.000Z");

  // Simulate page reload + reopen in Edit modal & Table
  const reloadedNov1 = await mockEmpDb.employee.findUnique({ where: { id: createdEmpRes.employee.id } });
  assert.strictEqual(toCalendarDateInputValue(reloadedNov1.joiningDate), "2026-11-01");
  assert.strictEqual(formatCalendarDate(reloadedNov1.joiningDate, "short"), "01 Nov 2026");

  // Edit to 31 December 2026, save, reload & verify
  const editDec31 = await updateEmployeeCore(
    reloadedNov1.id,
    { joiningDate: "2026-12-31" },
    "admin_001",
    mockEmpDb
  );
  assert.strictEqual(editDec31.success, true);
  const reloadedDec31 = await mockEmpDb.employee.findUnique({ where: { id: reloadedNov1.id } });
  assert.strictEqual(reloadedDec31.joiningDate.toISOString(), "2026-12-31T00:00:00.000Z");
  assert.strictEqual(toCalendarDateInputValue(reloadedDec31.joiningDate), "2026-12-31");
  assert.strictEqual(formatCalendarDate(reloadedDec31.joiningDate, "short"), "31 Dec 2026");

  // Edit to 01 January 2027, save, reload & verify
  const editJan1 = await updateEmployeeCore(
    reloadedNov1.id,
    { joiningDate: "2027-01-01" },
    "admin_001",
    mockEmpDb
  );
  assert.strictEqual(editJan1.success, true);
  const reloadedJan1 = await mockEmpDb.employee.findUnique({ where: { id: reloadedNov1.id } });
  assert.strictEqual(reloadedJan1.joiningDate.toISOString(), "2027-01-01T00:00:00.000Z");
  assert.strictEqual(toCalendarDateInputValue(reloadedJan1.joiningDate), "2027-01-01");
  assert.strictEqual(formatCalendarDate(reloadedJan1.joiningDate, "slash"), "01/01/2027");
  assert.strictEqual(formatShortDate(reloadedJan1.joiningDate), "01 Jan 2027");
  console.log("PASS: 5. End-to-end employee create/edit/reload round-trip verified for 2026-11-01, 2026-12-31, & 2027-01-01");

  console.log("\nALL CALENDAR DATE & MEMBER DELETION WORKFLOW CHECKS PASSED!");
}

runCalendarDateTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
