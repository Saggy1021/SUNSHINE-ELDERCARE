import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  isRenewalRequestActiveForSubscription,
  selectMemberCurrentSubscription,
} from "../../lib/services/renewal-management-filters";
import {
  RenewalSubmissionService,
  setRenewalSubmissionDb,
} from "../../lib/services/renewal-submission";
import { getRenewalManagementDashboardData } from "../../lib/services/renewal-management";

function createInMemoryRenewalDb() {
  let seq = 1;
  const nextId = (p: string) => `${p}_${seq++}`;

  const store = {
    carePlan: [
      {
        id: "plan_shield",
        slug: "shield-shine",
        name: "Shield Shine",
        active: true,
        variants: [
          {
            id: "var_shield_single",
            variantType: "SINGLE",
            monthlyBasePrice: 4800,
            monthlyGst: 864,
            monthlyTotal: 5664,
            durations: [
              { months: 1, documentedTotal: 5664 },
              { months: 3, documentedTotal: 16992 },
              { months: 6, documentedTotal: 33984 },
              { months: 12, documentedTotal: 62870 },
            ],
            services: [],
          },
          {
            id: "var_shield_couple",
            variantType: "COUPLE",
            monthlyBasePrice: 6000,
            monthlyGst: 1080,
            monthlyTotal: 7080,
            durations: [{ months: 12, documentedTotal: 78588 }],
            services: [],
          },
        ],
      },
      {
        id: "plan_semi",
        slug: "semi-shield-shine",
        name: "Semi Shield Shine",
        active: true,
        variants: [
          {
            id: "var_semi_single",
            variantType: "SINGLE",
            monthlyBasePrice: 2750,
            monthlyGst: 495,
            monthlyTotal: 3245,
            durations: [{ months: 12, documentedTotal: 36019 }],
            services: [],
          },
        ],
      },
      {
        id: "plan_demo",
        slug: "internal-razorpay-demo",
        name: "Internal Razorpay Demo Service",
        active: true,
        variants: [
          {
            id: "var_demo_single",
            variantType: "SINGLE",
            monthlyBasePrice: 20,
            monthlyGst: 0,
            monthlyTotal: 20,
            durations: [{ months: 1, documentedTotal: 20 }],
            services: [],
          },
        ],
      },
    ] as any[],
    addOn: [
      { id: "addon_physio", name: "Physiotherapy Visit", price: 1500, active: true },
    ] as any[],
    user: [
      {
        id: "user_tanish",
        name: "Mr Tanish Alam",
        email: "tanishalam1@gmail.com",
        status: "ACTIVE",
        memberProfile: {
          memberId: "SE001",
          salutation: "Mr",
          firstName: "Tanish",
          lastName: "Alam",
          spouseSalutation: null,
          spouseFirstName: null,
          spouseLastName: null,
          enrollmentDate: new Date("2026-11-20T00:00:00.000Z"),
          sponsor: null,
        },
      },
    ] as any[],
    subscription: [
      {
        id: "sub_active_tanish",
        userId: "user_tanish",
        carePlanId: "plan_shield",
        variantType: "SINGLE",
        durationMonths: 12,
        startDate: new Date("2026-11-20T00:00:00.000Z"),
        endDate: new Date("2027-11-19T00:00:00.000Z"),
        status: "ACTIVE",
        createdAt: new Date("2026-11-09T18:13:11.000Z"),
      },
    ] as any[],
    renewalRequest: [
      // Stale abandoned unlinked APPROVED request BEFORE sub_active_tanish started (exact prod root cause!)
      {
        id: "req_stale_nov9",
        userId: "user_tanish",
        currentSubscriptionId: null,
        carePlanId: "plan_shield",
        variantType: "SINGLE",
        durationMonths: 1,
        requestedStartDate: new Date("2026-11-10T00:00:00.000Z"),
        calculatedEndDate: new Date("2026-12-09T00:00:00.000Z"),
        status: "APPROVED",
        requestType: "RENEWAL",
        planName: "Shield Shine",
        documentedTotal: 5664,
        customPrice: null,
        createdAt: new Date("2026-11-09T14:00:08.567Z"),
      },
    ] as any[],
    renewalRequestAddOn: [] as any[],
    payment: [] as any[],
    renewalReminderLog: [] as any[],
  };

  const hydrateCarePlan = (cp: any, variantInclude?: any) => {
    if (!cp) return null;
    let variants = cp.variants;
    const filterVariantType = variantInclude?.where?.variantType;
    if (filterVariantType) {
      variants = variants.filter((v: any) => v.variantType === filterVariantType);
    }
    const filterMonths = variantInclude?.include?.durations?.where?.months;
    return {
      ...cp,
      variants: variants.map((v: any) => ({
        ...v,
        durations: filterMonths
          ? v.durations.filter((d: any) => d.months === filterMonths)
          : v.durations,
      })),
    };
  };

  const dbMock: any = {
    $transaction: async (fn: any) => fn(dbMock),
    carePlan: {
      findUnique: async ({ where, include }: any) => {
        const cp = store.carePlan.find((p) => p.id === where.id || p.slug === where.slug);
        if (!cp) return null;
        return hydrateCarePlan(cp, include?.variants);
      },
    },
    addOn: {
      findMany: async ({ where }: any) =>
        store.addOn.filter(
          (a) =>
            (!where?.id?.in || where.id.in.includes(a.id)) &&
            (where?.active === undefined || a.active === where.active)
        ),
    },
    subscription: {
      findMany: async ({ where }: any) =>
        store.subscription
          .filter((s) => !where?.userId || s.userId === where.userId)
          .map((s) => ({
            ...s,
            carePlan: store.carePlan.find((p) => p.id === s.carePlanId) || null,
            addOns: [],
          })),
    },
    renewalRequest: {
      findMany: async ({ where }: any = {}) =>
        store.renewalRequest
          .filter(
            (r) =>
              (!where?.userId || r.userId === where.userId) &&
              (!where?.status?.in || where.status.in.includes(r.status))
          )
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .map((r) => ({
            ...r,
            user: store.user.find((u) => u.id === r.userId) || null,
          })),
      create: async ({ data }: any) => {
        const created = {
          id: nextId("req"),
          createdAt: new Date("2026-12-07T19:30:00.000Z"),
          updatedAt: new Date("2026-12-07T19:30:00.000Z"),
          ...data,
        };
        store.renewalRequest.push(created);
        return created;
      },
    },
    renewalRequestAddOn: {
      createMany: async ({ data }: any) => {
        for (const row of data) store.renewalRequestAddOn.push(row);
        return { count: data.length };
      },
    },
    payment: {
      findFirst: async ({ where }: any) =>
        store.payment.find((p) => !where?.renewalRequestId || p.renewalRequestId === where.renewalRequestId) || null,
    },
    user: {
      findMany: async () =>
        store.user.map((u) => ({
          ...u,
          subscriptions: store.subscription
            .filter((s) => s.userId === u.id)
            .map((s) => ({
              ...s,
              carePlan: store.carePlan.find((p) => p.id === s.carePlanId) || null,
              renewalReminderLogs: store.renewalReminderLog.filter((l) => l.subscriptionId === s.id),
            })),
          renewalRequests: store.renewalRequest.filter((r) => r.userId === u.id),
        })),
    },
  };

  return { store, dbMock };
}

