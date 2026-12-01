import assert from "node:assert";
import {
  EmployeeIdentityService,
  RESERVED_EMPLOYEE_NUMBER_SET,
  FIRST_ALLOCATABLE_EMPLOYEE_NUMBER,
} from "../../lib/services/employee-identity";
import { MemberIdentityService } from "../../lib/services/member-identity";
import { createEmployeeCore, regenerateEmployeeIdCore } from "../../app/actions/employee";

console.log("================================================================");
console.log("Sunshine Eldercare — Employee ID Generation & Migration Test Suite");
console.log("================================================================");

// ============================================================================
// TEST 1: Canonical Name-Code Rule (First 3 First Name + First 1 Surname)
// ============================================================================
console.log("\n[TEST 1] Mandatory Name-Code & DOB Suffix Examples");
{
  assert.strictEqual(EmployeeIdentityService.extractNameCode("Tanish", "Alam"), "TANA");
  assert.strictEqual(EmployeeIdentityService.extractNameCode("Sagnik", "Kar"), "SAGK");
  assert.strictEqual(EmployeeIdentityService.extractNameCode("Maxi", "Kumar"), "MAXK");
  assert.strictEqual(EmployeeIdentityService.extractNameCode("RAJA", "KAR"), "RAJK");

  assert.strictEqual(
    EmployeeIdentityService.buildEmployeeId(98, "Tanish", "Alam", "2006-01-13"),
    "SE098TANA13"
  );
  assert.strictEqual(
    EmployeeIdentityService.buildEmployeeId(99, "Sagnik", "Kar", new Date("2006-02-20T00:00:00.000Z")),
    "SE099SAGK20"
  );
  assert.strictEqual(
    `SE${EmployeeIdentityService.formatEmployeeNumber(100)}${EmployeeIdentityService.extractNameCode("Maxi", "Kumar")}24`,
    "SE100MAXK24"
  );
  assert.strictEqual(
    EmployeeIdentityService.buildEmployeeId(101, "RAJA", "KAR", new Date("1968-04-01T00:00:00.000Z")),
    "SE101RAJK01"
  );

  console.log("  ✓ Verified SE098TANA13, SE099SAGK20, SE100MAXK24, SE101RAJK01");
}

// ============================================================================
// TEST 2: Format Invariant & Validation
// ============================================================================
console.log("\n[TEST 2] Format Invariant: SE + 3-digit + 4-letter + 2-digit DOB day");
{
  const validIds = ["SE098TANA13", "SE099SAGK20", "SE100MAXK24", "SE101RAJK01", "SE102ANAR05"];
  for (const id of validIds) {
    assert.match(id, /^SE\d{3,}[A-Z]{4}\d{2}$/);
    assert.strictEqual(EmployeeIdentityService.isValidEmployeeId(id), true, `${id} must be valid`);
    assert.strictEqual(id.includes("/"), false);
    assert.strictEqual(id.includes("-"), false);
    assert.strictEqual(id.includes(" "), false);
  }

  // Reject old format, missing day, invalid day 00/32
  assert.strictEqual(EmployeeIdentityService.isValidEmployeeId("SEC185TAAM"), false);
  assert.strictEqual(EmployeeIdentityService.isValidEmployeeId("SE101RAJK00"), false);
  assert.strictEqual(EmployeeIdentityService.isValidEmployeeId("SE101RAJK32"), false);

  // Reserved set check
  assert.strictEqual(RESERVED_EMPLOYEE_NUMBER_SET.has(98), true);
  assert.strictEqual(RESERVED_EMPLOYEE_NUMBER_SET.has(99), true);
  assert.strictEqual(RESERVED_EMPLOYEE_NUMBER_SET.has(100), true);
  assert.strictEqual(FIRST_ALLOCATABLE_EMPLOYEE_NUMBER, 101);

  console.log("  ✓ Canonical regex, day bounds, and reserved number invariants verified");
}

// ============================================================================
// TEST 3: Salutation Stripping, Short Names, and Missing DOB Guard
// ============================================================================
console.log("\n[TEST 3] Salutation Stripping, Short Names & Strict DOB Enforcement");
{
  const salutations = [
    "Dr.", "Dr", "Mr.", "Mr", "Mrs.", "Mrs", "Ms.", "Ms",
    "Prof.", "Prof", "Col.", "Col", "Lt.", "Lt", "Brig.", "Brig",
    "Capt.", "Capt", "Grp Cpt", "Wg Cdr", "Major", "Gen",
  ];

  for (const title of salutations) {
    assert.strictEqual(EmployeeIdentityService.extractNameCode(`${title} Tanish`, "Alam"), "TANA");
    assert.strictEqual(EmployeeIdentityService.extractNameCode(`${title} Raja`, "Kar"), "RAJK");
  }

  // Short names padded safely with X
  assert.strictEqual(EmployeeIdentityService.extractNameCode("A", "B"), "AXXB");
  assert.strictEqual(EmployeeIdentityService.extractNameCode("Al", "K"), "ALXK");
  assert.strictEqual(EmployeeIdentityService.extractNameCode("  T-a_n i.s#h  ", "  A!l@a$m  "), "TANA");

  // Missing DOB must throw (never silently fall back to joining date)
  assert.throws(() => EmployeeIdentityService.extractDobDay("" as any));
  assert.throws(() => EmployeeIdentityService.extractDobDay(null as any));

  console.log("  ✓ Salutations stripped, short names padded safely, missing DOB rejected");
}

