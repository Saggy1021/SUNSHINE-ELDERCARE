import assert from "node:assert";
import {
  ensureAddOnCatalogSeeded,
  getAddOnCatalogCore,
  isAdminOnlyAddOn,
  resolveAddOnServiceHours,
} from "../../lib/services/add-ons/catalog";
import {
  activateAddOnPurchasesForInvoiceInTx,
  createAddOnPurchaseOrderCore,
  getAdminAddOnsDashboardDataCore,
  getMemberAddOnsStateCore,
  previewAddOnQuoteCore,
} from "../../lib/services/add-ons/purchases";
import { createCombinedCheckoutOrderCore } from "../../lib/services/checkout/public-checkout";
import { submitMembershipApplicationCore } from "../../lib/services/applications";
import { carePricingService } from "../../lib/services/care-plans";

function createTestDb() {
  let seqCounter = 3000;
  let idSeq = 1;
  const uid = (prefix: string) => `${prefix}-${idSeq++}`;

  const state: any = {
    websiteSettings: [],
    taxRules: [],
    addOns: [],
    durationOptions: [],
    users: [
      {
        id: "user-member-1",
        name: "Sovona Bhattacharya",
        email: "sovona@example.com",
        role: "MEMBER",
        status: "ACTIVE",
        memberProfile: {
          id: "mp-1",
          userId: "user-member-1",
          memberId: "SECD1017SOYA",
          salutation: "Mrs",
          firstName: "Sovona",
          lastName: "Bhattacharya",
          mobileNumber: "9830000001",
          serviceAddress: "Kolkata",
        },
      },
      {
        id: "user-admin-1",
        name: "Admin",
        email: "info.sunshineeldercare@gmail.com",
        role: "ADMIN",
        status: "ACTIVE",
      },
    ],
    subscriptions: [
      {
        id: "sub-1",
        userId: "user-member-1",
        status: "ACTIVE",
        planName: "Shield Shine",
        startDate: new Date("2026-10-01T00:00:00.000Z"),
        endDate: new Date("2027-03-31T00:00:00.000Z"),
      },
    ],
    carePlans: [{ id: "cp-shield", slug: "shield-shine", name: "Shield Shine", active: true }],
    applications: [],
    applicationAddOns: [],
    applicationAuditLogs: [],
    invoices: [],
    invoiceLineItems: [],
    addOnPurchases: [],
    addOnHourUsageLogs: [],
    addOnRefunds: [],
    payments: [],
    careVisits: [],
    employees: [],
    auditLogs: [],
  };

  function hydrateAddOn(a: any) {
    if (!a) return null;
    return {
      ...a,
      durationOptions: state.durationOptions
        .filter((o: any) => o.addOnId === a.id)
        .sort((x: any, y: any) => (x.durationMonths || 0) - (y.durationMonths || 0)),
    };
  }

  function hydratePurchase(p: any) {
    if (!p) return null;
    const u = state.users.find((x: any) => x.id === p.userId);
    const inv = state.invoices.find((i: any) => i.id === p.invoiceId) || null;
    return {
      ...p,
      user: u ? { ...u, subscriptions: state.subscriptions.filter((s: any) => s.userId === u.id) } : null,
      addOn: hydrateAddOn(state.addOns.find((a: any) => a.id === p.addOnId)),
      durationOption: state.durationOptions.find((o: any) => o.id === p.durationOptionId) || null,
      invoice: inv ? { ...inv, lineItems: state.invoiceLineItems.filter((l: any) => l.invoiceId === inv.id) } : null,
      payments: state.payments.filter((pay: any) => pay.addOnPurchaseId === p.id || pay.invoiceId === p.invoiceId),
      usageLogs: state.addOnHourUsageLogs.filter((l: any) => l.purchaseId === p.id),
      refunds: [],
    };
  }

  const db: any = {
    $transaction: async (fn: any) => fn(db),
    $executeRawUnsafe: async () => 1,
    websiteSetting: {
      findUnique: async ({ where }: any) => state.websiteSettings.find((s: any) => s.key === where.key) || null,
      create: async ({ data }: any) => {
        const rec = { id: uid("ws"), ...data, updatedAt: new Date() };
        state.websiteSettings.push(rec);
        return rec;
      },
    },
    taxRule: {
      findUnique: async ({ where }: any) => state.taxRules.find((r: any) => r.taxCode === where.taxCode) || null,
      create: async ({ data }: any) => {
        const rec = { id: uid("tr"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.taxRules.push(rec);
        return rec;
      },
      upsert: async ({ where, create }: any) => {
        let r = state.taxRules.find((x: any) => x.taxCode === where.taxCode);
        if (!r) {
          r = { id: uid("tr"), ...create };
          state.taxRules.push(r);
        }
        return r;
      },
    },
    addOn: {
      findMany: async ({ where }: any = {}) => {
        let rows = [...state.addOns];
        if (where?.active !== undefined) rows = rows.filter((a: any) => a.active === where.active);
        return rows.sort((a: any, b: any) => (a.sortOrder || 0) - (b.sortOrder || 0)).map(hydrateAddOn);
      },
      findUnique: async ({ where }: any) => {
        const a = state.addOns.find((x: any) => x.id === where.id || x.slug === where.slug);
        return hydrateAddOn(a);
      },
      findFirst: async ({ where }: any) => {
        const orList = where?.OR || [];
        const a = state.addOns.find((x: any) =>
          orList.some((c: any) => (c.id && x.id === c.id) || (c.slug && x.slug === c.slug))
        );
        return hydrateAddOn(a);
      },
      create: async ({ data }: any) => {
        const rec = { id: uid("addon"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.addOns.push(rec);
        return hydrateAddOn(rec);
      },
      update: async ({ where, data }: any) => {
        const row = state.addOns.find((a: any) => a.id === where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return hydrateAddOn(row);
      },
    },
    addOnDurationOption: {
      findUnique: async () => null,
      create: async ({ data }: any) => {
        const rec = { id: uid("opt"), isActive: true, ...data };
        state.durationOptions.push(rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const row = state.durationOptions.find((o: any) => o.id === where.id);
        Object.assign(row, data);
        return row;
      },
    },
    addOnSequence: {
      upsert: async () => ({ id: "AON_SEQ", current: ++seqCounter }),
    },
    carePlan: {
      findUnique: async ({ where }: any) => state.carePlans.find((c: any) => c.slug === where.slug) || null,
      findFirst: async ({ where }: any) => state.carePlans.find((c: any) => !where?.slug || c.slug === where.slug) || null,
    },
    user: {
      findUnique: async ({ where }: any) => {
        const u = state.users.find((x: any) => x.id === where.id);
        if (!u) return null;
        return { ...u, subscriptions: state.subscriptions.filter((s: any) => s.userId === u.id) };
      },
    },
    subscription: {
      findFirst: async ({ where }: any) => state.subscriptions.find((s: any) => s.userId === where.userId) || null,
    },
    membershipApplication: {
      findFirst: async () => null,
      findUnique: async () => null,
      create: async ({ data }: any) => {
        const rec = { id: uid("app"), ...data };
        state.applications.push(rec);
        return rec;
      },
    },
    invoice: {
      findUnique: async ({ where }: any) => {
        const inv = state.invoices.find((i: any) => i.id === where.id || i.idempotencyKey === where.idempotencyKey);
        if (!inv) return null;
        return {
          ...inv,
          lineItems: state.invoiceLineItems.filter((l: any) => l.invoiceId === inv.id),
          addOnPurchases: state.addOnPurchases.filter((p: any) => p.invoiceId === inv.id),
        };
      },
      create: async ({ data }: any) => {
        const { lineItems, ...rest } = data;
        const inv = { id: uid("inv"), ...rest, createdAt: new Date() };
        state.invoices.push(inv);
        for (const li of lineItems?.create || []) {
          state.invoiceLineItems.push({ id: uid("li"), invoiceId: inv.id, ...li });
        }
        return { ...inv, lineItems: state.invoiceLineItems.filter((l: any) => l.invoiceId === inv.id) };
      },
    },
    addOnPurchase: {
      findUnique: async ({ where }: any) => {
        const p = state.addOnPurchases.find((x: any) => x.id === where.id || (where.idempotencyKey && x.idempotencyKey === where.idempotencyKey));
        return hydratePurchase(p);
      },
      findFirst: async () => null,
      findMany: async ({ where }: any = {}) => {
        let rows = [...state.addOnPurchases];
        if (where?.userId) rows = rows.filter((x: any) => x.userId === where.userId);
        if (where?.invoiceId) rows = rows.filter((x: any) => x.invoiceId === where.invoiceId);
        return rows.map(hydratePurchase);
      },
      create: async ({ data }: any) => {
        const rec = { id: uid("pur"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.addOnPurchases.push(rec);
        return hydratePurchase(rec);
      },
      update: async ({ where, data }: any) => {
        const row = state.addOnPurchases.find((x: any) => x.id === where.id);
        Object.assign(row, data);
        return hydratePurchase(row);
      },
      updateMany: async () => ({ count: 0 }),
    },
    addOnRefund: { findMany: async () => [] },
    careVisit: { findMany: async () => [] },
    employee: { findMany: async () => [] },
    payment: { create: async ({ data }: any) => data, update: async () => ({}) },
    auditLog: {
      create: async ({ data }: any) => {
        const rec = { id: uid("aud"), ...data, createdAt: new Date() };
        state.auditLogs.push(rec);
        return rec;
      },
      findMany: async () => [],
    },
  };

  return { db, state };
}

async function runTests() {
  console.log("Running Public Add-On Catalogue Correction & Hour Allocation Suite...");
  const { db, state } = createTestDb();
  await ensureAddOnCatalogSeeded(db, true);

  // 1 & 2. Public catalogue exposes ONLY OHA Lite & OHA (excludes OHA - 10 Hours & Adhoc OHA - 1 Hour)
  const publicCatalog = await getAddOnCatalogCore({ includeInactive: false, publicOnly: true }, db);
  assert.strictEqual(publicCatalog.addOns.length, 2, "Public catalogue must show strictly 2 add-ons");
  assert.deepStrictEqual(
    publicCatalog.addOns.map((a) => a.slug),
    ["oha-lite", "oha"],
    "Only OHA Lite and OHA should be publicly exposed"
  );
  assert.strictEqual(isAdminOnlyAddOn({ slug: "oha-10-hours" }), true);
  assert.strictEqual(isAdminOnlyAddOn({ slug: "adhoc-oha-1-hour" }), true);
  assert.strictEqual(isAdminOnlyAddOn({ slug: "oha-lite" }), false);
  assert.strictEqual(isAdminOnlyAddOn({ slug: "oha" }), false);

  // 3. Public endpoints & APIs reject OHA - 10 Hours and Adhoc OHA - 1 Hour
  for (const blockedSlug of ["oha-10-hours", "adhoc-oha-1-hour"]) {
    const q = await previewAddOnQuoteCore({ addOnIdOrSlug: blockedSlug, allowAdminOnly: false }, db);
    assert.strictEqual(q.success, false, `Public quote preview must reject ${blockedSlug}`);

    const memberCheckoutBlocked = await createAddOnPurchaseOrderCore(
      { userId: "user-member-1", addOnIdOrSlug: blockedSlug, source: "MEMBER_PORTAL" },
      db
    );
    assert.strictEqual(memberCheckoutBlocked.success, false, `Member self-checkout must reject ${blockedSlug}`);
  }

  const origLookup = carePricingService.lookupPrice;
  carePricingService.lookupPrice = async () => ({
    planName: "Shield Shine",
    planSlug: "shield-shine",
    variantType: "SINGLE",
    months: 1,
    monthlyBasePrice: 4000,
    monthlyGst: 720,
    monthlyTotal: 4720,
    hasDiscount: false,
    documentedTotal: 4720,
    discountNote: null,
    services: [],
  });

  const combinedBlocked = await createCombinedCheckoutOrderCore(
    {
      userId: "user-member-1",
      planSlug: "shield-shine",
      variantType: "SINGLE",
      months: 1,
      addOns: [{ addOnIdOrSlug: "oha-10-hours" }],
    },
    db
  );
  assert.strictEqual(combinedBlocked.success, false, "Public combined checkout must reject oha-10-hours");

  const appBlocked = await submitMembershipApplicationCore(
    {
      userId: "user-member-1",
      planSlug: "shield-shine",
      variantType: "SINGLE",
      months: 1,
      addOns: [{ addOnIdOrSlug: "adhoc-oha-1-hour", quantity: 2 }],
    },
    db
  );
  assert.strictEqual(appBlocked.success, false, "Application submission must reject adhoc-oha-1-hour");
  assert.ok(
    (appBlocked.error || "").includes("administrative service"),
    `Unexpected application error message: ${appBlocked.error}`
  );
  carePricingService.lookupPrice = origLookup;

  // 4, 5, 6 & 9. Verify pricing unchanged & exact dedicated hour allocations across all 8 combinations
  const ohaLite = publicCatalog.addOns.find((a) => a.slug === "oha-lite")!;
  const oha = publicCatalog.addOns.find((a) => a.slug === "oha")!;

  assert.strictEqual(ohaLite.defaultHours, 5);
  assert.deepStrictEqual(
    ohaLite.options.map((o) => [o.durationMonths, o.storedTotalAmount, o.hoursIncluded]),
    [
      [1, 2950, 5],
      [3, 8850, 15],
      [6, 17700, 30],
      [12, 35400, 60],
    ],
    "OHA Lite pricing unchanged and grants 5 hrs/month (5, 15, 30, 60)"
  );

  assert.strictEqual(oha.defaultHours, 10);
  assert.deepStrictEqual(
    oha.options.map((o) => [o.durationMonths, o.storedTotalAmount, o.hoursIncluded]),
    [
      [1, 5900, 10],
      [3, 17700, 30],
      [6, 35400, 60],
      [12, 70800, 120],
    ],
    "OHA pricing unchanged and grants 10 hrs/month (10, 30, 60, 120)"
  );

  // Verify backend order creation stores exact allocated hours on AddOnPurchase
  for (const [slug, months, expectedHours] of [
    ["oha-lite", 3, 15],
    ["oha-lite", 6, 30],
    ["oha-lite", 12, 60],
    ["oha", 3, 30],
    ["oha", 6, 60],
    ["oha", 12, 120],
  ] as const) {
    const order = await createAddOnPurchaseOrderCore(
      { userId: "user-member-1", addOnIdOrSlug: slug, durationMonths: months, source: "ADMIN_MANUAL" },
      db
    );
    assert.strictEqual(order.success, true);
    assert.strictEqual(order.purchase.totalHoursPurchased, expectedHours);
    assert.strictEqual(order.purchase.hoursRemaining, expectedHours);
  }

  // 7 & 8. Admin Portal keeps all 4 services & existing member-owned hourly purchases remain visible & intact
  const adminDash = await getAdminAddOnsDashboardDataCore(db);
  assert.strictEqual(adminDash.addOns.length, 4, "Admin portal retains all 4 add-on services");
  const adminOha10Order = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha-10-hours",
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  assert.strictEqual(adminOha10Order.success, true);
  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: adminOha10Order.invoice.id,
    actorUserId: "user-admin-1",
    now: new Date(),
  });

  const memberState = await getMemberAddOnsStateCore("user-member-1", db);
  assert.deepStrictEqual(
    memberState.catalog.map((c: any) => c.slug),
    ["oha-lite", "oha"],
    "Member self-serve catalog hides admin-only hourly services"
  );
  assert.ok(
    memberState.purchases.some((p: any) => p.addOn?.slug === "oha-10-hours" && p.hoursRemaining === 10),
    "Existing member-owned OHA - 10 Hours purchase & balance remain intact and visible"
  );

  // Catalog backfill check without mutating legacy purchase balances
  state.addOns.forEach((a: any) => {
    if (a.slug === "oha-lite" || a.slug === "oha") a.defaultHours = null;
  });
  state.durationOptions.forEach((o: any) => {
    o.hoursIncluded = null;
  });
  const legacyPurchase = {
    id: "pur-legacy-1",
    userId: "user-member-1",
    addOnId: ohaLite.id,
    addOnNameSnapshot: "OHA Lite",
    billingModel: "RECURRING_DURATION",
    durationMonths: 3,
    totalHoursPurchased: null,
    hoursUsed: 0,
    hoursRemaining: null,
    status: "ACTIVE",
  };
  state.addOnPurchases.push(legacyPurchase);

  await ensureAddOnCatalogSeeded(db, true);
  const afterBackfill = await getAddOnCatalogCore({ includeInactive: false, publicOnly: true }, db);
  assert.strictEqual(afterBackfill.addOns[0].defaultHours, 5);
  assert.strictEqual(legacyPurchase.totalHoursPurchased, null, "Existing purchase terms not altered retroactively");

  console.log("✅ All Public Add-On Catalogue Correction & Hour Allocation tests PASSED!");
}

runTests().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
