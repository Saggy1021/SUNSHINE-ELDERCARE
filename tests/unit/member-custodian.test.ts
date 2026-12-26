import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { updateMemberCustodianCore } from "@/lib/services/member-custodian";
import { getMembersCore } from "@/app/actions/admin";
import { getMemberHistoryLedgerCore } from "@/lib/services/member-history";
import { getScheduleVisitsCore } from "@/app/actions/care-schedule";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");
}

async function runTests() {
  console.log("================================================================");
  console.log("Sunshine Eldercare — Member Custodian Single Source of Truth Tests");
  console.log("================================================================\n");

  // 1. Stateful in-memory DB proving updating custodianId syncs Members, Member History & Visit Calendar
  const employees: Record<string, any> = {
    emp_asha: {
      id: "emp_asha",
      employeeId: "SE101ASDE",
      firstName: "Asha",
      lastName: "Devi",
      designation: "Senior Care Manager",
      contactNumber: "9830011111",
      status: "ACTIVE",
    },
    emp_ramesh: {
      id: "emp_ramesh",
      employeeId: "SE102RADA",
      firstName: "Ramesh",
      lastName: "Das",
      designation: "Field Caregiver",
      contactNumber: "9830022222",
      status: "ACTIVE",
    },
    emp_rohit: {
      id: "emp_rohit",
      employeeId: "SE103ROSE",
      firstName: "Rohit",
      lastName: "Sen",
      designation: "Senior Care Manager",
      contactNumber: "9830033333",
      status: "ACTIVE",
    },
  };

  const memberUser: any = {
    id: "user_m1",
    name: "Mrs. Ranjana Sinha",
    email: "ranjana@example.com",
    role: "MEMBER",
    status: "ACTIVE",
    createdAt: new Date("2026-01-01T00:00:00Z"),
  };

  const memberProfile: any = {
    id: "prof_m1",
    userId: "user_m1",
    memberId: "SECS1051RAHA",
    serialNumber: 51,
    salutation: "Mrs.",
    firstName: "Ranjana",
    lastName: "Sinha",
    spouseSalutation: null,
    spouseFirstName: null,
    spouseLastName: null,
    spouseMobileNumber: null,
    mobileNumber: "9830099999",
    serviceAddress: "1/67 Naktala, Kolkata 700047",
    bloodGroup: "O+",
    medicalConditions: null,
    enrollmentDate: new Date("2026-01-01T00:00:00Z"),
    dateOfEnrollment: new Date("2026-01-01T00:00:00Z"),
    preferredVisitDay: "Monday",
    preferredVisitTime: "10:00 AM",
    preferredVisitFrequency: "WEEKLY",
    preferredVisitFortnightlyPattern: null,
    insuranceDetails: null,
    custodianId: null as string | null,
  };

  const careVisitRecord: any = {
    id: "visit_m1",
    careCaseId: "case_m1",
    assignedEmpId: "emp_ramesh", // covering caregiver for THIS visit (must NOT be overwritten)
    scheduledStart: new Date("2026-12-28T05:30:00Z"),
    scheduledEnd: new Date("2026-12-28T07:30:00Z"),
    actualStart: null,
    actualEnd: null,
    workDescription: null,
    completedAt: null,
    status: "SCHEDULED",
    occurrenceType: "RECURRING",
    cancellationReason: null,
    originalVisitId: null,
    isIndividuallyRescheduled: false,
    operationalNotes: "Routine care visit",
    addOnPurchaseId: null,
    addOnScheduleSlotId: null,
    addOnPurchase: null,
    assignedEmp: employees.emp_ramesh,
    assignments: [],
  };

  const auditLogs: any[] = [];

  const getHydratedUser = () => ({
    ...memberUser,
    memberProfile: {
      ...memberProfile,
      custodian: memberProfile.custodianId ? employees[memberProfile.custodianId] : null,
    },
    subscriptions: [
      {
        id: "sub_m1",
        status: "ACTIVE",
        startDate: new Date("2026-12-01T00:00:00Z"),
        endDate: new Date("2027-05-31T00:00:00Z"),
        durationMonths: 6,
        variantType: "SINGLE",
        carePlanId: "cp_1",
        carePlan: { id: "cp_1", slug: "shield-shine", name: "Shield Shine" },
        plan: null,
        customPlan: null,
        application: null,
        careCases: [],
      },
    ],
    elders: [],
  });

  const sharedDb: any = {
    employee: {
      findUnique: async ({ where }: any) => employees[where.id] || null,
    },
    user: {
      findUnique: async ({ where }: any) =>
        where.id === memberUser.id ? getHydratedUser() : null,
      findMany: async ({ where }: any) => {
        const serialized = JSON.stringify(where || {});
        // Respect custodianFilter AND search query against hydrated user
        if (serialized.includes('"custodianId":null') && memberProfile.custodianId !== null) {
          return [];
        }
        const custMatch = serialized.match(/"custodianId":"([^"]+)"/);
        if (custMatch && memberProfile.custodianId !== custMatch[1]) {
          return [];
        }
        const hydrated = getHydratedUser();
        // Check search term match if query was passed inside OR
        const containsMatches = [...serialized.matchAll(/"contains":"([^"]+)"/g)].map(
          (m) => m[1].toLowerCase()
        );
        if (containsMatches.length > 0) {
          const term = containsMatches[0];
          const hay = [
            hydrated.name,
            hydrated.email,
            hydrated.memberProfile.memberId,
            hydrated.memberProfile.custodian?.firstName,
            hydrated.memberProfile.custodian?.lastName,
            hydrated.memberProfile.custodian?.employeeId,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(term)) return [];
        }
        return [hydrated];
      },
      count: async () => 1,
    },
    memberProfile: {
      findFirst: async ({ where }: any) =>
        String(where?.memberId?.equals || "").toUpperCase() === "SECS1051RAHA"
          ? { user: getHydratedUser() }
          : null,
      update: async ({ where, data }: any) => {
        assert.equal(where.id, memberProfile.id);
        memberProfile.custodianId = data.custodianId;
        return {
          ...memberProfile,
          custodian: memberProfile.custodianId ? employees[memberProfile.custodianId] : null,
        };
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        auditLogs.push(data);
        return { id: `audit_${auditLogs.length}`, ...data };
      },
    },
    subscription: {
      findMany: async () => getHydratedUser().subscriptions,
    },
    invoice: {
      findMany: async () => [],
    },
    renewalRequest: {
      findMany: async () => [],
    },
    addOnPurchase: {
      findMany: async () => [],
    },
    careVisit: {
      findMany: async () => [
        {
          ...careVisitRecord,
          careCase: {
            id: "case_m1",
            subscriptionId: "sub_m1",
            subscription: { variantType: "SINGLE", carePlan: { name: "Shield Shine" } },
            elder: {
              id: "elder_m1",
              firstName: "Ranjana",
              lastName: "Sinha",
              relationship: "Self",
              address: memberProfile.serviceAddress,
              city: "Kolkata",
              contactNumber: memberProfile.mobileNumber,
              user: getHydratedUser(),
            },
          },
        },
      ],
    },
    emergencyIncident: {
      findMany: async () => [],
    },
  };

  // Step A: Assign Custodian = Asha Devi (emp_asha)
  const assignRes = await updateMemberCustodianCore(
    {
      memberUserId: "user_m1",
      custodianId: "emp_asha",
      actorUserId: "admin_1",
      actorEmail: "admin@sunshineeldercare.in",
    },
    sharedDb
  );
  assert.equal(assignRes.success, true);
  assert.equal(assignRes.custodian?.id, "emp_asha");
  assert.equal(assignRes.custodian?.name, "Asha Devi");
  assert.equal(auditLogs.length, 1);
  assert.equal(auditLogs[0].action, "MEMBER_CUSTODIAN_UPDATED");
  assert.equal(auditLogs[0].metadata.newCustodianName, "Asha Devi");
  assert.equal(careVisitRecord.assignedEmpId, "emp_ramesh", "Per-visit CareVisit staff must stay intact");

  // Step B: Verify Members Directory loader + filter + search reflect Asha Devi immediately
  const dirByFilter = await getMembersCore(undefined, 1, 50, sharedDb, true, "serNo", "asc", false, "emp_asha");
  assert.equal(dirByFilter.members.length, 1);
  assert.equal(dirByFilter.members[0].custodian?.name, "Asha Devi");

  const dirBySearch = await getMembersCore("Asha", 1, 50, sharedDb, true);
  assert.equal(dirBySearch.members.length, 1);
  assert.equal(dirBySearch.members[0].custodian?.employeeId, "SE101ASDE");

  const dirUnassigned = await getMembersCore(undefined, 1, 50, sharedDb, true, "serNo", "asc", false, "UNASSIGNED");
  assert.equal(dirUnassigned.members.length, 0);

  // Step C: Verify Member History ledger reflects Asha Devi immediately
  const historyLedger = await getMemberHistoryLedgerCore(
    { memberIdOrMid: "SECS1051RAHA", sortOrder: "asc" },
    sharedDb
  );
  assert.ok(historyLedger);
  assert.equal(historyLedger.member.custodian?.name, "Asha Devi");
  assert.equal(historyLedger.member.custodianName, "Asha Devi");

  // Step D: Verify Schedule Visit Calendar loader reflects Asha Devi alongside visit staff Ramesh Das
  const calendarVisits = await getScheduleVisitsCore(
    { startDate: "2026-12-27T00:00:00Z", endDate: "2026-12-30T00:00:00Z" },
    sharedDb
  );
  assert.equal(calendarVisits.length, 1);
  assert.equal(calendarVisits[0].member.custodian?.name, "Asha Devi");
  assert.equal(calendarVisits[0].assignedEmployee?.firstName, "Ramesh");
  console.log("PASS: 1. Custodian update syncs Members Directory, Member History & Visit Calendar cleanly");

  // Step E: Reassign to Rohit Sen, then Unassign -> verify all 3 loaders update in sync
  await updateMemberCustodianCore(
    { memberUserId: "user_m1", custodianId: "emp_rohit", actorUserId: "admin_1" },
    sharedDb
  );
  const historyAfterSwap = await getMemberHistoryLedgerCore({ memberIdOrMid: "user_m1" }, sharedDb);
  const dirAfterSwap = await getMembersCore(undefined, 1, 50, sharedDb, true, "serNo", "asc", false, "emp_rohit");
  const visitsAfterSwap = await getScheduleVisitsCore(
    { startDate: "2026-12-27T00:00:00Z", endDate: "2026-12-30T00:00:00Z" },
    sharedDb
  );
  assert.equal(historyAfterSwap?.member.custodian?.name, "Rohit Sen");
  assert.equal(dirAfterSwap.members[0]?.custodian?.name, "Rohit Sen");
  assert.equal(visitsAfterSwap[0]?.member.custodian?.name, "Rohit Sen");

  await updateMemberCustodianCore(
    { memberUserId: "user_m1", custodianId: null, actorUserId: "admin_1" },
    sharedDb
  );
  const historyUnassigned = await getMemberHistoryLedgerCore({ memberIdOrMid: "user_m1" }, sharedDb);
  const dirNowUnassigned = await getMembersCore(undefined, 1, 50, sharedDb, true, "serNo", "asc", false, "UNASSIGNED");
  const visitsUnassigned = await getScheduleVisitsCore(
    { startDate: "2026-12-27T00:00:00Z", endDate: "2026-12-30T00:00:00Z" },
    sharedDb
  );
  assert.equal(historyUnassigned?.member.custodian, null);
  assert.equal(dirNowUnassigned.members[0]?.custodian, null);
  assert.equal(visitsUnassigned[0]?.member.custodian, null);
  assert.equal(auditLogs.length, 3);
  console.log("PASS: 2. Custodian reassignment, unassignment & AuditLog verified across all loaders");

  // 3. Verify Schema, RBAC, Revalidation & UI Wiring
  {
    const schema = readRepoFile("prisma/schema.prisma");
    const route = readRepoFile("app/api/admin/members/[id]/custodian/route.ts");
    const membersPage = readRepoFile("app/admin/members/page.tsx");
    const membersSearch = readRepoFile("app/admin/members/members-search.tsx");
    const memberDetailPage = readRepoFile("app/admin/members/[id]/page.tsx");
    const historyClient = readRepoFile("components/admin/member-history/MemberHistoryClient.tsx");
    const calendarUi = readRepoFile("components/admin/schedule/VisitScheduleCalendar.tsx");

    assert.match(schema, /custodianId\s+String\?/);
    assert.match(schema, /@relation\("MemberCustodian"/);
    assert.match(schema, /@@index\(\[custodianId\]\)/);

    assert.match(route, /AuthorizationService\.require\([\s\S]*"MEMBER_MANAGE"/);
    assert.match(route, /revalidatePath\("\/admin\/members"\)/);
    assert.match(route, /revalidatePath\("\/admin\/member-history"\)/);
    assert.match(route, /revalidatePath\("\/admin\/schedule"\)/);

    assert.match(membersPage, /<span>Custodian<\/span>/);
    assert.match(membersSearch, /Filter by Custodian/);
    assert.match(memberDetailPage, /MemberCustodianEditor/);
    assert.match(historyClient, /Custodian:/);
    assert.match(calendarUi, /getVisitCustodianName/);
    assert.match(calendarUi, /Assigned Staff \(This Visit\)/);
    console.log("PASS: 3. Schema relation, Admin RBAC, path revalidation & UI rendering verified");
  }

  console.log("\nALL MEMBER CUSTODIAN SYNCHRONIZATION TESTS PASSED!");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
