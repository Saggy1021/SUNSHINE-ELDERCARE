import assert from "node:assert";
import {
  calculateAddOnLineAmounts,
  DEFAULT_COMPANY_TAX_CONFIG,
  getCompanyTaxConfig,
  isValidIndianGstin,
  updateCompanyTaxConfigCore,
} from "../../lib/services/add-ons/tax-config";
import {
  OFFICIAL_ADDON_CATALOG_SEED,
  ensureAddOnCatalogSeeded,
  getAddOnCatalogCore,
  adminUpdateAddOnServiceCore,
  adminUpdateAddOnOptionPricingCore,
} from "../../lib/services/add-ons/catalog";
import {
  createAddOnPurchaseOrderCore,
  activateAddOnPurchasesForInvoiceInTx,
  deductAddOnHoursOnVisitCompletionInTx,
  adminAdjustAddOnHoursCore,
  adminRefundAddOnPurchaseCore,
  getAdminAddOnsDashboardDataCore,
  previewAddOnQuoteCore,
} from "../../lib/services/add-ons/purchases";
import { scheduleAddOnVisitCore } from "../../lib/services/add-ons/scheduling";
import { PdfService } from "../../lib/services/pdf";
import { formatEmployeeVisit } from "../../lib/services/employee-visit-formatter";
import { setSchedulerDb } from "../../lib/services/recurring-scheduler";

