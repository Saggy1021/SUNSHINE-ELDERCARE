import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  searchMembersForOutOfStationCore,
  adminCreateOutOfStationRequestCore,
  adminApproveOutOfStationRequestCore,
  OOS_STATUSES,
} from "../../lib/services/out-of-station";
import { parseCalendarDateKey } from "../../lib/utils/calendar-date";
import { PERMISSIONS } from "../../lib/auth/permissions";

console.log("================================================================");
console.log("Running Sunshine Eldercare — Admin Manual OOS Creation Test Suite");
console.log("================================================================");

function createManualOosMockDb() {
  let seqOos = 2000;
  let autoId = 1;
  const nextId = (prefix: string) => `${prefix}_${autoId++}`;

  const state = {
    users: [
      {
        id: "u_eligible_1",
        name: "Sovona Bhattacharya",
        email: "sovona@example.com",
        phone: "9830099001",
        status: "ACTIVE",
        role: "USER",
        memberProfile: {
          id: "mp_elig_1",
          userId: "u_eligible_1",
          memberId: "SECD1017SOYA",
          serialNumber: 17,
          salutation: "Mrs.",
          firstName: "Sovona",
          lastName: "Bhattacharya",
          email: "sovona@example.com",
          mobileNumber: "9830099001",
          alternatePhoneNumber: "9830099002",
          serviceAddress: "24 Park Street, Kolkata 700016",
        },
      },
      {
        id: "u_eligible_2",
        name: "Maya Guha",
        email: "maya@example.com",
        phone: "9830099018",
        status: "ACTIVE",
        role: "USER",
        memberProfile: {
          id: "mp_elig_2",
          userId: "u_eligible_2",
          memberId: "SECD1018MAHA",
          serialNumber: 18,
          salutation: "Mrs.",
          firstName: "Maya",
          lastName: "Guha",
          email: "maya@example.com",
          mobileNumber: "9830099018",
          alternatePhoneNumber: null,
          serviceAddress: "12 Ballygunge Circular Rd, Kolkata",
        },
      },
      {
        id: "u_archived",
        name: "Archived Member",
        email: "archived@example.com",
        phone: "9830099999",
        status: "ARCHIVED",
        role: "USER",
        memberProfile: {
          id: "mp_arch",
          userId: "u_archived",
          memberId: "SECS1099ARCH",
          serialNumber: 99,
          salutation: "Mr.",
          firstName: "Archived",
          lastName: "Member",
          email: "archived@example.com",
          mobileNumber: "9830099999",
          alternatePhoneNumber: null,
          serviceAddress: "Salt Lake",
        },
      },
      {
        id: "u_expired_sub",
        name: "Expired Plan Member",
        email: "expired@example.com",
        phone: "9830088888",
        status: "ACTIVE",
        role: "USER",
        memberProfile: {
          id: "mp_exp",
          userId: "u_expired_sub",
          memberId: "SECS1088EXPR",
          serialNumber: 88,
          salutation: "Mr.",
          firstName: "Expired",
          lastName: "Plan",
          email: "expired@example.com",
          mobileNumber: "9830088888",
          alternatePhoneNumber: null,
          serviceAddress: "Gariahat",
        },
      },
      {
        id: "u_admin",
        name: "Sagnik Admin",
        email: "info.sunshineeldercare@gmail.com",
        phone: null,
        status: "ACTIVE",
        role: "ADMIN",
        memberProfile: null,
      },
    ] as any[],
    subscriptions: [
      {
        id: "sub_elig_1",
        userId: "u_eligible_1",
        status: "ACTIVE",
        variantType: "SINGLE",
        durationMonths: 6,
        totalAmount: 24000,
        startDate: new Date("2026-10-01T00:00:00.000Z"),
        endDate: new Date("2027-03-31T00:00:00.000Z"),
        originalEndDate: null as Date | null,
        carePlan: { name: "Shield Shine" },
        plan: null,
        customPlan: null,
        createdAt: new Date("2026-10-01T00:00:00.000Z"),
      },
      {
        id: "sub_elig_2",
        userId: "u_eligible_2",
        status: "ACTIVE",
        variantType: "SINGLE",
        durationMonths: 6,
        totalAmount: 24000,
        startDate: new Date("2026-10-01T00:00:00.000Z"),
        endDate: new Date("2027-03-31T00:00:00.000Z"),
        originalEndDate: null as Date | null,
        carePlan: { name: "Shield Shine" },
        plan: null,
        customPlan: null,
        createdAt: new Date("2026-10-01T00:00:00.000Z"),
      },
      {
        id: "sub_arch",
        userId: "u_archived",
        status: "ACTIVE",
        variantType: "SINGLE",
        durationMonths: 6,
        startDate: new Date("2026-10-01T00:00:00.000Z"),
        endDate: new Date("2027-03-31T00:00:00.000Z"),
        originalEndDate: null,
        carePlan: { name: "Shield Shine" },
        plan: null,
        customPlan: null,
        createdAt: new Date("2026-10-01T00:00:00.000Z"),
      },
      {
        id: "sub_exp",
        userId: "u_expired_sub",
        status: "EXPIRED",
        variantType: "SINGLE",
        durationMonths: 6,
        startDate: new Date("2025-10-01T00:00:00.000Z"),
        endDate: new Date("2026-03-31T00:00:00.000Z"),
        originalEndDate: null,
        carePlan: { name: "Shield Shine" },
        plan: null,
        customPlan: null,
        createdAt: new Date("2025-10-01T00:00:00.000Z"),
      },
    ] as any[],
    invoices: [
      { id: "inv_1", userId: "u_eligible_2", subscriptionId: "sub_elig_2", totalAmount: 24000, status: "PAID" },
    ] as any[],
    payments: [
      { id: "pay_1", userId: "u_eligible_2", subscriptionId: "sub_elig_2", amount: 24000, status: "VERIFIED" },
    ] as any[],
    careCases: [
      { id: "cc_1", subscriptionId: "sub_elig_1", elderProfileId: "mp_elig_1", status: "ACTIVE" },
      { id: "cc_2", subscriptionId: "sub_elig_2", elderProfileId: "mp_elig_2", status: "ACTIVE" },
    ] as any[],
    careVisits: [
      // Completed attendance visit (must NOT be altered)
      {
        id: "v_completed_2",
        careCaseId: "cc_2",
        status: "COMPLETED",
        scheduledStart: new Date("2027-01-05T05:00:00.000Z"),
        actualStart: new Date("2027-01-05T05:00:00.000Z"),
        cancellationReason: null,
      },
      // Scheduled future visit inside [2027-01-10 .. 2027-01-15] (must be suspended on Option B)
      {
        id: "v_sched_inside_2",
        careCaseId: "cc_2",
        status: "SCHEDULED",
        scheduledStart: new Date("2027-01-12T05:00:00.000Z"), // 10:30 IST
        actualStart: null,
        cancellationReason: null,
      },
      // Scheduled future visit for member 1 inside Option A pending dates (must stay SCHEDULED while PENDING)
      {
        id: "v_sched_pending_1",
        careCaseId: "cc_1",
        status: "SCHEDULED",
        scheduledStart: new Date("2027-02-05T05:00:00.000Z"),
        actualStart: null,
        cancellationReason: null,
      },
    ] as any[],
    outOfStationRequests: [] as any[],
    outOfStationHistories: [] as any[],
    emailNotifications: [] as any[],
    auditLogs: [] as any[],
  };

  const attachUser = (userId: string) => {
    const u = state.users.find((x) => x.id === userId) || null;
    if (!u) return null;
    return {
      ...u,
      subscriptions: state.subscriptions.filter((s) => s.userId === userId),
      outOfStationRequests: state.outOfStationRequests.filter((r) => r.userId === userId),
    };
  };

  const matchesWhere = (row: any, where: any): boolean => {
    if (!where) return true;
    for (const [k, cond] of Object.entries(where)) {
      if (cond === undefined) continue;
      if (k === "OR" && Array.isArray(cond)) {
        if (!cond.some((c) => matchesWhere(row, c))) return false;
        continue;
      }
      if (k === "memberProfile" && (cond as any)?.isNot === null) {
        if (!row.memberProfile) return false;
        continue;
      }
      if (k === "careCase") {
        const cc = state.careCases.find((c) => c.id === row.careCaseId);
        if (!cc) return false;
        const cCond: any = cond;
        if (cCond.subscriptionId && cc.subscriptionId !== cCond.subscriptionId) return false;
        if (cCond.elder?.userId) {
          const mp = state.users.find((u) => u.memberProfile?.id === cc.elderProfileId)?.memberProfile;
          if (!mp || mp.userId !== cCond.elder.userId) return false;
        }
        continue;
      }
      const val = row[k];
      if (cond && typeof cond === "object" && !(cond instanceof Date)) {
        const cObj: any = cond;
        if ("in" in cObj && !cObj.in.includes(val)) return false;
        if ("gte" in cObj && (!val || new Date(val).getTime() < new Date(cObj.gte).getTime())) return false;
        if ("lte" in cObj && (!val || new Date(val).getTime() > new Date(cObj.lte).getTime())) return false;
      } else if (val !== cond) {
        return false;
      }
    }
    return true;
  };

  const mockDb: any = {
    $transaction: async (fn: any) => fn(mockDb),
    user: {
      findUnique: async ({ where }: any) => attachUser(where.id),
      findMany: async ({ where }: any = {}) =>
        state.users.filter((u) => matchesWhere(u, where)).map((u) => attachUser(u.id)),
    },
    subscription: {
      findUnique: async ({ where }: any) =>
        state.subscriptions.find((s) => s.id === where.id) || null,
      update: async ({ where, data }: any) => {
        const sub = state.subscriptions.find((s) => s.id === where.id);
        Object.assign(sub, data);
        return sub;
      },
    },
    outOfStationSequence: {
      upsert: async () => {
        seqOos += 1;
        return { id: "OOS_SEQ", current: seqOos };
      },
    },
    outOfStationRequest: {
      findMany: async ({ where }: any = {}) =>
        state.outOfStationRequests.filter((r) => matchesWhere(r, where)),
      findUnique: async ({ where }: any) => {
        const r = state.outOfStationRequests.find((x) => x.id === where.id);
        return r ? { ...r, user: attachUser(r.userId), subscription: state.subscriptions.find((s) => s.id === r.subscriptionId) } : null;
      },
      create: async ({ data }: any) => {
        const row = {
          id: nextId("oos"),
          createdAt: new Date(),
          updatedAt: new Date(),
          approvedDepartureDate: null,
          approvedReturnDate: null,
          approvedPauseDays: null,
          extensionDaysApplied: 0,
          revisedMembershipExpiry: null,
          ...data,
        };
        state.outOfStationRequests.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const r = state.outOfStationRequests.find((x) => x.id === where.id);
        Object.assign(r, data, { updatedAt: new Date() });
        return r;
      },
    },
    careVisit: {
      findMany: async ({ where }: any = {}) =>
        state.careVisits.filter((v) => matchesWhere(v, where)),
      update: async ({ where, data }: any) => {
        const v = state.careVisits.find((x) => x.id === where.id);
        Object.assign(v, data);
        return v;
      },
    },
    outOfStationHistory: {
      create: async ({ data }: any) => {
        const row = { id: nextId("hist"), createdAt: new Date(), ...data };
        state.outOfStationHistories.push(row);
        return row;
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        const row = { id: nextId("audit"), createdAt: new Date(), ...data };
        state.auditLogs.push(row);
        return row;
      },
    },
    emailNotification: {
      findFirst: async ({ where }: any) =>
        state.emailNotifications.find(
          (e) => e.idempotencyKey === where.idempotencyKey && e.recipientEmail === where.recipientEmail
        ) || null,
      create: async ({ data }: any) => {
        const row = { id: nextId("email"), ...data };
        state.emailNotifications.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = state.emailNotifications.find((e) => e.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      },
    },
  };

  return { db: mockDb, state };
}

async function runTests() {
  const { db, state } = createManualOosMockDb();
  const sentEmails: Array<{ to: string | string[]; subject: string }> = [];
  const mockSender = async (req: {
    to: string | string[];
    subject: string;
    html?: string;
    text?: string;
  }) => {
    sentEmails.push({ to: req.to, subject: req.subject });
    return {
      success: true,
      provider: "mock",
      providerConfigured: true,
      messageId: `msg_${sentEmails.length}`,
    };
  };

  // TEST 1: Admin dashboard includes Create Out of Station Request button & modal
  const dashboardSource = fs.readFileSync(
    path.join(process.cwd(), "components/admin/out-of-station/OutOfStationDashboardClient.tsx"),
    "utf8"
  );
  assert.ok(dashboardSource.includes("Create Out of Station Request"));
  assert.ok(dashboardSource.includes("Option A: Create as Pending Approval"));
  assert.ok(dashboardSource.includes("Option B: Create and Approve"));
  console.log("  PASS 1: Admin dashboard includes manual creation button, modal, and Option A / Option B controls");

  // TEST 2 & 3 & 4: Member search by MID, name, mobile; eligible selected; archived/expired rejected
  const byMid = await searchMembersForOutOfStationCore("SECD1017SOYA", db);
  assert.strictEqual(byMid.length, 1);
  assert.strictEqual(byMid[0].id, "u_eligible_1");
  assert.strictEqual(byMid[0].isEligible, true);
  assert.ok(byMid[0].subscription?.endDate);

  const byName = await searchMembersForOutOfStationCore("Maya Guha", db);
  assert.strictEqual(byName.length, 1);
  assert.strictEqual(byName[0].memberId, "SECD1018MAHA");

  const byPhone = await searchMembersForOutOfStationCore("9830099001", db);
  assert.strictEqual(byPhone.length, 1);
  assert.strictEqual(byPhone[0].id, "u_eligible_1");

  const searchAll = await searchMembersForOutOfStationCore("", db);
  assert.strictEqual(
    searchAll.some((m) => m.id === "u_archived"),
    false,
    "Archived members must be excluded from search results"
  );
  const expiredMatch = searchAll.find((m) => m.id === "u_expired_sub");
  assert.ok(expiredMatch && expiredMatch.isEligible === false, "Expired membership must be marked ineligible");

  const badMemberAttempt = await adminCreateOutOfStationRequestCore(
    {
      memberUserId: "u_nonexistent",
      departureDate: "2027-02-01",
      returnDate: "2027-02-05",
      mode: "PENDING",
    },
    { userId: "u_admin", userName: "Sagnik Admin" },
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(badMemberAttempt.success, false);

  const archivedMemberAttempt = await adminCreateOutOfStationRequestCore(
    {
      memberUserId: "u_archived",
      departureDate: "2027-02-01",
      returnDate: "2027-02-05",
      mode: "PENDING",
    },
    { userId: "u_admin", userName: "Sagnik Admin" },
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(archivedMemberAttempt.success, false, "Archived member must be rejected");

  const expiredSubAttempt = await adminCreateOutOfStationRequestCore(
    {
      memberUserId: "u_expired_sub",
      departureDate: "2027-02-01",
      returnDate: "2027-02-05",
      mode: "PENDING",
    },
    { userId: "u_admin", userName: "Sagnik Admin" },
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(expiredSubAttempt.success, false, "Member with expired subscription must be rejected");
  console.log("  PASS 2, 3, 4: Member search (ID/Name/Mobile), valid selection & invalid/archived/expired rejections verified");

  // TEST 5: Option A — Create as Pending Approval (no suspension or extension yet)
  const pendingCreate = await adminCreateOutOfStationRequestCore(
    {
      memberUserId: "u_eligible_1",
      departureDate: "2027-02-03",
      returnDate: "2027-02-08", // 6 days
      mode: "PENDING",
      travelReason: "Doctor appointment in Delhi",
      emergencyContactWhileAway: "9830099002",
      adminRemarks: "Called member on phone",
    },
    { userId: "u_admin", userName: "Sagnik Admin" },
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(pendingCreate.success, true, pendingCreate.error);
  assert.strictEqual(pendingCreate.request?.status, OOS_STATUSES.PENDING_APPROVAL);
  assert.strictEqual(pendingCreate.request?.source, "ADMIN_MANUAL");
  assert.strictEqual(pendingCreate.request?.creationMode, "PENDING_APPROVAL");
  assert.strictEqual(pendingCreate.request?.createdById, "u_admin");
  assert.strictEqual(pendingCreate.request?.createdByName, "Sagnik Admin");
  assert.strictEqual(
    parseCalendarDateKey(state.subscriptions[0].endDate),
    "2027-03-31",
    "Option A must NOT extend validity while PENDING_APPROVAL"
  );
  assert.strictEqual(
    state.careVisits.find((v) => v.id === "v_sched_pending_1")?.status,
    "SCHEDULED",
    "Option A must NOT suspend future visits while PENDING_APPROVAL"
  );
  assert.ok(
    sentEmails.some((e) => e.to === "sovona@example.com" && e.subject.includes(pendingCreate.request.requestNumber)),
    "Member must be notified of manually created pending request"
  );
  console.log("  PASS 5: Option A (Create as Pending Approval) preserves schedule/expiry & notifies member");

  // TEST 6, 10, 11, 12: Option B — Create & Approve atomically, suspend visits, extend expiry (Jan 10..15 = 6d -> Mar 31 -> Apr 06)
  // First verify explicit confirmation is mandatory
  const unconfirmedOptB = await adminCreateOutOfStationRequestCore(
    {
      memberUserId: "u_eligible_2",
      departureDate: "2027-01-10",
      returnDate: "2027-01-15",
      mode: "CREATE_AND_APPROVE",
      confirmDirectApproval: false,
    },
    { userId: "u_admin", userName: "Sagnik Admin" },
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(unconfirmedOptB.success, false, "Option B without confirmation must be rejected");

  const directApproveCreate = await adminCreateOutOfStationRequestCore(
    {
      memberUserId: "u_eligible_2",
      departureDate: "2027-01-10",
      returnDate: "2027-01-15",
      mode: "CREATE_AND_APPROVE",
      confirmDirectApproval: true,
      travelReason: "Family wedding",
      adminRemarks: "Urgent direct approval by care desk",
    },
    { userId: "u_admin", userName: "Sagnik Admin" },
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(directApproveCreate.success, true, directApproveCreate.error);
  assert.strictEqual(directApproveCreate.mode, "CREATE_AND_APPROVE");
  assert.strictEqual(directApproveCreate.request?.status, OOS_STATUSES.APPROVED_OUT_OF_STATION);
  assert.strictEqual(directApproveCreate.request?.source, "ADMIN_MANUAL");
  assert.strictEqual(directApproveCreate.request?.creationMode, "CREATE_AND_APPROVE");
  assert.strictEqual(directApproveCreate.request?.approvedPauseDays, 6);
  assert.strictEqual(
    parseCalendarDateKey(state.subscriptions[1].originalEndDate),
    "2027-03-31"
  );
  assert.strictEqual(
    parseCalendarDateKey(state.subscriptions[1].endDate),
    "2027-04-06",
    "Jan 10..15 (6 days) must extend 2027-03-31 -> 2027-04-06"
  );
  assert.strictEqual(directApproveCreate.suspendedVisitsCount, 1);
  assert.strictEqual(
    state.careVisits.find((v) => v.id === "v_sched_inside_2")?.status,
    "CANCELLED",
    "Routine scheduled visit in Jan 10..15 window must be suspended"
  );
  assert.strictEqual(
    state.careVisits.find((v) => v.id === "v_completed_2")?.status,
    "COMPLETED",
    "Completed attendance visit must never be modified"
  );

  // Repeat approval check (TEST 12): no duplicate validity extension
  const repeatApprove = await adminApproveOutOfStationRequestCore(
    { requestId: directApproveCreate.request.id },
    "u_admin",
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(repeatApprove.alreadyApproved, true);
  assert.strictEqual(
    parseCalendarDateKey(state.subscriptions[1].endDate),
    "2027-04-06",
    "Repeated approval must stay 2027-04-06"
  );
  console.log("  PASS 6, 10, 11, 12: Option B (Create & Approve) suspends visits, extends 2027-03-31 -> 2027-04-06, and is idempotent");

  // TEST 7, 8, 9: Invalid dates, overlapping conflict explanation, duplicate protection
  const invalidDates = await adminCreateOutOfStationRequestCore(
    {
      memberUserId: "u_eligible_1",
      departureDate: "2027-03-10",
      returnDate: "2027-03-05", // before departure
      mode: "PENDING",
    },
    { userId: "u_admin", userName: "Sagnik Admin" },
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(invalidDates.success, false, "Return date preceding departure date must fail");

  const badDateFormat = await adminCreateOutOfStationRequestCore(
    {
      memberUserId: "u_eligible_1",
      departureDate: "not-a-date",
      returnDate: "2027-03-05",
      mode: "PENDING",
    },
    { userId: "u_admin", userName: "Sagnik Admin" },
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(badDateFormat.success, false);

  const overlapErr = await adminCreateOutOfStationRequestCore(
    {
      memberUserId: "u_eligible_2",
      departureDate: "2027-01-13",
      returnDate: "2027-01-20",
      mode: "PENDING",
    },
    { userId: "u_admin", userName: "Sagnik Admin" },
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(overlapErr.success, false);
  assert.ok(
    overlapErr.error?.includes(directApproveCreate.request.requestNumber),
    "Overlap error must identify the conflicting request number"
  );

  const duplicateErr = await adminCreateOutOfStationRequestCore(
    {
      memberUserId: "u_eligible_1",
      departureDate: "2027-02-03",
      returnDate: "2027-02-08",
      mode: "PENDING",
    },
    { userId: "u_admin", userName: "Sagnik Admin" },
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(duplicateErr.success, false, "Duplicate request dates must be rejected");
  console.log("  PASS 7, 8, 9: Invalid dates, overlapping request conflict & duplicate protection verified");

  // TEST 13 & 14: Audit history & member notifications
  const createdHist = state.outOfStationHistories.filter(
    (h) => h.outOfStationRequestId === directApproveCreate.request.id
  );
  assert.strictEqual(createdHist.length, 2, "Direct approve creates SUBMITTED + APPROVED history entries");
  assert.strictEqual(createdHist[0].action, "SUBMITTED");
  assert.strictEqual(createdHist[0].newValue.source, "ADMIN_MANUAL");
  assert.strictEqual(createdHist[0].newValue.creationMode, "CREATE_AND_APPROVE");
  assert.strictEqual(createdHist[1].action, "APPROVED");

  const auditEntry = state.auditLogs.find(
    (a) => a.entityId === directApproveCreate.request.id && a.action === "OOS_ADMIN_MANUAL_CREATED"
  );
  assert.ok(auditEntry && auditEntry.metadata.createdByName === "Sagnik Admin");

  const mayaApprovalEmails = sentEmails.filter((e) => e.to === "maya@example.com");
  assert.strictEqual(mayaApprovalEmails.length, 1, "Option B sends exactly 1 approval notification without duplicates");
  console.log("  PASS 13 & 14: Audit trail, OOS history & non-duplicated member notifications verified");

  // TEST 15: RBAC enforcement
  const actionsSrc = fs.readFileSync(
    path.join(process.cwd(), "app/actions/out-of-station.ts"),
    "utf8"
  );
  assert.ok(actionsSrc.includes('searchMembersForOutOfStationAction'));
  assert.ok(actionsSrc.includes('adminCreateOutOfStationAction'));
  assert.ok(actionsSrc.includes('requireAdminOosPermission("MANAGE")'));
  assert.ok(PERMISSIONS.MEMBER_EDIT && PERMISSIONS.CARE_CASE_MANAGE);
  console.log("  PASS 15: Admin RBAC authorization guards enforced on search & manual creation actions");

  // TEST 16: Invoices, payments & subscription commercial baseline untouched
  assert.strictEqual(state.subscriptions.length, 4);
  assert.strictEqual(state.subscriptions[1].totalAmount, 24000);
  assert.strictEqual(parseCalendarDateKey(state.subscriptions[1].startDate), "2026-10-01");
  assert.strictEqual(state.invoices[0].totalAmount, 24000);
  assert.strictEqual(state.payments[0].amount, 24000);
  console.log("  PASS 16: Existing subscriptions, invoices & payments remain intact");

  console.log("================================================================");
  console.log("ALL 16 ADMIN MANUAL OOS CREATION TESTS PASSED!");
  console.log("================================================================");
}

runTests().catch((err) => {
  console.error("TEST SUITE FAILED:", err);
  process.exit(1);
});