// ============================================================================
// TEST 4: Allocation Starting at 101 -> 102 -> 103 & Reserved Number Protection
// ============================================================================
console.log("\n[TEST 4] Sequential Allocation (101 -> 102 -> 103) & Collision Safety");
async function testAllocationAndConcurrency() {
  let seqCurrent = 101; // Raja Kar holds 101
  const existingEmployees = new Map<string, any>([
    ["emp_tanish", { id: "emp_tanish", employeeId: "SE098TANA13", email: "tanish.1301me@gmail.com" }],
    ["emp_sagnik", { id: "emp_sagnik", employeeId: "SE099SAGK20", email: "sagnikspy2006@gmail.com" }],
    ["emp_maxi", { id: "emp_maxi", employeeId: "SE100MAXK24", email: "tanishalam1@gmail.com" }],
    ["emp_raja", { id: "emp_raja", employeeId: "SE101RAJK01", email: "rajakar973@gmail.com" }],
  ]);

  const auditLogs: any[] = [];
  let seqLock = Promise.resolve();

  const mockDb: any = {
    $transaction: async (cb: any) => {
      // Serialize transactions like PostgreSQL row-level lock on EMP_SEQ
      const prev = seqLock;
      let release!: () => void;
      seqLock = new Promise<void>((r) => {
        release = r;
      });
      await prev;
      try {
        return await cb(mockDb);
      } finally {
        release();
      }
    },
    employeeSequence: {
      upsert: async ({ create, update }: any) => {
        if (seqCurrent === 0) {
          seqCurrent = create.current;
        } else {
          seqCurrent += update.current.increment;
        }
        return { id: "EMP_SEQ", current: seqCurrent };
      },
      update: async ({ data }: any) => {
        seqCurrent = data.current;
        return { id: "EMP_SEQ", current: seqCurrent };
      },
    },
    employee: {
      findFirst: async ({ where }: any) => {
        for (const emp of existingEmployees.values()) {
          if (where?.email?.equals && emp.email.toLowerCase() === where.email.equals.toLowerCase()) {
            return emp;
          }
          if (where?.OR) {
            for (const cond of where.OR) {
              if (cond.employeeId && typeof cond.employeeId === "string" && emp.employeeId === cond.employeeId) {
                return emp;
              }
              if (cond.employeeId?.startsWith && emp.employeeId.startsWith(cond.employeeId.startsWith)) {
                return emp;
              }
            }
          }
        }
        return null;
      },
      findUnique: async ({ where }: any) => {
        for (const emp of existingEmployees.values()) {
          if (where?.id && emp.id === where.id) return emp;
          if (where?.employeeId && emp.employeeId === where.employeeId) return emp;
        }
        return null;
      },
      create: async ({ data }: any) => {
        const id = `emp_${existingEmployees.size + 1}`;
        const rec = { id, ...data };
        existingEmployees.set(id, rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const current = existingEmployees.get(where.id);
        const updated = { ...current, ...data };
        existingEmployees.set(where.id, updated);
        return updated;
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        auditLogs.push(data);
        return data;
      },
    },
  };

  // Next new employee after Raja Kar (101) MUST receive 102
  const emp102Res = await createEmployeeCore(
    {
      firstName: "Anita",
      lastName: "Sen",
      designation: "Nurse",
      contactNumber: "9830111222",
      email: "anita.sen@example.com",
      dateOfBirth: "1985-07-09",
      status: "ACTIVE",
    },
    "admin_1",
    mockDb
  );
  assert.strictEqual(emp102Res.success, true);
  assert.strictEqual(emp102Res.employee.employeeId, "SE102ANIS09");

  // Concurrent employee creations produce 103, 104, 105 with zero duplicates
  const concurrentResults = await Promise.all([
    createEmployeeCore(
      {
        firstName: "Bimal",
        lastName: "Das",
        designation: "Caregiver",
        contactNumber: "9830111223",
        email: "bimal.das@example.com",
        dateOfBirth: "1990-03-14",
        status: "ACTIVE",
      },
      "admin_1",
      mockDb
    ),
    createEmployeeCore(
      {
        firstName: "Chitra",
        lastName: "Roy",
        designation: "Caregiver",
        contactNumber: "9830111224",
        email: "chitra.roy@example.com",
        dateOfBirth: "1992-11-28",
        status: "ACTIVE",
      },
      "admin_1",
      mockDb
    ),
    createEmployeeCore(
      {
        firstName: "Deepak",
        lastName: "Bose",
        designation: "Attendant",
        contactNumber: "9830111225",
        email: "deepak.bose@example.com",
        dateOfBirth: "1988-06-05",
        status: "ACTIVE",
      },
      "admin_1",
      mockDb
    ),
  ]);

  const concurrentIds = concurrentResults.map((r) => {
    assert.strictEqual(r.success, true);
    return r.employee.employeeId;
  });
  assert.deepStrictEqual(concurrentIds, ["SE103BIMD14", "SE104CHIR28", "SE105DEEB05"]);
  assert.strictEqual(new Set(concurrentIds).size, 3);

  // Reserved number protection: if EMP_SEQ were ever below 101 (e.g. 98), allocator skips straight to 101+
  let lowSeq = 98;
  const mockLowSeqClient: any = {
    employeeSequence: {
      upsert: async () => {
        lowSeq += 1;
        return { id: "EMP_SEQ", current: lowSeq };
      },
      update: async ({ data }: any) => {
        lowSeq = data.current;
        return { id: "EMP_SEQ", current: lowSeq };
      },
    },
    employee: {
      findFirst: async () => null,
    },
  };
  const guardedId = await EmployeeIdentityService.generateEmployeeId("Raja", "Kar", "1968-04-01", mockLowSeqClient);
  assert.strictEqual(guardedId, "SE101RAJK01", "Reserved numbers 098/099/100 must never be allocated");

  console.log("  ✓ Sequential allocation (102, 103, 104, 105), concurrency safety, and reserved-number guard verified");
}

// ============================================================================
// TEST 5: Controlled ID Regeneration Preserves Allocated Number & References
// ============================================================================
console.log("\n[TEST 5] Controlled ID Regeneration Preserves Number & References");
async function testControlledRegeneration() {
  const empRecord: any = {
    id: "emp_raja",
    employeeId: "SE101RAJK01",
    firstName: "Raja",
    lastName: "Sen", // Name corrected without allocating new number
    dateOfBirth: new Date("1968-04-15T00:00:00.000Z"),
  };
  const invitations = [{ id: "inv_1", employeeId: "SE101RAJK01" }];
  const audits: any[] = [];
  let seqTouched = false;

  const mockDb: any = {
    $transaction: async (cb: any) => cb(mockDb),
    employeeSequence: {
      upsert: async () => {
        seqTouched = true;
        throw new Error("EMP_SEQ must not be touched during controlled regeneration");
      },
    },
    employee: {
      findUnique: async () => empRecord,
      findFirst: async () => null,
      update: async ({ data }: any) => {
        Object.assign(empRecord, data);
        return empRecord;
      },
    },
    adminInvitation: {
      updateMany: async ({ where, data }: any) => {
        for (const inv of invitations) {
          if (inv.employeeId === where.employeeId) inv.employeeId = data.employeeId;
        }
        return { count: 1 };
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        audits.push(data);
        return data;
      },
    },
  };

  const regenRes = await regenerateEmployeeIdCore("emp_raja", "admin_1", mockDb);
  assert.strictEqual(regenRes.success, true);
  assert.strictEqual(regenRes.employee.employeeId, "SE101RAJS15");
  assert.strictEqual(invitations[0].employeeId, "SE101RAJS15");
  assert.strictEqual(seqTouched, false, "EMP_SEQ must not advance during controlled ID regeneration");
  assert.strictEqual(audits[0].action, "EMPLOYEE_ID_REGENERATED");

  console.log("  ✓ Controlled regeneration kept number 101 and updated references without advancing EMP_SEQ");
}

// ============================================================================
// TEST 6: Strict Independence from Member ID System
// ============================================================================
console.log("\n[TEST 6] Employee ID System Remains Independent of Member ID System");
async function testIndependence() {
  let memberSeq = 1016;
  let employeeSeq = 101;

  const mockClient = {
    memberSequence: {
      upsert: async () => {
        memberSeq += 1;
        return { id: "MEMBER_SEQ", current: memberSeq };
      },
    },
    employeeSequence: {
      upsert: async () => {
        employeeSeq += 1;
        return { id: "EMP_SEQ", current: employeeSeq };
      },
    },
    employee: {
      findFirst: async () => null,
      findUnique: async () => null,
    },
  };

  const empId = await EmployeeIdentityService.generateEmployeeId("Anita", "Sen", "1985-07-09", mockClient);
  assert.strictEqual(empId, "SE102ANIS09");
  assert.strictEqual(memberSeq, 1016, "Member sequence must NOT be touched by Employee ID generation");

  const memId = await MemberIdentityService.generateMemberId("Anita", "Sen", "S", mockClient);
  assert.strictEqual(memId, "SECS1017ANEN");
  assert.strictEqual(employeeSeq, 102, "Employee sequence must NOT be touched by Member ID generation");

  assert.match(empId, /^SE\d{3,}[A-Z]{4}\d{2}$/);
  assert.match(memId, /^SEC[SD]\d+[A-Z]{4}$/);

  console.log("  ✓ Employee and Member namespaces and sequences are strictly isolated");
}

async function runAll() {
  await testAllocationAndConcurrency();
  await testControlledRegeneration();
  await testIndependence();
  console.log("\n================================================================");
  console.log("ALL EMPLOYEE ID GENERATION & MIGRATION TESTS PASSED (100%)");
  console.log("================================================================\n");
}

runAll().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
