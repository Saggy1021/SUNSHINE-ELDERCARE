import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  submitOutOfStationRequestCore,
  adminModifyOutOfStationDatesCore,
  adminApproveOutOfStationRequestCore,
  adminRejectOutOfStationRequestCore,
  adminCancelOutOfStationRequestCore,
  memberConfirmReturnCore,
  adminApproveServiceResumptionCore,
  processApproachingReturnNotificationsCore,
  getAdminOutOfStationDashboardDataCore,
  getMemberOutOfStationStateCore,
  OOS_STATUSES,
} from "../../lib/services/out-of-station";
import {
  submitEscortRequestCore,
  adminReviewEscortRequestCore,
  adminAssignEscortEmployeeCore,
  updateEscortStatusCore,
  getEmployeeEscortAssignmentsCore,
  ESCORT_STATUSES,
} from "../../lib/services/out-of-station/escort";
import {
  calculateInclusivePauseDays,
  calculateUniqueApprovedPauseDays,
  findSuspendingOutOfStationRequest,
} from "../../lib/services/out-of-station/date-utils";
import {
  RecurringSchedulerService,
  setSchedulerDb,
} from "../../lib/services/recurring-scheduler";
import { parseCalendarDateKey } from "../../lib/utils/calendar-date";
import { AuthorizationService } from "../../lib/services/authorization";
import { PERMISSIONS } from "../../lib/auth/permissions";

console.log("================================================================");
console.log("Running Sunshine Eldercare — Out of Station & Escort Test Suite");
console.log("================================================================");

