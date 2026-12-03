import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_SALUTATION_FALLBACK,
  formatFullNameWithSalutation,
  normalizeSalutation,
} from "../../lib/utils/salutation";
import {
  formatVisitParticipantNames,
  unifyCoupleScheduleVisits,
  type GroupableScheduleVisit,
} from "../../lib/services/visit-schedule-presentation";

// Load .env.local if present so read-only live DB integrity checks can execute
for (const envFile of [".env.local", ".env"]) {
  const full = path.join(process.cwd(), envFile);
  if (fs.existsSync(full)) {
    const raw = fs.readFileSync(full, "utf8");
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx > 0) {
        const k = trimmed.slice(0, idx).trim();
        const v = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
        if (!process.env[k]) process.env[k] = v;
      }
    }
  }
}

console.log("================================================================");
console.log("Running Sunshine Eldercare — Visit Schedule Improvements Tests");
console.log("================================================================");

async function runTests() {
  // 1. Consistent Salutations without Gender Inference
  console.log("\n--- 1. Testing Salutation Normalization & Gender-Neutral Fallback ---");
  assert.strictEqual(normalizeSalutation("Mrs"), "Mrs.");
  assert.strictEqual(normalizeSalutation("Mr"), "Mr.");
  assert.strictEqual(normalizeSalutation("Dr"), "Dr.");
  assert.strictEqual(normalizeSalutation("Mrs."), "Mrs.");
  assert.strictEqual(normalizeSalutation("Wg Cdr"), "Wg Cdr");
  assert.strictEqual(
    normalizeSalutation(null),
    DEFAULT_SALUTATION_FALLBACK,
    "Missing salutation must use consistent fallback without inferring gender"
  );

  // Strip duplicate leading salutation tokens from legacy Elder rows
  assert.strictEqual(
    formatFullNameWithSalutation({
      salutation: "Mrs",
      firstName: "Mrs KETAKI",
      lastName: "MUKHERJEE",
    }),
    "Mrs. KETAKI MUKHERJEE"
  );
  assert.strictEqual(
    formatFullNameWithSalutation({
      salutation: null,
      firstName: "Sushila",
      lastName: "Sen",
    }),
    "Mr./Ms. Sushila Sen",
    "Must NEVER infer Mrs./Mr. from first name when no salutation is stored"
  );
  console.log("  ✓ PASS: Stored salutations preserved cleanly; missing salutation uses neutral fallback without gender guessing.");

  // 2. Complete Full Names (Zero Truncation) + Recurring & Ad-hoc Formatting Parity
  console.log("\n--- 2. Testing Full Name Display & UI Non-Truncation Safeguards ---");
  const ketaki = formatVisitParticipantNames({
    profileSalutation: "Mrs",
    profileFirstName: "KETAKI",
    profileLastName: "MUKHERJEE",
    spouseSalutation: "Mr",
    spouseFirstName: "GOUTAM",
    spouseLastName: "MUKHERJI",
    elderFirstName: "Mrs",
    elderLastName: "KETAKI MUKHERJEE",
    elderRelationship: "Self",
    variantType: "COUPLE",
  });
  assert.strictEqual(ketaki.isCoupleVisit, true);
  assert.strictEqual(ketaki.primaryDisplayName, "Mrs. KETAKI MUKHERJEE");
  assert.strictEqual(ketaki.spouseDisplayName, "Mr. GOUTAM MUKHERJI");

  const prabir = formatVisitParticipantNames({
    profileSalutation: "Wg Cdr",
    profileFirstName: "PRABIR",
    profileLastName: "CHAKRAVERTY",
    spouseSalutation: "Mrs",
    spouseFirstName: "Nandita",
    spouseLastName: "Chakraverty",
    elderFirstName: "Wg",
    elderLastName: "Cdr PRABIR CHAKRAVERTY",
    elderRelationship: "Self",
    variantType: "COUPLE",
  });
  assert.strictEqual(prabir.primaryDisplayName, "Wg Cdr PRABIR CHAKRAVERTY");
  assert.strictEqual(prabir.spouseDisplayName, "Mrs. Nandita Chakraverty");

  // Single member formatting (Recurring & Ad-hoc identical)
  const chabi = formatVisitParticipantNames({
    profileSalutation: "Mrs",
    profileFirstName: "CHABI",
    profileLastName: "MUKHERJEE",
    elderFirstName: "CHABI",
    elderLastName: "MUKHERJEE",
    elderRelationship: "Self",
    variantType: "SINGLE",
  });
  assert.strictEqual(chabi.isCoupleVisit, false);
  assert.strictEqual(chabi.primaryDisplayName, "Mrs. CHABI MUKHERJEE");
  assert.strictEqual(chabi.spouseDisplayName, null);

  // Source UI non-truncation verification
  const calendarSrc = fs.readFileSync(
    path.join(process.cwd(), "components/admin/schedule/VisitScheduleCalendar.tsx"),
    "utf8"
  );
  assert.ok(calendarSrc.includes("COUPLE VISIT"), "Calendar must render explicit COUPLE VISIT badge");
  assert.ok(calendarSrc.includes("whitespace-normal break-words"), "Calendar names must wrap cleanly across lines");
  assert.ok(
    !calendarSrc.includes("{visit.elder.firstName} {visit.elder.lastName}\n                                </p>"),
    "Week view card must not render raw untracked elder name with line-clamp-1"
  );
  assert.ok(
    !calendarSrc.includes("{formatTimeIST(v.scheduledStart)} · {v.elder.firstName}"),
    "Month view pill must not truncate to firstName only"
  );
  console.log("  ✓ PASS: Full names, salutations, spouse names, and UI wrapping safeguards verified.");

  // 3. Couple Visit Grouping & Relationship Integrity
  console.log("\n--- 3. Testing Couple Visit Grouping & Separation Safeguards ---");
  const mockVisits: GroupableScheduleVisit[] = [
    // Couple A has TWO DB CareVisit records for the exact same slot (Husband + Wife duplicate cards)
    {
      id: "visit_couple_husband",
      careCaseId: "case_couple_1",
      subscriptionId: "sub_couple_A",
      memberProfileId: "mp_couple_A",
      membershipType: "COUPLE" as const,
      isCoupleVisit: true,
      primaryDisplayName: "Mr. BASUDEB KUNDU",
      spouseDisplayName: "Mrs. ARCHANA KUNDU",
      scheduledStart: "2026-12-07T03:15:00.000Z",
      scheduledEnd: "2026-12-07T04:15:00.000Z",
      status: "SCHEDULED",
      category: "Scheduled" as const,
      occurrenceType: "RECURRING" as const,
      member: {
        userId: "user_A",
        name: "Mr. BASUDEB KUNDU",
        memberId: "SECD1002BADU",
        serviceAddress: "10 Ballygunge Place, Kolkata",
        mobileNumber: "9830000001",
      },
      elder: { id: "e_A1", firstName: "BASUDEB", lastName: "KUNDU", relationship: "Self" },
      assignedEmployee: { id: "emp_1", employeeId: "SEC184SAAR", firstName: "Sourav", lastName: "Das" },
      assignedCaregiver: { id: "emp_1", employeeId: "SEC184SAAR", firstName: "Sourav", lastName: "Das" },
    },
    {
      id: "visit_couple_wife",
      careCaseId: "case_couple_2",
      subscriptionId: "sub_couple_A",
      memberProfileId: "mp_couple_A",
      membershipType: "COUPLE" as const,
      isCoupleVisit: true,
      primaryDisplayName: "Mr. BASUDEB KUNDU",
      spouseDisplayName: "Mrs. ARCHANA KUNDU",
      scheduledStart: "2026-12-07T03:15:00.000Z",
      scheduledEnd: "2026-12-07T04:15:00.000Z",
      status: "CONFIRMED",
      category: "Scheduled" as const,
      occurrenceType: "RECURRING" as const,
      member: {
        userId: "user_A",
        name: "Mr. BASUDEB KUNDU",
        memberId: "SECD1002BADU",
        serviceAddress: "10 Ballygunge Place, Kolkata",
        mobileNumber: "9830000001",
      },
      elder: { id: "e_A2", firstName: "ARCHANA", lastName: "KUNDU", relationship: "Spouse" },
      assignedEmployee: null,
      assignedCaregiver: null,
    },
    // Same couple A has a GENUINELY SEPARATE afternoon ad-hoc appointment -> MUST NOT be merged!
    {
      id: "visit_couple_afternoon_adhoc",
      careCaseId: "case_couple_1",
      subscriptionId: "sub_couple_A",
      memberProfileId: "mp_couple_A",
      membershipType: "COUPLE" as const,
      isCoupleVisit: true,
      primaryDisplayName: "Mr. BASUDEB KUNDU",
      spouseDisplayName: "Mrs. ARCHANA KUNDU",
      scheduledStart: "2026-12-07T10:30:00.000Z",
      scheduledEnd: "2026-12-07T11:30:00.000Z",
      status: "SCHEDULED",
      category: "Ad-hoc" as const,
      occurrenceType: "ADHOC" as const,
      member: {
        userId: "user_A",
        name: "Mr. BASUDEB KUNDU",
        memberId: "SECD1002BADU",
        serviceAddress: "10 Ballygunge Place, Kolkata",
        mobileNumber: "9830000001",
      },
      elder: { id: "e_A1", firstName: "BASUDEB", lastName: "KUNDU", relationship: "Self" },
      assignedEmployee: { id: "emp_2", employeeId: "SEC185RIYA", firstName: "Riya", lastName: "Sen" },
      assignedCaregiver: { id: "emp_2", employeeId: "SEC185RIYA", firstName: "Riya", lastName: "Sen" },
    },
    // Unrelated Member B sharing the EXACT SAME address & phone number at 03:15Z -> MUST NOT be merged!
    {
      id: "visit_unrelated_neighbor",
      careCaseId: "case_other_B",
      subscriptionId: "sub_couple_B",
      memberProfileId: "mp_couple_B",
      membershipType: "COUPLE" as const,
      isCoupleVisit: true,
      primaryDisplayName: "Mrs. GITA DATTA",
      spouseDisplayName: "Mr. NARAYAN DATTA",
      scheduledStart: "2026-12-07T03:15:00.000Z",
      scheduledEnd: "2026-12-07T04:15:00.000Z",
      status: "SCHEDULED",
      category: "Scheduled" as const,
      occurrenceType: "RECURRING" as const,
      member: {
        userId: "user_B",
        name: "Mrs. GITA DATTA",
        memberId: "SECD1009GITA",
        serviceAddress: "10 Ballygunge Place, Kolkata", // Deliberate same address!
        mobileNumber: "9830000001", // Deliberate same phone!
      },
      elder: { id: "e_B1", firstName: "GITA", lastName: "DATTA", relationship: "Self" },
      assignedEmployee: { id: "emp_1", employeeId: "SEC184SAAR", firstName: "Sourav", lastName: "Das" },
      assignedCaregiver: { id: "emp_1", employeeId: "SEC184SAAR", firstName: "Sourav", lastName: "Das" },
    },
  ];

  const unified = unifyCoupleScheduleVisits(mockVisits);
  assert.strictEqual(unified.length, 3, "Duplicate couple slot merges to 1; afternoon appointment & unrelated neighbor remain separate");
  assert.deepStrictEqual(unified[0].groupedVisitIds, ["visit_couple_husband", "visit_couple_wife"]);
  assert.strictEqual(unified[0].assignedEmployee?.firstName, "Sourav", "Preserves assigned employee when unifying");
  assert.strictEqual(unified[0].isCoupleVisit, true);
  assert.strictEqual(unified[0].spouseDisplayName, "Mrs. ARCHANA KUNDU");
  assert.strictEqual(unified[1].id, "visit_couple_afternoon_adhoc", "Genuinely separate appointment not merged");
  assert.strictEqual(unified[2].id, "visit_unrelated_neighbor", "Unrelated members sharing address/phone never merged");
  console.log("  ✓ PASS: Couple cards unified by relationship only; separate slots & shared-address neighbors preserved.");

  // 4. Live DB Check for Orphaned CareVisits or Broken CareCases
  if (process.env.DATABASE_URL) {
    console.log("\n--- 4. Checking Live DB for Duplicate/Orphaned Visit Records (Read-Only) ---");
    const { db } = await import("../../lib/db");
    const [orphans, visitCount, coupleCases] = await Promise.all([
      db.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*)::bigint AS count
        FROM "CareVisit" cv
        LEFT JOIN "CareCase" cc ON cv."careCaseId" = cc.id
        LEFT JOIN "Elder" e ON cc."elderId" = e.id
        WHERE cc.id IS NULL OR e.id IS NULL
      `,
      db.careVisit.count(),
      db.careCase.findMany({
        where: { subscription: { variantType: "COUPLE" } },
        select: { id: true, subscriptionId: true },
      }),
    ]);
    assert.strictEqual(Number(orphans[0]?.count || 0), 0, "Zero orphaned CareVisit records allowed");
    console.log(`  ✓ PASS: Verified ${visitCount} CareVisits & ${coupleCases.length} couple CareCases in live DB with 0 orphaned records.`);
    await db.$disconnect();
  }

  console.log("\n================================================================");
  console.log("ALL VISIT SCHEDULE IMPROVEMENT TESTS PASSED!");
  console.log("================================================================");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