async function runTests() {
  console.log("================================================================");
  console.log("Sunshine Eldercare — Renewal Submission & Admin Visibility Tests");
  console.log("================================================================");

  const { store, dbMock } = createInMemoryRenewalDb();
  setRenewalSubmissionDb(dbMock);

  // 1. Stale pre-subscription APPROVED request must NOT block current cycle
  const currentSub = selectMemberCurrentSubscription(store.subscription);
  assert.strictEqual(currentSub?.id, "sub_active_tanish");
  assert.strictEqual(
    isRenewalRequestActiveForSubscription(store.renewalRequest[0], currentSub),
    false,
    "Stale unlinked pre-subscription APPROVED request must not block current subscription renewal"
  );
  const initialState = await RenewalSubmissionService.getActiveRenewalStateForUser("user_tanish");
  assert.strictEqual(initialState, null, "Stale Nov 9 request must not surface as current pending renewal");
  console.log("PASS: 1. Stale abandoned pre-subscription request excluded from current cycle");

  // 2. Submit exact production scenario: Shield Shine | SINGLE | 12 Months | 08 Dec 2026 - 07 Dec 2027 | ₹62,870 | Deferred
  const res = await RenewalSubmissionService.submitRenewalRequest({
    userId: "user_tanish",
    carePlanId: "plan_shield",
    variantType: "SINGLE",
    durationMonths: 12,
    requestedStartDate: "2026-12-08",
    addOnIds: ["addon_physio"],
  });
  assert.strictEqual(res.success, true);
  if (res.success) {
    assert.strictEqual(res.status, "SUBMITTED");
    assert.strictEqual(res.planName, "Shield Shine");
    assert.strictEqual(res.variantType, "SINGLE");
    assert.strictEqual(res.durationMonths, 12);
    assert.strictEqual(res.requestedStartDate, "2026-12-08T00:00:00.000Z");
    assert.strictEqual(res.calculatedEndDate, "2027-12-07T00:00:00.000Z");
    assert.strictEqual(res.documentedTotal, 62870);
    assert.strictEqual(res.addOnsTotal, 1500);
    assert.strictEqual(res.requestType, "RENEWAL");
  }
  assert.strictEqual(store.payment.length, 0, "Deferred payment must NOT create Payment records on request submit");
  assert.strictEqual(store.renewalRequestAddOn.length, 1);

  const createdRow = store.renewalRequest.find((r) => r.id !== "req_stale_nov9");
  assert.ok(createdRow);
  assert.strictEqual(createdRow.currentSubscriptionId, "sub_active_tanish");
  assert.strictEqual(createdRow.status, "SUBMITTED");

  // Member dashboard state now shows the newly submitted request
  const activeState = await RenewalSubmissionService.getActiveRenewalStateForUser("user_tanish");
  assert.ok(activeState);
  assert.strictEqual(activeState.renewal.id, createdRow.id);
  console.log("PASS: 2. Deferred renewal submission succeeds with exact dates, price ₹62,870, and add-ons");

  // 3. Duplicate submission / concurrent click prevention
  const dupRes = await RenewalSubmissionService.submitRenewalRequest({
    userId: "user_tanish",
    carePlanId: "plan_shield",
    variantType: "SINGLE",
    durationMonths: 12,
    requestedStartDate: "2026-12-08",
  });
  assert.strictEqual(dupRes.success, false);
  if (!dupRes.success) {
    assert.strictEqual(dupRes.code, "DUPLICATE_ACTIVE_RENEWAL");
    assert.strictEqual(dupRes.existingRenewalId, createdRow.id);
  }
  assert.strictEqual(
    store.renewalRequest.filter((r) => r.id !== "req_stale_nov9").length,
    1,
    "Duplicate submission must not create a second DB row"
  );
  console.log("PASS: 3. Duplicate submission blocked cleanly without duplicate DB rows");

  // 4. Admin visibility via getRenewalManagementDashboardData
  const adminDashboard = await getRenewalManagementDashboardData({
    now: new Date("2026-12-08T04:30:00.000Z"),
    dbClient: dbMock,
  });
  const memberRow = adminDashboard.rows.find((r) => r.userId === "user_tanish");
  assert.ok(memberRow, "Member must appear in admin renewal rows");
  assert.strictEqual(memberRow.renewalStatus, "RENEWAL_REQUESTED");
  assert.strictEqual(memberRow.activeRenewalRequest?.id, createdRow.id);
  assert.ok(
    adminDashboard.submittedRequests.some((r) => r.id === createdRow.id && r.status === "SUBMITTED"),
    "New SUBMITTED request must appear in admin Submitted Renewal Applications table"
  );
  console.log("PASS: 4. Request is immediately visible in Admin Renewal Management dashboard");

  // 5. Validation, retired demo plan block, & mid-cycle downgrade guard
  // Remove active renewal so we can test downgrade/upgrade rules cleanly
  store.renewalRequest = store.renewalRequest.filter((r) => r.id === "req_stale_nov9");

  const demoAttempt = await RenewalSubmissionService.submitRenewalRequest({
    userId: "user_tanish",
    carePlanId: "plan_demo",
    variantType: "SINGLE",
    durationMonths: 1,
    requestedStartDate: "2026-12-08",
  });
  assert.strictEqual(demoAttempt.success, false);
  if (!demoAttempt.success) assert.strictEqual(demoAttempt.code, "VALIDATION_ERROR");

  const downgradeAttempt = await RenewalSubmissionService.submitRenewalRequest({
    userId: "user_tanish",
    carePlanId: "plan_semi",
    variantType: "SINGLE",
    durationMonths: 12,
    requestedStartDate: "2026-12-08",
  });
  assert.strictEqual(downgradeAttempt.success, false);
  if (!downgradeAttempt.success) assert.strictEqual(downgradeAttempt.code, "DOWNGRADE_NOT_ALLOWED");

  const upgradeAttempt = await RenewalSubmissionService.submitRenewalRequest({
    userId: "user_tanish",
    carePlanId: "plan_shield",
    variantType: "COUPLE",
    durationMonths: 12,
    requestedStartDate: "2026-12-08",
  });
  assert.strictEqual(upgradeAttempt.success, true);
  if (upgradeAttempt.success) assert.strictEqual(upgradeAttempt.requestType, "UPGRADE");
  console.log("PASS: 5. Validation, retired demo plan exclusion, mid-cycle downgrade block & upgrade classification");

  // 6. Verify proxy callbackUrl preservation, action session handling, & frontend inline error/confirmation
  const proxySrc = fs.readFileSync(path.join(process.cwd(), "proxy.ts"), "utf-8");
  const actionSrc = fs.readFileSync(path.join(process.cwd(), "app/actions/membership.ts"), "utf-8");
  const workflowSrc = fs.readFileSync(
    path.join(process.cwd(), "components/yoga/member/renewal-workflow.tsx"),
    "utf-8"
  );
  assert.ok(proxySrc.includes("callbackUrl"), "proxy.ts must preserve callbackUrl for /dashboard/renew");
  assert.ok(
    actionSrc.includes('code: "UNAUTHORIZED"') && actionSrc.includes('code: "RATE_LIMIT"'),
    "submitRenewalRequest action must handle expired session and rate limits cleanly"
  );
  assert.ok(
    !workflowSrc.includes("There was an error submitting your request. Please try again.") &&
      workflowSrc.includes("submittingRef") &&
      workflowSrc.includes("Renewal Request Submitted Successfully") &&
      workflowSrc.includes('timeZone: "UTC"'),
    "RenewalWorkflow must use ref submit lock, UTC date formatting, real inline error display, and success screen"
  );
  console.log("PASS: 6. Reminder callback redirect, session expiry handling, & frontend confirmation checks");

  setRenewalSubmissionDb(undefined);
  console.log("\nALL RENEWAL SUBMISSION TESTS PASSED SUCCESSFULLY!");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