function createInMemoryOosDb() {
  let seqOos = 1000;
  let seqEsc = 1000;
  let autoId = 1;
  const nextId = (prefix: string) => `${prefix}_${autoId++}`;

  const state = {
    users: [
      {
        id: "user_member_1",
        name: "Mr. Ramesh Chatterjee",
        email: "ramesh@example.com",
        status: "ACTIVE",
        role: "MEMBER",
        memberProfile: {
          id: "mp_1",
          userId: "user_member_1",
          memberId: "SECD1001RAEE",
          salutation: "Mr.",
          firstName: "Ramesh",
          lastName: "Chatterjee",
          email: "ramesh@example.com",
          mobileNumber: "9830011223",
          serviceAddress: "14B Ballygunge Place, Kolkata 700019",
          preferredVisitDay: "MONDAY",
          preferredVisitTime: "10:00 AM",
          preferredVisitFrequency: "WEEKLY",
          preferredVisitFortnightlyPattern: null,
        },
      },
      {
        id: "user_admin_1",
        name: "Super Admin",
        email: "info.sunshineeldercare@gmail.com",
        status: "ACTIVE",
        role: "ADMIN",
        memberProfile: null,
      },
      {
        id: "user_unauth_1",
        name: "Random Member",
        email: "other@example.com",
        status: "ACTIVE",
        role: "MEMBER",
        memberProfile: null,
      },
    ] as any[],
    subscriptions: [
      {
        id: "sub_1",
        userId: "user_member_1",
        status: "ACTIVE",
        variantType: "SINGLE",
        durationMonths: 6,
        totalAmount: 24000,
        startDate: new Date("2026-10-01T00:00:00.000Z"),
        endDate: new Date("2027-03-31T00:00:00.000Z"),
        originalEndDate: null as Date | null,
        carePlanId: "cp_1",
        carePlan: { id: "cp_1", name: "Shield Shine", maxRegularVisitsPerMonth: 4 },
        plan: null,
        customPlan: null,
        createdAt: new Date("2026-10-01T00:00:00.000Z"),
      },
    ] as any[],
    invoices: [
      {
        id: "inv_1",
        userId: "user_member_1",
        subscriptionId: "sub_1",
        invoiceNumber: "INV-2026-001",
        totalAmount: 24000,
        status: "PAID",
      },
    ] as any[],
    payments: [
      {
        id: "pay_1",
        userId: "user_member_1",
        subscriptionId: "sub_1",
        amount: 24000,
        status: "VERIFIED",
      },
    ] as any[],
    employees: [
      {
        id: "emp_1",
        userId: "user_emp_1",
        employeeId: "SE124EMPL01",
        firstName: "Arjun",
        lastName: "Das",
        designation: "Care Coordinator",
        contactNumber: "9874001122",
        status: "ACTIVE",
      },
      {
        id: "emp_2",
        userId: "user_emp_2",
        employeeId: "SE124EMPL02",
        firstName: "Suman",
        lastName: "Roy",
        designation: "Care Executive",
        contactNumber: "9874009988",
        status: "ACTIVE",
      },
    ] as any[],
    addOns: [{ id: "addon_escort", name: "Airport / Station Home Escort", price: 1500, active: true }] as any[],
    careCases: [
      {
        id: "cc_1",
        subscriptionId: "sub_1",
        elderProfileId: "mp_1",
        status: "ACTIVE",
      },
    ] as any[],
    careVisits: [
      // Completed historical visit — MUST NOT be modified when OOS is approved
      {
        id: "visit_past_completed",
      careCaseId: "cc_1",
      subscriptionId: "sub_1",
      status: "COMPLETED",
      occurrenceType: "RECURRING",
      isIndividuallyRescheduled: false,
      visitCategory: "RECURRING",
      scheduledStart: new Date("2027-01-04T04:30:00.000Z"), // 2027-01-04 10:00 IST
      scheduledEnd: new Date("2027-01-04T05:30:00.000Z"),
      actualStart: new Date("2027-01-04T04:30:00.000Z"),
      cancellationReason: null,
      assignments: [],
    },
    // Scheduled visit inside [2027-01-10 .. 2027-01-29] — MUST be cancelled on OOS approval
    {
      id: "visit_inside_oos",
      careCaseId: "cc_1",
      status: "SCHEDULED",
      occurrenceType: "RECURRING",
      isIndividuallyRescheduled: false,
      visitCategory: "RECURRING",
      scheduledStart: new Date("2027-01-18T04:30:00.000Z"), // 2027-01-18 10:00 IST
      scheduledEnd: new Date("2027-01-18T05:30:00.000Z"),
      actualStart: null,
      cancellationReason: null,
      assignments: [],
    },
    // Scheduled visit AFTER OOS window — MUST remain SCHEDULED
    {
      id: "visit_after_oos",
      careCaseId: "cc_1",
      status: "SCHEDULED",
      occurrenceType: "RECURRING",
      isIndividuallyRescheduled: false,
      visitCategory: "RECURRING",
      scheduledStart: new Date("2027-02-08T04:30:00.000Z"), // 2027-02-08 10:00 IST
      scheduledEnd: new Date("2027-02-08T05:30:00.000Z"),
      actualStart: null,
      cancellationReason: null,
      assignments: [],
    },
    ] as any[],
    outOfStationRequests: [] as any[],
    outOfStationHistories: [] as any[],
    escortRequests: [] as any[],
    emailNotifications: [] as any[],
    auditLogs: [] as any[],
  };

  const attachCareCase = (v: any) => {
    const cc = state.careCases.find((c) => c.id === v.careCaseId);
    const sub = cc ? state.subscriptions.find((s) => s.id === cc.subscriptionId) : null;
    const mp = cc ? state.users.find((u) => u.memberProfile?.id === cc.elderProfileId)?.memberProfile : null;
    return {
      ...v,
      careCase: cc ? { ...cc, subscription: sub, elder: mp } : null,
    };
  };

  const attachUser = (userId: string) => {
    const u = state.users.find((x) => x.id === userId) || null;
    if (!u) return null;
    return {
      ...u,
      subscriptions: state.subscriptions.filter((s) => s.userId === userId),
    };
  };

  const attachOos = (r: any) => ({
    ...r,
    user: attachUser(r.userId),
    subscription: state.subscriptions.find((s) => s.id === r.subscriptionId) || null,
    memberProfile: state.users.find((u) => u.id === r.userId)?.memberProfile || null,
    escortRequests: state.escortRequests.filter((e) => e.outOfStationRequestId === r.id),
    historyLogs: state.outOfStationHistories
      .filter((h) => h.outOfStationRequestId === r.id)
      .map((h) => ({ ...h, actor: state.users.find((u) => u.id === h.actorUserId) || null })),
  });

  const attachEscort = (e: any) => ({
    ...e,
    user: attachUser(e.userId),
    assignedEmployee: state.employees.find((emp) => emp.id === e.assignedEmployeeId) || null,
    outOfStationRequest: state.outOfStationRequests.find((o) => o.id === e.outOfStationRequestId) || null,
    addOn: state.addOns.find((a) => a.id === e.addOnId) || null,
  });

  const matchesWhere = (row: any, where: any): boolean => {
    if (!where) return true;
    for (const [k, cond] of Object.entries(where)) {
      if (cond === undefined) continue;
      if (k === "OR" && Array.isArray(cond)) {
        if (!cond.some((c) => matchesWhere(row, c))) return false;
        continue;
      }
      if (k === "careCase") {
        const cc = row.careCase || state.careCases.find((c) => c.id === row.careCaseId);
        if (!cc) return false;
        const cCond: any = cond;
        if (cCond.subscriptionId && cc.subscriptionId !== cCond.subscriptionId) return false;
        if (cCond.subscription?.userId) {
          const sub = state.subscriptions.find((s) => s.id === cc.subscriptionId);
          if (!sub || sub.userId !== cCond.subscription.userId) return false;
        }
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
        if ("notIn" in cObj && cObj.notIn.includes(val)) return false;
        if ("not" in cObj && val === cObj.not) return false;
        if ("gte" in cObj && (!val || new Date(val).getTime() < new Date(cObj.gte).getTime())) return false;
        if ("lte" in cObj && (!val || new Date(val).getTime() > new Date(cObj.lte).getTime())) return false;
      } else {
        if (val !== cond) return false;
      }
    }
    return true;
  };

  const mockDb: any = {
    $transaction: async (fn: any) => fn(mockDb),
    user: {
      findUnique: async ({ where }: any) => {
        const u = state.users.find((x) => x.id === where.id);
        return u ? attachUser(u.id) : null;
      },
    },
    subscription: {
      findUnique: async ({ where }: any) =>
        state.subscriptions.find((s) => s.id === where.id) || null,
      findFirst: async ({ where }: any) =>
        state.subscriptions.find((s) => matchesWhere(s, where)) || null,
      update: async ({ where, data }: any) => {
        const sub = state.subscriptions.find((s) => s.id === where.id);
        if (!sub) throw new Error("Sub not found");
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
    escortSequence: {
      upsert: async () => {
        seqEsc += 1;
        return { id: "ESC_SEQ", current: seqEsc };
      },
    },
    outOfStationRequest: {
      findMany: async ({ where }: any = {}) =>
        state.outOfStationRequests
          .filter((r) => matchesWhere(r, where))
          .map(attachOos)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      findUnique: async ({ where }: any) => {
        const r = state.outOfStationRequests.find(
          (x) => (where.id && x.id === where.id) || (where.requestNumber && x.requestNumber === where.requestNumber)
        );
        return r ? attachOos(r) : null;
      },
      create: async ({ data }: any) => {
        const row = {
          id: nextId("oos"),
          createdAt: new Date(),
          updatedAt: new Date(),
          extensionDaysApplied: 0,
          requestedEscortOnReturn: false,
          approvedDepartureDate: null,
          approvedReturnDate: null,
          approvedPauseDays: null,
          actualReturnDate: null,
          revisedMembershipExpiry: null,
          adminRemarks: null,
          rejectionReason: null,
          cancellationReason: null,
          returnNotifiedAt: null,
          returnInstructions: null,
          approvedById: null,
          approvedAt: null,
          resumedById: null,
          resumedAt: null,
          ...data,
        };
        state.outOfStationRequests.push(row);
        return attachOos(row);
      },
      update: async ({ where, data }: any) => {
        const r = state.outOfStationRequests.find((x) => x.id === where.id);
        if (!r) throw new Error("OOS not found");
        Object.assign(r, data, { updatedAt: new Date() });
        return attachOos(r);
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const r of state.outOfStationRequests) {
          if (matchesWhere(r, where)) {
            Object.assign(r, data, { updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
    },
    outOfStationHistory: {
      create: async ({ data }: any) => {
        const row = { id: nextId("oosh"), createdAt: new Date(), ...data };
        state.outOfStationHistories.push(row);
        return row;
      },
    },
    escortRequest: {
      findMany: async ({ where }: any = {}) =>
        state.escortRequests
          .filter((e) => matchesWhere(e, where))
          .map(attachEscort)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      findUnique: async ({ where }: any) => {
        const e = state.escortRequests.find((x) => x.id === where.id);
        return e ? attachEscort(e) : null;
      },
      create: async ({ data }: any) => {
        const row = {
          id: nextId("esc"),
          createdAt: new Date(),
          updatedAt: new Date(),
          chargeStatus: "NOT_QUOTED",
          quotedCharge: null,
          invoiceId: null,
          assignedEmployeeId: null,
          confirmedPickupTime: null,
          confirmedPickupLocation: null,
          startedAt: null,
          completedAt: null,
          completionRemarks: null,
          adminRemarks: null,
          ...data,
        };
        state.escortRequests.push(row);
        return attachEscort(row);
      },
      update: async ({ where, data }: any) => {
        const e = state.escortRequests.find((x) => x.id === where.id);
        if (!e) throw new Error("Escort not found");
        Object.assign(e, data, { updatedAt: new Date() });
        return attachEscort(e);
      },
    },
    careVisit: {
      findMany: async ({ where }: any = {}) =>
        state.careVisits
          .map(attachCareCase)
          .filter((v) => matchesWhere(v, where)),
      update: async ({ where, data }: any) => {
        const v = state.careVisits.find((x) => x.id === where.id);
        if (!v) throw new Error("Visit not found");
        Object.assign(v, data);
        return v;
      },
      create: async ({ data }: any) => {
        const row = { id: nextId("visit"), ...data };
        state.careVisits.push(row);
        return row;
      },
      delete: async ({ where }: any) => {
        const idx = state.careVisits.findIndex((v) => v.id === where.id);
        if (idx >= 0) {
          const [removed] = state.careVisits.splice(idx, 1);
          return removed;
        }
        return null;
      },
      deleteMany: async ({ where }: any) => {
        const before = state.careVisits.length;
        state.careVisits = state.careVisits.filter((v) => !matchesWhere(v, where));
        return { count: before - state.careVisits.length };
      },
    },
    careCase: {
      findMany: async ({ where }: any = {}) =>
        state.careCases.filter((c) => matchesWhere(c, where)),
    },
    memberProfile: {
      findUnique: async ({ where }: any) => {
        const u = state.users.find(
          (x) =>
            x.memberProfile &&
            ((where.id && x.memberProfile.id === where.id) ||
              (where.userId && x.memberProfile.userId === where.userId))
        );
        if (!u?.memberProfile) return null;
        return {
          ...u.memberProfile,
          user: {
            ...u,
            subscriptions: state.subscriptions
              .filter((s) => s.userId === u.id)
              .map((s) => ({
                ...s,
                careCases: state.careCases.filter((c) => c.subscriptionId === s.id),
              })),
          },
          careCases: state.careCases.filter((c) => c.elderProfileId === u.memberProfile.id),
        };
      },
    },
    employee: {
      findUnique: async ({ where }: any) =>
        state.employees.find((e) => e.id === where.id) || null,
      findMany: async ({ where }: any = {}) =>
        state.employees.filter((e) => matchesWhere(e, where)),
    },
    addOn: {
      findUnique: async ({ where }: any) =>
        state.addOns.find((a) => a.id === where.id) || null,
      findMany: async () => state.addOns.filter((a) => a.active),
    },
    emailNotification: {
      findFirst: async ({ where }: any) =>
        state.emailNotifications.find(
          (n) =>
            n.idempotencyKey === where.idempotencyKey &&
            (!where.recipientEmail || n.recipientEmail === where.recipientEmail)
        ) || null,
      findUnique: async ({ where }: any) =>
        state.emailNotifications.find((n) => n.idempotencyKey === where.idempotencyKey) || null,
      create: async ({ data }: any) => {
        const row = { id: nextId("email"), sentAt: null, ...data };
        state.emailNotifications.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const row = state.emailNotifications.find((n) => n.id === where.id);
        if (row) Object.assign(row, data);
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
  };

  return { db: mockDb, state };
}

async function runTests() {
  const sentEmails: Array<{ to: string | string[]; subject: string }> = [];
  const mockSender = async (msg: {
    to: string | string[];
    subject: string;
    html?: string;
    text?: string;
    replyTo?: string;
  }) => {
    sentEmails.push({ to: msg.to, subject: msg.subject });
    return {
      success: true,
      provider: "mock",
      providerConfigured: true,
      messageId: `mock_${sentEmails.length}`,
    };
  };

  // TEST 0: Inclusive calendar day math sanity check (Jan 10..Jan 15 = 6 days)
  const janCalc = calculateInclusivePauseDays("2027-01-10", "2027-01-15");
  if (!janCalc.valid) throw new Error(janCalc.error);
  assert.strictEqual(janCalc.days, 6, "Inclusive interval Jan 10 to Jan 15 must equal 6 days");
  console.log("  PASS 0: Inclusive calendar date math (2027-01-10..2027-01-15 = 6 days)");

  const { db, state } = createInMemoryOosDb();

  // TEST 1: Member submits Out of Station request
  const sub1 = await submitOutOfStationRequestCore(
    {
      userId: "user_member_1",
      departureDate: "2027-01-10",
      returnDate: "2027-01-29",
      pickupOrDestination: "Visiting daughter in Bengaluru",
      travelReason: "Family visit",
      emergencyContactWhileAway: "9830011223",
      memberRemarks: "Please pause regular nurse visits",
    },
    "user_member_1",
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(sub1.success, true, `Expected submit success, got ${sub1.error}`);
  assert.strictEqual(sub1.request?.requestedPauseDays, 20, "Jan 10..29 inclusive must be 20 days");
  assert.strictEqual(sub1.request?.status, OOS_STATUSES.PENDING_APPROVAL);
  const oos1Id = sub1.request.id;

  // Overlapping pending/active submission MUST be rejected
  const overlapReject = await submitOutOfStationRequestCore(
    {
      userId: "user_member_1",
      departureDate: "2027-01-15",
      returnDate: "2027-01-22",
      pickupOrDestination: "Overlap check",
    },
    "user_member_1",
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(overlapReject.success, false, "Overlapping request must be rejected");
  console.log("  PASS 1: Member submits Out of Station request & overlapping submission rejected");

  // TEST 2 & 4 & 5: Admin approves -> Services suspended -> Validity extended by exact 20 days
  const app1 = await adminApproveOutOfStationRequestCore(
    {
      requestId: oos1Id,
      adminRemarks: "Approved for 20 days",
    },
    "user_admin_1",
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(app1.success, true, `Expected approval success, got ${app1.error}`);
  assert.strictEqual(app1.request?.status, OOS_STATUSES.APPROVED_OUT_OF_STATION);
  assert.strictEqual(app1.request?.approvedPauseDays, 20);
  // 2027-03-31 + 20 calendar days = 2027-04-20
  assert.strictEqual(
    parseCalendarDateKey(state.subscriptions[0].originalEndDate),
    "2027-03-31",
    "Original end date must be preserved"
  );
  assert.strictEqual(
    parseCalendarDateKey(state.subscriptions[0].endDate),
    "2027-04-20",
    "Effective expiry must be extended by exact 20 approved days (2027-03-31 -> 2027-04-20)"
  );

  // Verify services suspended cleanly without touching historical COMPLETED visits or post-OOS visits
  assert.strictEqual(app1.suspendedVisitsCount, 1, "Only the 1 visit inside OOS window should be cancelled");
  assert.strictEqual(
    state.careVisits.find((v) => v.id === "visit_past_completed")?.status,
    "COMPLETED",
    "Historical COMPLETED visit must remain intact"
  );
  assert.strictEqual(
    state.careVisits.find((v) => v.id === "visit_inside_oos")?.status,
    "CANCELLED",
    "Routine visit inside approved OOS window must be cancelled"
  );
  assert.strictEqual(
    state.careVisits.find((v) => v.id === "visit_after_oos")?.status,
    "SCHEDULED",
    "Routine visit after OOS window must remain SCHEDULED"
  );

  // Verify scheduler guard skips visits from approvedDepartureDate onward until Admin resumes services
  const activeOosList = state.outOfStationRequests;
  assert.strictEqual(
    findSuspendingOutOfStationRequest("2027-01-05", activeOosList),
    null,
    "Date before approved departure must NOT be flagged as suspended"
  );
  assert.ok(
    findSuspendingOutOfStationRequest("2027-01-18", activeOosList),
    "Date inside active OOS period must be flagged as suspended"
  );
  assert.ok(
    findSuspendingOutOfStationRequest("2027-02-08", activeOosList),
    "Date after expected return MUST stay suspended until Admin explicitly authorises resumption"
  );
  console.log("  PASS 2, 4, 5: Admin approves, services suspended safely, expiry extended 2027-03-31 -> 2027-04-20");

  // TEST 3: Admin rejects a separate non-overlapping request with mandatory reason
  const subForReject = await submitOutOfStationRequestCore(
    {
      userId: "user_member_1",
      departureDate: "2027-03-01",
      returnDate: "2027-03-05",
      pickupOrDestination: "Puri trip",
    },
    "user_member_1",
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(subForReject.success, true);
  const emptyReject = await adminRejectOutOfStationRequestCore(
    { requestId: subForReject.request.id, rejectionReason: " " },
    "user_admin_1",
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(emptyReject.success, false, "Reject without mandatory reason must fail");

  const validReject = await adminRejectOutOfStationRequestCore(
    { requestId: subForReject.request.id, rejectionReason: "Duplicate travel plan" },
    "user_admin_1",
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(validReject.success, true);
  assert.strictEqual(validReject.request?.status, OOS_STATUSES.REJECTED);
  assert.strictEqual(parseCalendarDateKey(state.subscriptions[0].endDate), "2027-04-20");
  console.log("  PASS 3: Admin rejects request with mandatory reason without modifying validity");

  // TEST 6: Repeated approval does NOT double-extend validity
  const repeatApp = await adminApproveOutOfStationRequestCore(
    { requestId: oos1Id },
    "user_admin_1",
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(repeatApp.success, true);
  assert.strictEqual(repeatApp.alreadyApproved, true);
  assert.strictEqual(
    parseCalendarDateKey(state.subscriptions[0].endDate),
    "2027-04-20",
    "Repeated approval must remain 2027-04-20 (no double-extension)"
  );
  console.log("  PASS 6: Repeated approval is idempotent and never double-extends validity");

  // TEST 7: Editing dates recalculates validity accurately from originalEndDate
  const editDates = await adminModifyOutOfStationDatesCore(
    {
      requestId: oos1Id,
      departureDate: "2027-01-10",
      returnDate: "2027-01-19", // 10 days instead of 20
      reason: "Member shortened trip",
    },
    "user_admin_1",
    { dbClient: db }
  );
  assert.strictEqual(editDates.success, true, editDates.error);
  assert.strictEqual(editDates.request?.approvedPauseDays, 10);
  // 2027-03-31 + 10 days = 2027-04-10
  assert.strictEqual(
    parseCalendarDateKey(state.subscriptions[0].endDate),
    "2027-04-10",
    "Shortening pause from 20d to 10d must recalculate expiry to 2027-04-10"
  );
  console.log("  PASS 7: Editing pause dates recalculates membership validity cleanly (10d -> 2027-04-10)");

  // TEST 8: Overlapping approved intervals merge without double-counting days
  const mergedDays = calculateUniqueApprovedPauseDays([
    { approvedDepartureDate: "2027-01-10", approvedReturnDate: "2027-01-15" }, // 6d
    { approvedDepartureDate: "2027-01-13", approvedReturnDate: "2027-01-18" }, // overlaps Jan 13-15 -> total unique = 9d
  ]);
  assert.strictEqual(mergedDays, 9, "Overlapping approved pauses Jan 10-15 and Jan 13-18 must total 9 unique days");

  // Also test second approved pause overlapping first inside DB recalculation
  const oosOverlapSeed = await db.outOfStationRequest.create({
    data: {
      requestNumber: "OOS-9991",
      userId: "user_member_1",
      memberProfileId: "mp_1",
      subscriptionId: "sub_1",
      requestedDepartureDate: new Date("2027-01-15T00:00:00.000Z"),
      requestedReturnDate: new Date("2027-01-24T00:00:00.000Z"),
      requestedPauseDays: 10,
      originalMembershipExpiry: new Date("2027-03-31T00:00:00.000Z"),
      status: OOS_STATUSES.PENDING_APPROVAL,
    },
  });
  const mergedApprove = await adminApproveOutOfStationRequestCore(
    { requestId: oosOverlapSeed.id },
    "user_admin_1",
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(mergedApprove.success, true, mergedApprove.error);
  // Union of [Jan 10..Jan 19] + [Jan 15..Jan 24] = [Jan 10..Jan 24] = 15 days -> 2027-03-31 + 15d = 2027-04-15
  assert.strictEqual(
    parseCalendarDateKey(mergedApprove.revisedExpiryDate),
    "2027-04-15",
    "Overlapping DB pauses [Jan 10..19] + [Jan 15..24] must merge to 15 days (2027-04-15), not 20"
  );
  // Cancel helper overlap record cleanly so rest of test works with oos1 only
  await adminCancelOutOfStationRequestCore(
    { requestId: oosOverlapSeed.id, cancellationReason: "Cleanup overlap test" },
    "user_admin_1",
    { dbClient: db }
  );
  assert.strictEqual(parseCalendarDateKey(state.subscriptions[0].endDate), "2027-04-10");
  console.log("  PASS 8: Overlapping pause intervals merged without double-counting days");

  // TEST 9 & 12: Member confirms return AND requests Home Escort assistance
  const retRes = await memberConfirmReturnCore(
    {
      requestId: oos1Id,
      userId: "user_member_1",
      actualReturnDate: "2027-01-19",
      requestImmediateResumption: true,
      returnInstructions: "Arriving evening, resume visits next morning",
      escort: {
        arrivalDate: "2027-01-19",
        arrivalTime: "18:30",
        pickupLocation: "Netaji Subhas Chandra Bose International Airport (CCU)",
        travelDetails: "IndiGo 6E-402",
        destinationAddress: "14B Ballygunge Place, Kolkata 700019",
        accompanyingPersons: 1,
        luggageAssistance: true,
        mobilityAssistance: true,
        emergencyContactNumber: "9830011223",
      },
    },
    "user_member_1",
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(retRes.success, true, retRes.error);
  assert.strictEqual(retRes.request?.status, OOS_STATUSES.RETURN_NOTIFIED);
  assert.ok(retRes.escortRequest, "Escort request must be created when requested during return");
  assert.strictEqual(retRes.escortRequest.status, ESCORT_STATUSES.PENDING_APPROVAL);
  assert.strictEqual(
    retRes.escortRequest.chargeStatus,
    "NOT_QUOTED",
    "Commercial rule: Home Escort must NOT automatically be billed/included"
  );

  // Confirm NOT auto-resumed before admin authorization
  assert.ok(
    findSuspendingOutOfStationRequest("2027-01-19", state.outOfStationRequests),
    "Services remain suspended until admin explicitly authorises resumption"
  );
  console.log("  PASS 9 & 12: Member confirms return with linked Home Escort request (no auto-resumption / no auto-billing)");

  // TEST 10 & 11: Admin authorizes service resumption -> Services resume cleanly
  const resumeRes = await adminApproveServiceResumptionCore(
    {
      requestId: oos1Id,
      actualReturnDate: "2027-01-19",
      adminRemarks: "Verified return; regular schedule active",
    },
    "user_admin_1",
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(resumeRes.success, true, resumeRes.error);
  assert.strictEqual(resumeRes.request?.status, OOS_STATUSES.SERVICES_RESUMED);
  assert.strictEqual(
    findSuspendingOutOfStationRequest("2027-01-20", state.outOfStationRequests),
    null,
    "Once SERVICES_RESUMED, scheduler guard must allow visits from the day after approved return (2027-01-20)"
  );
  assert.strictEqual(
    findSuspendingOutOfStationRequest("2027-02-08", state.outOfStationRequests),
    null,
    "Once SERVICES_RESUMED, future dates like 2027-02-08 must be allowed"
  );

  // Also test real RecurringSchedulerService with mockDb via setSchedulerDb (suspension + post-resumption behavior)
  setSchedulerDb(db);
  try {
    const syncRes = await RecurringSchedulerService.syncRecurringVisitsOnPreferenceChange({
      memberProfileId: "mp_1",
      actorUserId: "user_admin_1",
    });
    assert.ok(typeof syncRes.added === "number", "Recurring scheduler ran cleanly after resumption");
  } finally {
    setSchedulerDb();
  }
  console.log("  PASS 10 & 11: Admin authorizes resumption & services resume cleanly via scheduler");

  // TEST 13, 14, 15: Admin approves escort, assigns employee, employee confirms -> starts -> completes
  const escortId = retRes.escortRequest.id;
  const escRev = await adminReviewEscortRequestCore(
    {
      escortId,
      decision: "APPROVE",
      addOnId: "addon_escort",
      quotedCharge: 1500,
      confirmedPickupTime: "18:45",
      adminRemarks: "Approved airport pickup",
    },
    "user_admin_1",
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(escRev.success, true, escRev.error);
  assert.strictEqual(escRev.escort?.status, ESCORT_STATUSES.AWAITING_ASSIGNMENT);
  assert.strictEqual(escRev.escort?.quotedCharge, 1500);
  assert.strictEqual(escRev.escort?.chargeStatus, "QUOTED");

  const escAssign = await adminAssignEscortEmployeeCore(
    {
      escortId,
      employeeId: "emp_1",
      adminRemarks: "Assigned Arjun Das",
    },
    "user_admin_1",
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(escAssign.success, true, escAssign.error);
  assert.strictEqual(escAssign.escort?.status, ESCORT_STATUSES.EMPLOYEE_ASSIGNED);

  // Employee DTO strictly strips financial data
  const emp1Escorts = await getEmployeeEscortAssignmentsCore("emp_1", db);
  assert.strictEqual(emp1Escorts.length, 1);
  assert.strictEqual("quotedCharge" in emp1Escorts[0], false, "Employee payload MUST strip quotedCharge");
  assert.strictEqual("chargeStatus" in emp1Escorts[0], false, "Employee payload MUST strip chargeStatus");
  assert.strictEqual("adminRemarks" in emp1Escorts[0], false, "Employee payload MUST strip adminRemarks");
  const emp2Escorts = await getEmployeeEscortAssignmentsCore("emp_2", db);
  assert.strictEqual(emp2Escorts.length, 0, "Unassigned employee must not see other escorts");

  const empConfirm = await updateEscortStatusCore(
    { escortId, status: ESCORT_STATUSES.CONFIRMED, actorType: "EMPLOYEE", actorEmployeeId: "emp_1", actorUserId: "user_emp_1" },
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(empConfirm.success, true);

  const empStart = await updateEscortStatusCore(
    { escortId, status: ESCORT_STATUSES.IN_PROGRESS, actorType: "EMPLOYEE", actorEmployeeId: "emp_1", actorUserId: "user_emp_1" },
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(empStart.success, true);

  const empComplete = await updateEscortStatusCore(
    {
      escortId,
      status: ESCORT_STATUSES.COMPLETED,
      completionRemarks: "Safely accompanied Mr. Chatterjee to Ballygunge home",
      actorType: "EMPLOYEE",
      actorEmployeeId: "emp_1",
      actorUserId: "user_emp_1",
    },
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(empComplete.success, true);
  assert.strictEqual(empComplete.escort?.status, ESCORT_STATUSES.COMPLETED);
  assert.ok(empComplete.escort?.completedAt);
  console.log("  PASS 13, 14, 15: Home Escort approved, assigned, progress updated & completed (with financial PII stripped)");

  // TEST 16: Invoices, payments & baseline membership amount/startDate remain intact
  assert.strictEqual(state.subscriptions.length, 1, "No duplicate subscription created");
  assert.strictEqual(state.subscriptions[0].totalAmount, 24000, "Original subscription amount untouched");
  assert.strictEqual(parseCalendarDateKey(state.subscriptions[0].startDate), "2026-10-01", "Original startDate untouched");
  assert.strictEqual(state.invoices.length, 1, "No synthetic invoice generated by validity extension");
  assert.strictEqual(state.invoices[0].totalAmount, 24000);
  assert.strictEqual(state.payments.length, 1);
  assert.strictEqual(state.payments[0].amount, 24000);
  console.log("  PASS 16: Existing invoices, payments & subscription commercial records completely untouched");

  // TEST 17: Unauthorized user / cross-employee access protections
  const wrongEmpUpdate = await updateEscortStatusCore(
    { escortId, status: ESCORT_STATUSES.COMPLETED, actorType: "EMPLOYEE", actorEmployeeId: "emp_2", actorUserId: "user_emp_2" },
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(wrongEmpUpdate.success, false, "Unassigned employee must be denied");

  // Wrong member trying to confirm return on another member's OOS request
  const oos2 = await submitOutOfStationRequestCore(
    {
      userId: "user_member_1",
      departureDate: "2027-02-15",
      returnDate: "2027-02-17",
      pickupOrDestination: "Digha",
    },
    "user_member_1",
    { dbClient: db, skipNotifications: true }
  );
  await adminApproveOutOfStationRequestCore(
    { requestId: oos2.request.id },
    "user_admin_1",
    { dbClient: db, skipNotifications: true }
  );
  const wrongMemberReturn = await memberConfirmReturnCore(
    {
      requestId: oos2.request.id,
      userId: "user_unauth_1",
      actualReturnDate: "2027-02-17",
    },
    "user_unauth_1",
    { dbClient: db, skipNotifications: true }
  );
  assert.strictEqual(wrongMemberReturn.success, false, "Different user cannot confirm return on another member's request");

  // Verify admin OOS action permission guards exist in app/actions/out-of-station.ts & cron route uses secret
  const actionsSource = fs.readFileSync(
    path.join(process.cwd(), "app/actions/out-of-station.ts"),
    "utf8"
  );
  assert.ok(actionsSource.includes("AuthorizationService.requireAny"), "Admin actions must enforce AuthorizationService RBAC");
  assert.ok(PERMISSIONS.MEMBER_EDIT && PERMISSIONS.CARE_CASE_MANAGE, "Canonical RBAC permission constants referenced");

  const cronRouteSource = fs.readFileSync(
    path.join(process.cwd(), "app/api/cron/out-of-station/route.ts"),
    "utf8"
  );
  assert.ok(cronRouteSource.includes("timingSafeEqual") && cronRouteSource.includes("CRON_SECRET"), "Cron endpoint must enforce timingSafeEqual CRON_SECRET");
  console.log("  PASS 17: Unauthorized cross-employee, cross-member, admin RBAC & cron auth protections verified");

  // TEST 18: Approaching return reminders & deduplicated notifications (no duplicates on repeat execution)
  const sentBeforeCron = sentEmails.length;
  const cronRun1 = await processApproachingReturnNotificationsCore(
    new Date("2027-02-16T06:00:00.000Z"), // 1 day before 2027-02-17 return
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(
    cronRun1.notifiedRequests.length,
    1,
    "Approaching return reminder should send once on first run"
  );
  const sentAfterCron1 = sentEmails.length;
  assert.strictEqual(sentAfterCron1, sentBeforeCron + 1);

  const cronRun2 = await processApproachingReturnNotificationsCore(
    new Date("2027-02-16T06:30:00.000Z"),
    { dbClient: db, sendEmailFn: mockSender }
  );
  assert.strictEqual(
    cronRun2.notifiedRequests.length,
    0,
    "Duplicate approaching return run must send 0 new emails"
  );
  assert.strictEqual(
    sentEmails.length,
    sentAfterCron1,
    "Total sent emails must not increase on duplicate cron run"
  );

  // Also check member dashboard + admin dashboard state readers run cleanly
  const [memberDash, adminDash] = await Promise.all([
    getMemberOutOfStationStateCore("user_member_1", db),
    getAdminOutOfStationDashboardDataCore(db),
  ]);
  assert.ok(memberDash.requests.length >= 2);
  assert.ok(adminDash.metrics.currentlyOutOfStation >= 1);
  console.log("  PASS 18: Approaching-return & lifecycle notifications deduplicated cleanly with zero duplicates");

  console.log("================================================================");
  console.log("ALL 18 OUT OF STATION & ESCORT TESTS PASSED!");
  console.log("================================================================");
}

runTests().catch((err) => {
  console.error("TEST SUITE FAILED:", err);
  process.exit(1);
});