function createInMemoryAddOnDb() {
  let seqCounter = 1000;
  let invCounter = 500;
  let idSeq = 1;
  const uid = (prefix: string) => `${prefix}-${idSeq++}`;

  const state: any = {
    websiteSettings: [] as any[],
    taxRules: [] as any[],
    addOns: [] as any[],
    durationOptions: [] as any[],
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
          serviceAddress: "123 Ballygunge Gardens, Kolkata",
          city: "Kolkata",
          nearestLandmark: "Golpark",
        },
      },
      {
        id: "user-admin-1",
        name: "Admin Coordinator",
        email: "admin@sunshineeldercare.in",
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
    elders: [
      {
        id: "elder-1",
        userId: "user-member-1",
        firstName: "Sovona",
        lastName: "Bhattacharya",
        status: "ACTIVE",
        createdAt: new Date(),
      },
    ],
    employees: [
      {
        id: "emp-1",
        employeeId: "EMP101",
        firstName: "Arjun",
        lastName: "Sen",
        status: "ACTIVE",
        designation: "Care Executive",
      },
    ],
    careCases: [
      {
        id: "case-1",
        elderId: "elder-1",
        subscriptionId: "sub-1",
        status: "ACTIVE",
        createdAt: new Date(),
      },
    ],
    careVisits: [] as any[],
    visitAssignments: [] as any[],
    invoices: [] as any[],
    invoiceLineItems: [] as any[],
    addOnPurchases: [] as any[],
    addOnHourUsageLogs: [] as any[],
    addOnRefunds: [] as any[],
    payments: [] as any[],
    auditLogs: [] as any[],
    notifications: [] as any[],
  };

  function hydrateAddOn(a: any) {
    if (!a) return null;
    return {
      ...a,
      durationOptions: state.durationOptions
        .filter((o: any) => o.addOnId === a.id)
        .sort((x: any, y: any) => (x.sortOrder || 0) - (y.sortOrder || 0)),
    };
  }

  function hydratePurchase(p: any) {
    if (!p) return null;
    const u = state.users.find((x: any) => x.id === p.userId);
    const inv = state.invoices.find((i: any) => i.id === p.invoiceId) || null;
    return {
      ...p,
      user: u
        ? {
            ...u,
            elders: state.elders.filter((e: any) => e.userId === u.id),
            subscriptions: state.subscriptions.filter((s: any) => s.userId === u.id),
          }
        : null,
      addOn: state.addOns.find((a: any) => a.id === p.addOnId) || null,
      durationOption: state.durationOptions.find((o: any) => o.id === p.durationOptionId) || null,
      invoice: inv
        ? {
            ...inv,
            payments: state.payments.filter((pay: any) => pay.invoiceId === inv.id),
            lineItems: state.invoiceLineItems.filter((li: any) => li.invoiceId === inv.id),
          }
        : null,
      payments: state.payments.filter((pay: any) => pay.addOnPurchaseId === p.id || (p.invoiceId && pay.invoiceId === p.invoiceId)),
      usageLogs: state.addOnHourUsageLogs
        .filter((l: any) => l.purchaseId === p.id)
        .map((l: any) => ({
          ...l,
          employee: state.employees.find((e: any) => e.id === l.employeeId) || null,
        })),
      refunds: state.addOnRefunds.filter((r: any) => r.purchaseId === p.id),
    };
  }

  const db: any = {
    $transaction: async (fn: any) => fn(db),
    $executeRawUnsafe: async () => 1,
    websiteSetting: {
      findUnique: async ({ where }: any) =>
        state.websiteSettings.find((s: any) => s.key === where.key) || null,
      create: async ({ data }: any) => {
        const row = { id: uid("ws"), ...data, updatedAt: new Date() };
        state.websiteSettings.push(row);
        return row;
      },
      upsert: async ({ where, update, create }: any) => {
        const idx = state.websiteSettings.findIndex((s: any) => s.key === where.key);
        if (idx >= 0) {
          state.websiteSettings[idx] = { ...state.websiteSettings[idx], ...update, updatedAt: new Date() };
          return state.websiteSettings[idx];
        }
        const row = { id: uid("ws"), ...create, updatedAt: new Date() };
        state.websiteSettings.push(row);
        return row;
      },
    },
    taxRule: {
      findUnique: async ({ where }: any) =>
        state.taxRules.find((t: any) => t.taxCode === where.taxCode) || null,
      create: async ({ data }: any) => {
        const row = { id: uid("tr"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.taxRules.push(row);
        return row;
      },
      upsert: async ({ where, update, create }: any) => {
        const idx = state.taxRules.findIndex((t: any) => t.taxCode === where.taxCode);
        if (idx >= 0) {
          state.taxRules[idx] = { ...state.taxRules[idx], ...update, updatedAt: new Date() };
          return state.taxRules[idx];
        }
        const row = { id: uid("tr"), ...create, updatedAt: new Date() };
        state.taxRules.push(row);
        return row;
      },
    },
    addOn: {
      findFirst: async ({ where }: any) => {
        const found = state.addOns.find(
          (a: any) =>
            (!where?.id || a.id === where.id) &&
            (!where?.slug || a.slug === where.slug) &&
            (!where?.OR || where.OR.some((c: any) => (c.id && a.id === c.id) || (c.slug && a.slug === c.slug)))
        );
        return hydrateAddOn(found);
      },
      findUnique: async ({ where }: any) => {
        const found = state.addOns.find((a: any) => (where.id && a.id === where.id) || (where.slug && a.slug === where.slug));
        return hydrateAddOn(found);
      },
      findMany: async ({ where }: any) => {
        let rows = [...state.addOns];
        if (where?.active !== undefined) rows = rows.filter((r) => r.active === where.active);
        if (where?.isAvailable !== undefined) rows = rows.filter((r) => r.isAvailable === where.isAvailable);
        rows.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
        return rows.map(hydrateAddOn);
      },
      create: async ({ data }: any) => {
        const row = { id: uid("addon"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.addOns.push(row);
        return hydrateAddOn(row);
      },
      update: async ({ where, data }: any) => {
        const idx = state.addOns.findIndex((a: any) => a.id === where.id);
        state.addOns[idx] = { ...state.addOns[idx], ...data, updatedAt: new Date() };
        return hydrateAddOn(state.addOns[idx]);
      },
    },
    addOnDurationOption: {
      findFirst: async ({ where }: any) =>
        state.durationOptions.find(
          (o: any) =>
            (!where?.addOnId || o.addOnId === where.addOnId) &&
            (where?.durationMonths === undefined || o.durationMonths === where.durationMonths)
        ) || null,
      findUnique: async ({ where }: any) =>
        state.durationOptions.find((o: any) => o.id === where.id) || null,
      create: async ({ data }: any) => {
        const row = { id: uid("opt"), isActive: true, ...data, createdAt: new Date(), updatedAt: new Date() };
        state.durationOptions.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const idx = state.durationOptions.findIndex((o: any) => o.id === where.id);
        state.durationOptions[idx] = { ...state.durationOptions[idx], ...data, updatedAt: new Date() };
        return state.durationOptions[idx];
      },
    },
    addOnSequence: {
      upsert: async () => {
        seqCounter += 1;
        return { id: "singleton", nextNumber: seqCounter };
      },
    },
    invoiceSequence: {
      upsert: async () => {
        invCounter += 1;
        return { id: "singleton", nextNumber: invCounter };
      },
    },
    user: {
      findUnique: async ({ where }: any) => {
        const u = state.users.find((x: any) => x.id === where.id);
        return u
          ? {
              ...u,
              elders: state.elders.filter((e: any) => e.userId === u.id),
              subscriptions: state.subscriptions.filter((s: any) => s.userId === u.id),
            }
          : null;
      },
    },
    subscription: {
      findFirst: async ({ where }: any) =>
        state.subscriptions.find((s: any) => s.userId === where.userId) || null,
    },
    employee: {
      findUnique: async ({ where }: any) =>
        state.employees.find((e: any) => e.id === where.id) || null,
      findMany: async () => [...state.employees],
    },
    careCase: {
      findFirst: async ({ where }: any) =>
        state.careCases.find(
          (c: any) =>
            (!where?.elderId || c.elderId === where.elderId) &&
            (!where?.subscriptionId || c.subscriptionId === where.subscriptionId) &&
            (!where?.status || c.status === where.status)
        ) || null,
      create: async ({ data }: any) => {
        const row = { id: uid("case"), ...data, createdAt: new Date() };
        state.careCases.push(row);
        return row;
      },
    },
    careVisit: {
      findFirst: async ({ where }: any) =>
        state.careVisits.find((v: any) => {
          if (where?.status?.in && !where.status.in.includes(v.status)) return false;
          if (where?.scheduledStart?.lt && !(new Date(v.scheduledStart) < where.scheduledStart.lt)) return false;
          if (where?.scheduledEnd?.gt && !(new Date(v.scheduledEnd) > where.scheduledEnd.gt)) return false;
          if (where?.OR) {
            const matchesEmp = where.OR.some((clause: any) => {
              if (clause.assignedEmpId && v.assignedEmpId === clause.assignedEmpId) return true;
              return false;
            });
            if (!matchesEmp) return false;
          }
          return true;
        }) || null,
      findUnique: async ({ where }: any) =>
        state.careVisits.find((v: any) => v.id === where.id) || null,
      findMany: async ({ where }: any) =>
        state.careVisits
          .filter((v: any) => (where?.addOnPurchaseId?.not === null ? v.addOnPurchaseId != null : true))
          .map((v: any) => ({
            ...v,
            assignedEmp: state.employees.find((e: any) => e.id === v.assignedEmpId) || null,
            addOnPurchase: state.addOnPurchases.find((p: any) => p.id === v.addOnPurchaseId) || null,
            careCase: {
              ...(state.careCases.find((c: any) => c.id === v.careCaseId) || {}),
              elder: state.elders[0],
            },
          })),
      create: async ({ data }: any) => {
        const row = { id: uid("visit"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.careVisits.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const idx = state.careVisits.findIndex((v: any) => v.id === where.id);
        state.careVisits[idx] = { ...state.careVisits[idx], ...data, updatedAt: new Date() };
        return state.careVisits[idx];
      },
    },
    visitAssignment: {
      create: async ({ data }: any) => {
        const row = { id: uid("va"), ...data };
        state.visitAssignments.push(row);
        return row;
      },
    },
    invoice: {
      create: async ({ data }: any) => {
        const { lineItems, ...rest } = data;
        const row = {
          id: uid("inv"),
          issueDate: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...rest,
        };
        state.invoices.push(row);
        const createdItems: any[] = [];
        for (const li of lineItems?.create || []) {
          const liRow = { id: uid("li"), invoiceId: row.id, ...li };
          state.invoiceLineItems.push(liRow);
          createdItems.push(liRow);
        }
        return { ...row, lineItems: createdItems };
      },
      findUnique: async ({ where }: any) => {
        const inv = state.invoices.find(
          (i: any) => (where.id && i.id === where.id) || (where.invoiceNumber && i.invoiceNumber === where.invoiceNumber)
        );
        if (!inv) return null;
        return {
          ...inv,
          lineItems: state.invoiceLineItems.filter((li: any) => li.invoiceId === inv.id),
          user: state.users.find((u: any) => u.id === inv.userId) || null,
          payments: state.payments.filter((p: any) => p.invoiceId === inv.id),
        };
      },
      update: async ({ where, data }: any) => {
        const idx = state.invoices.findIndex((i: any) => i.id === where.id);
        state.invoices[idx] = { ...state.invoices[idx], ...data, updatedAt: new Date() };
        return state.invoices[idx];
      },
    },
    addOnPurchase: {
      findUnique: async ({ where }: any) => {
        const p = state.addOnPurchases.find(
          (x: any) =>
            (where.id && x.id === where.id) ||
            (where.idempotencyKey && x.idempotencyKey === where.idempotencyKey)
        );
        return hydratePurchase(p);
      },
      findMany: async ({ where }: any) => {
        let rows = [...state.addOnPurchases];
        if (where?.invoiceId) rows = rows.filter((r) => r.invoiceId === where.invoiceId);
        if (where?.userId) rows = rows.filter((r) => r.userId === where.userId);
        if (where?.status?.in) rows = rows.filter((r) => where.status.in.includes(r.status));
        return rows.map(hydratePurchase);
      },
      create: async ({ data }: any) => {
        const row = {
          id: uid("aop"),
          hoursUsed: 0,
          purchasedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.addOnPurchases.push(row);
        return hydratePurchase(row);
      },
      update: async ({ where, data }: any) => {
        const idx = state.addOnPurchases.findIndex((p: any) => p.id === where.id);
        state.addOnPurchases[idx] = { ...state.addOnPurchases[idx], ...data, updatedAt: new Date() };
        return hydratePurchase(state.addOnPurchases[idx]);
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (let i = 0; i < state.addOnPurchases.length; i++) {
          const p = state.addOnPurchases[i];
          if (where?.status && p.status !== where.status) continue;
          if (where?.billingModel && p.billingModel !== where.billingModel) continue;
          if (where?.expiresAt?.lt && !(p.expiresAt && new Date(p.expiresAt) < where.expiresAt.lt)) continue;
          if (where?.expiresAt?.lte && !(p.expiresAt && new Date(p.expiresAt) <= where.expiresAt.lte)) continue;
          state.addOnPurchases[i] = { ...p, ...data };
          count++;
        }
        return { count };
      },
    },
    addOnHourUsageLog: {
      findFirst: async ({ where }: any) =>
        state.addOnHourUsageLogs.find(
          (l: any) =>
            (!where?.purchaseId || l.purchaseId === where.purchaseId) &&
            (!where?.careVisitId || l.careVisitId === where.careVisitId) &&
            (!where?.actionType || l.actionType === where.actionType)
        ) || null,
      create: async ({ data }: any) => {
        const dup = state.addOnHourUsageLogs.find(
          (l: any) =>
            l.purchaseId === data.purchaseId &&
            l.careVisitId &&
            l.careVisitId === data.careVisitId &&
            l.actionType === data.actionType
        );
        if (dup) throw new Error("Unique constraint failed on AddOnHourUsageLog");
        const row = { id: uid("log"), createdAt: new Date(), ...data };
        state.addOnHourUsageLogs.push(row);
        return row;
      },
    },
    addOnRefund: {
      findMany: async () => [...state.addOnRefunds],
      create: async ({ data }: any) => {
        const row = { id: uid("ref"), createdAt: new Date(), ...data };
        state.addOnRefunds.push(row);
        return row;
      },
    },
    payment: {
      update: async ({ where, data }: any) => {
        const idx = state.payments.findIndex((p: any) => p.id === where.id);
        state.payments[idx] = { ...state.payments[idx], ...data };
        return state.payments[idx];
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        const row = { id: uid("aud"), createdAt: new Date(), ...data };
        state.auditLogs.push(row);
        return row;
      },
    },
    notification: {
      create: async ({ data }: any) => {
        const row = { id: uid("notif"), createdAt: new Date(), ...data };
        state.notifications.push(row);
        return row;
      },
    },
  };

  return { db, state };
}

async function runTests() {
  console.log("Running Sunshine Eldercare Add-On Services Ecosystem Test Suite...");
  const { db, state } = createInMemoryAddOnDb();
  setSchedulerDb(db);

  // 1. Catalogue Seed Verification (Exact Pricing Sheet)
  await ensureAddOnCatalogSeeded(db, true);
  const { catalog } = await (async () => {
    const res = await getAddOnCatalogCore({ includeInactive: false }, db);
    return { catalog: res.addOns, taxConfig: res.taxConfig };
  })();

  assert.strictEqual(catalog.length, 4, "All 4 official add-on offerings must be seeded");
  const ohaLite = catalog.find((a: any) => a.slug === "oha-lite");
  const oha = catalog.find((a: any) => a.slug === "oha");
  const oha10 = catalog.find((a: any) => a.slug === "oha-10-hours");
  const adhocOha = catalog.find((a: any) => a.slug === "adhoc-oha-1-hour");

  assert(ohaLite && oha && oha10 && adhocOha, "All 4 slugs present");
  assert.deepStrictEqual(
    ohaLite.options.map((o: any) => [o.durationMonths, Number(o.storedTotalAmount)]),
    [[1, 2950], [3, 8850], [6, 17700], [12, 35400]],
    "OHA Lite pricing matches sheet exactly"
  );
  assert.deepStrictEqual(
    oha.options.map((o: any) => [o.durationMonths, Number(o.storedTotalAmount)]),
    [[1, 5900], [3, 17700], [6, 35400], [12, 70800]],
    "OHA pricing matches sheet exactly"
  );
  assert.strictEqual(Number(oha10.options[0].storedBaseAmount), 5000);
  assert.strictEqual(Number(adhocOha.options[0].storedBaseAmount), 424);

  // 2. Legal Tax Compliance — Default Unregistered Flag & Non-GST Invoice
  const defaultTax = await getCompanyTaxConfig(db);
  assert.strictEqual(defaultTax.gstRegistered, false);
  assert.strictEqual(defaultTax.gstReviewStatus, "PENDING_REVIEW");

  const nonGstQuote: any = await previewAddOnQuoteCore(
    { addOnIdOrSlug: "adhoc-oha-1-hour", quantity: 1 },
    db
  );
  assert.strictEqual(nonGstQuote.success, true);
  assert.strictEqual(nonGstQuote.quote.baseAmount, 424);
  assert.strictEqual(nonGstQuote.quote.taxAmount, 0, "Unregistered business MUST NOT charge GST");
  assert.strictEqual(nonGstQuote.quote.totalAmount, 424);
  assert.strictEqual(nonGstQuote.quote.isGstTaxInvoice, false);

  // Reject bogus/invalid GSTIN
  const invalidGstinRes = await updateCompanyTaxConfigCore(
    {
      gstRegistered: true,
      gstin: "BADGSTIN123",
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(invalidGstinRes.success, false, "Invalid GSTIN format must be rejected");

  // Configure valid verified 15-char GSTIN
  const validGstinRes = await updateCompanyTaxConfigCore(
    {
      gstRegistered: true,
      gstin: "19AAAAA0000A1Z5",
      gstRatePercent: 18,
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(validGstinRes.success, true);

  // Check exact GST math for Adhoc OHA (1 hr & 3 hrs) and OHA 10 Hours
  const adhoc1Quote: any = await previewAddOnQuoteCore({ addOnIdOrSlug: "adhoc-oha-1-hour", quantity: 1 }, db);
  assert.strictEqual(adhoc1Quote.quote.baseAmount, 424);
  assert.strictEqual(adhoc1Quote.quote.taxRate, 18);
  assert.strictEqual(adhoc1Quote.quote.taxAmount, 76.32);
  assert.strictEqual(adhoc1Quote.quote.totalAmount, 500.32);
  assert.strictEqual(adhoc1Quote.quote.isGstTaxInvoice, true);

  const adhoc3Quote: any = await previewAddOnQuoteCore({ addOnIdOrSlug: "adhoc-oha-1-hour", quantity: 3 }, db);
  assert.strictEqual(adhoc3Quote.quote.baseAmount, 1272);
  assert.strictEqual(adhoc3Quote.quote.taxAmount, 228.96);
  assert.strictEqual(adhoc3Quote.quote.totalAmount, 1500.96);

  const oha10Quote: any = await previewAddOnQuoteCore({ addOnIdOrSlug: "oha-10-hours" }, db);
  assert.strictEqual(oha10Quote.quote.baseAmount, 5000);
  assert.strictEqual(oha10Quote.quote.taxAmount, 900);
  assert.strictEqual(oha10Quote.quote.totalAmount, 5900);

  // 3. Purchase Order Creation, Idempotency & Unpaid Protection
  const order1 = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      subscriptionId: "sub-1",
      addOnIdOrSlug: "oha-lite",
      durationMonths: 3,
      idempotencyKey: "idem-oha-lite-3m",
      source: "MEMBER_PORTAL",
    },
    db
  );
  assert.strictEqual(order1.success, true);
  assert.strictEqual(order1.purchase.status, "PENDING_PAYMENT", "Must stay PENDING_PAYMENT before settlement");
  assert.strictEqual(Number(order1.purchase.totalAmount), 8850);

  // Retry same idempotency key returns identical purchase (no duplicate)
  const order1Retry = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      subscriptionId: "sub-1",
      addOnIdOrSlug: "oha-lite",
      durationMonths: 3,
      idempotencyKey: "idem-oha-lite-3m",
    },
    db
  );
  assert.strictEqual(order1Retry.reusedExisting, true);
  assert.strictEqual(order1Retry.purchase.id, order1.purchase.id);

  // Verify settlement activates add-on WITHOUT mutating Subscription.endDate
  const originalSubEnd = state.subscriptions[0].endDate.toISOString();
  const actRes = await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: order1.invoice.id,
    actorUserId: "user-admin-1",
    now: new Date("2026-12-17T10:00:00.000Z"),
  });
  assert.strictEqual(actRes.length, 1);
  assert.strictEqual(actRes[0].status, "ACTIVE");
  assert(actRes[0].expiresAt, "Duration add-on gets independent expiresAt");
  assert.strictEqual(
    state.subscriptions[0].endDate.toISOString(),
    originalSubEnd,
    "Primary membership expiry date MUST remain independent of add-on activation"
  );

  // 4. Historical Purchase Snapshot Immunity when Admin Changes Pricing
  const opt1m = ohaLite.options.find((o: any) => o.durationMonths === 3)!;
  const priceChangeRes = await adminUpdateAddOnOptionPricingCore(
    {
      optionId: opt1m.id,
      baseAmount: 9500,
      taxRate: 0,
      reason: "Annual tariff adjustment",
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(priceChangeRes.success, true);
  const storedOrder1 = state.addOnPurchases.find((p: any) => p.id === order1.purchase.id);
  assert.strictEqual(Number(storedOrder1.totalAmount), 8850, "Historical purchase retains original ₹8,850 price");
  assert(state.auditLogs.some((l: any) => l.action === "ADDON_OPTION_PRICING_UPDATED"), "Price edit audit logged");

  // 5. Hour-Based Add-On Purchase (OHA 10 Hours), Scheduling & Verified Completion Deduction
  const oha10Order = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      subscriptionId: "sub-1",
      addOnIdOrSlug: "oha-10-hours",
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  assert.strictEqual(oha10Order.success, true);
  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: oha10Order.invoice.id,
    actorUserId: "user-admin-1",
    now: new Date("2026-12-17T10:00:00.000Z"),
  });
  const activeOha10 = state.addOnPurchases.find((p: any) => p.id === oha10Order.purchase.id);
  assert.strictEqual(activeOha10.status, "ACTIVE");
  assert.strictEqual(activeOha10.hoursRemaining, 10);

  // Schedule 2.5-hour visit -> hours remain 10 until COMPLETED
  const sched1 = await scheduleAddOnVisitCore(
    {
      purchaseId: activeOha10.id,
      scheduledStart: new Date("2026-12-20T09:00:00.000Z"),
      scheduledEnd: new Date("2026-12-20T11:30:00.000Z"),
      assignedEmpId: "emp-1",
      operationalNotes: "Physiotherapy support",
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(sched1.success, true);
  assert.strictEqual(activeOha10.hoursRemaining, 10, "Scheduling must not deduct hours early");

  // Cancelled visit must NOT deduct hours
  const cancelVisitSched = await scheduleAddOnVisitCore(
    {
      purchaseId: activeOha10.id,
      scheduledStart: new Date("2026-12-21T09:00:00.000Z"),
      scheduledEnd: new Date("2026-12-21T11:00:00.000Z"),
      assignedEmpId: "emp-1",
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(cancelVisitSched.success, true);
  await db.careVisit.update({ where: { id: cancelVisitSched.visit.id }, data: { status: "CANCELLED" } });
  const cancelDeduct = await deductAddOnHoursOnVisitCompletionInTx(db, {
    careVisitId: cancelVisitSched.visit.id,
    actorUserId: "user-admin-1",
  });
  assert.strictEqual(cancelDeduct.deducted, false);
  assert.strictEqual(activeOha10.hoursRemaining, 10);

  // Verified completion deducts 2.5 hrs once; replay is idempotent
  await db.careVisit.update({ where: { id: sched1.visit.id }, data: { status: "COMPLETED" } });
  const compDeduct1 = await deductAddOnHoursOnVisitCompletionInTx(db, {
    careVisitId: sched1.visit.id,
    actorUserId: "user-admin-1",
  });
  assert.strictEqual(compDeduct1.deducted, true);
  assert.strictEqual(compDeduct1.hoursDeducted, 2.5);
  assert.strictEqual(compDeduct1.hoursRemaining, 7.5);

  const compDeductDup = await deductAddOnHoursOnVisitCompletionInTx(db, {
    careVisitId: sched1.visit.id,
    actorUserId: "user-admin-1",
  });
  assert.strictEqual(compDeductDup.deducted, false, "Duplicate completion call must be idempotent");
  const refreshedOha10 = state.addOnPurchases.find((p: any) => p.id === activeOha10.id);
  assert.strictEqual(refreshedOha10.hoursRemaining, 7.5);

  // Negative hour adjustment blocked
  const negAdjust = await adminAdjustAddOnHoursCore(
    { purchaseId: activeOha10.id, hoursDelta: -9, reason: "Test over-deduct" },
    "user-admin-1",
    db
  );
  assert.strictEqual(negAdjust.success, false, "Negative remaining balance must be prevented");

  // 6. Employee Visit Formatter omits Financial PII
  const empVisitFormatted = formatEmployeeVisit({
    ...sched1.visit,
    careCase: { elder: { firstName: "Sovona", lastName: "Bhattacharya", user: { memberProfile: state.users[0].memberProfile } } },
    addOnPurchase: refreshedOha10,
  });
  assert(empVisitFormatted.addOnService, "Employee sees addOnService context");
  assert.strictEqual(empVisitFormatted.addOnService.serviceName, "OHA – 10 Hours");
  assert.strictEqual((empVisitFormatted.addOnService as any).totalAmount, undefined, "Financial amount hidden from employee");
  assert.strictEqual((empVisitFormatted.addOnService as any).baseAmount, undefined, "Base price hidden from employee");

  // 7. PDF Invoice Generation (Non-GST vs GST)
  const pdfSvc = new PdfService();
  const invOha10 = await db.invoice.findUnique({ where: { id: oha10Order.invoice.id } });
  const gstPdfBytes = await pdfSvc.generateInvoicePdf(invOha10);
  assert(gstPdfBytes.length > 500, "GST invoice PDF generated");

  // Also verify admin-only hourly add-ons cannot be purchased directly via customer MEMBER_PORTAL
  const blockedCustomerAdhoc = await createAddOnPurchaseOrderCore(
    { userId: "user-member-1", addOnIdOrSlug: "adhoc-oha-1-hour", quantity: 2, source: "MEMBER_PORTAL" },
    db
  );
  assert.strictEqual(blockedCustomerAdhoc.success, false);

  // Also test unregistered non-GST invoice PDF generation via Admin assignment
  await updateCompanyTaxConfigCore(
    { gstRegistered: false, gstin: null },
    "user-admin-1",
    db
  );
  const adhocNonGstOrder = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "adhoc-oha-1-hour",
      quantity: 2,
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  assert.strictEqual(Number(adhocNonGstOrder.invoice.taxAmount), 0);
  assert.strictEqual(adhocNonGstOrder.invoice.isGstTaxInvoice, false);
  const nonGstPdfBytes = await pdfSvc.generateInvoicePdf(adhocNonGstOrder.invoice);
  assert(nonGstPdfBytes.length > 500, "Non-GST Service Invoice PDF generated cleanly");

  // 8. Refund Handling & Financial Report Reconciliation
  state.payments.push({
    id: "pay-rec-1",
    userId: "user-member-1",
    invoiceId: oha10Order.invoice.id,
    addOnPurchaseId: activeOha10.id,
    provider: "RAZORPAY",
    paymentMethod: "RAZORPAY",
    reference: "pay_oha10_1",
    amount: 5900,
    status: "VERIFIED",
    createdAt: new Date(),
  });

  const refundRes = await adminRefundAddOnPurchaseCore(
    { purchaseId: activeOha10.id, reason: "Member requested refund" },
    "user-admin-1",
    {
      dbClient: db,
      refundRazorpayFn: async () => ({ id: "rfnd_test_123" }),
    }
  );
  assert.strictEqual(refundRes.success, true);
  assert.strictEqual(state.addOnPurchases.find((p: any) => p.id === activeOha10.id).status, "REFUNDED");

  // Reporting checks
  const dashboard = await getAdminAddOnsDashboardDataCore(db);
  assert(dashboard.report.totalPurchases >= 3);
  assert.strictEqual(dashboard.report.totalRefundedAmount, 5900);
  assert.strictEqual(dashboard.report.activeCount, 1);

  // Toggle service availability check
  const toggleRes = await adminUpdateAddOnServiceCore(
    { addOnId: adhocOha.id, active: false },
    "user-admin-1",
    db
  );
  assert.strictEqual(toggleRes.success, true);

  console.log("✅ All Add-On Services Ecosystem unit tests PASSED!");
}

runTests().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
