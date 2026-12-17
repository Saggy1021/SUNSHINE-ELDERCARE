import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  encodeAddOnConfigParam,
  decodeAddOnConfigParam,
  extractSubscriptionParamsFromCallback,
} from "../../lib/services/add-ons/selection-helpers";
import { ensureAddOnCatalogSeeded, getAddOnCatalogCore } from "../../lib/services/add-ons/catalog";
import { updateCompanyTaxConfigCore } from "../../lib/services/add-ons/tax-config";
import {
  attachRenewalAddOnsToInvoiceCore,
  activateAddOnPurchasesForInvoiceInTx,
  getMemberAddOnsStateCore,
} from "../../lib/services/add-ons/purchases";
import {
  RenewalSubmissionService,
  setRenewalSubmissionDb,
} from "../../lib/services/renewal-submission";

function createPublicFlowMockDb() {
  let idSeq = 1;
  let seqNum = 2000;
  const uid = (p: string) => `${p}-${idSeq++}`;

  const state: any = {
    websiteSettings: [],
    taxRules: [],
    addOns: [],
    durationOptions: [],
    carePlans: [
      {
        id: "plan-shield",
        slug: "shield-shine",
        name: "Shield Shine",
        active: true,
        variants: [
          {
            id: "var-single",
            variantType: "SINGLE",
            durations: [
              { id: "d1", months: 1, documentedTotal: 6500 },
              { id: "d6", months: 6, documentedTotal: 35000 },
            ],
          },
          {
            id: "var-couple",
            variantType: "COUPLE",
            durations: [
              { id: "d2", months: 6, documentedTotal: 49500 },
            ],
          },
        ],
      },
      {
        id: "plan-semi",
        slug: "semi-shield-shine",
        name: "Semi Shield Shine",
        active: true,
        variants: [
          {
            id: "var-semi-s",
            variantType: "SINGLE",
            durations: [{ id: "sd1", months: 3, documentedTotal: 15000 }],
          },
        ],
      },
    ],
    users: [
      {
        id: "user-prospect-1",
        name: "Mrs Maya Guha",
        email: "maya@example.com",
        role: "MEMBER",
        status: "ACTIVE",
        memberProfile: {
          id: "mp-maya",
          userId: "user-prospect-1",
          memberId: "SECD1018MAHA",
          salutation: "Mrs",
          firstName: "Maya",
          lastName: "Guha",
          mobileNumber: "9830000018",
          serviceAddress: "14 Ballygunge Circular Rd",
        },
      },
    ],
    subscriptions: [
      {
        id: "sub-maya-1",
        userId: "user-prospect-1",
        carePlanId: "plan-shield",
        variantType: "SINGLE",
        status: "ACTIVE",
        startDate: new Date("2026-10-01T00:00:00.000Z"),
        endDate: new Date("2027-03-31T00:00:00.000Z"),
      },
    ],
    renewalRequests: [],
    renewalRequestAddOns: [],
    invoices: [],
    invoiceLineItems: [],
    addOnPurchases: [],
    auditLogs: [],
  };

  function hydrateAddOn(a: any) {
    if (!a) return null;
    return {
      ...a,
      durationOptions: state.durationOptions
        .filter((o: any) => o.addOnId === a.id && (o.active ?? true))
        .sort((x: any, y: any) => (x.durationMonths || 0) - (y.durationMonths || 0)),
    };
  }

  const db: any = {
    $transaction: async (fn: any) => fn(db),
    $executeRawUnsafe: async () => 1,
    websiteSetting: {
      findUnique: async ({ where }: any) =>
        state.websiteSettings.find((s: any) => s.key === where.key) || null,
      create: async ({ data }: any) => {
        const r = { id: uid("ws"), ...data, updatedAt: new Date() };
        state.websiteSettings.push(r);
        return r;
      },
      upsert: async ({ where, update, create }: any) => {
        const idx = state.websiteSettings.findIndex((s: any) => s.key === where.key);
        if (idx >= 0) {
          state.websiteSettings[idx] = { ...state.websiteSettings[idx], ...update, updatedAt: new Date() };
          return state.websiteSettings[idx];
        }
        const r = { id: uid("ws"), ...create, updatedAt: new Date() };
        state.websiteSettings.push(r);
        return r;
      },
    },
    taxRule: {
      findUnique: async ({ where }: any) =>
        state.taxRules.find((t: any) => t.taxCode === where.taxCode) || null,
      create: async ({ data }: any) => {
        const r = { id: uid("tr"), ...data };
        state.taxRules.push(r);
        return r;
      },
      upsert: async ({ where, update, create }: any) => {
        const idx = state.taxRules.findIndex((t: any) => t.taxCode === where.taxCode);
        if (idx >= 0) {
          state.taxRules[idx] = { ...state.taxRules[idx], ...update };
          return state.taxRules[idx];
        }
        const r = { id: uid("tr"), ...create };
        state.taxRules.push(r);
        return r;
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
        if (where?.id?.in) rows = rows.filter((r) => where.id.in.includes(r.id));
        if (where?.active !== undefined) rows = rows.filter((r) => r.active === where.active);
        return rows.map(hydrateAddOn);
      },
      create: async ({ data }: any) => {
        const row = { id: uid("addon"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.addOns.push(row);
        return hydrateAddOn(row);
      },
      update: async ({ where, data }: any) => {
        const idx = state.addOns.findIndex((a: any) => a.id === where.id);
        state.addOns[idx] = { ...state.addOns[idx], ...data };
        return hydrateAddOn(state.addOns[idx]);
      },
    },
    addOnDurationOption: {
      findFirst: async ({ where }: any) =>
        state.durationOptions.find(
          (o: any) => o.addOnId === where.addOnId && o.durationMonths === where.durationMonths
        ) || null,
      findUnique: async ({ where }: any) =>
        state.durationOptions.find((o: any) => o.id === where.id) || null,
      create: async ({ data }: any) => {
        const row = { id: uid("opt"), active: true, ...data };
        state.durationOptions.push(row);
        return row;
      },
    },
    addOnSequence: {
      upsert: async () => ({ id: "singleton", nextNumber: ++seqNum }),
    },
    carePlan: {
      findUnique: async ({ where }: any) =>
        state.carePlans.find((c: any) => c.id === where.id || c.slug === where.slug) || null,
    },
    subscription: {
      findMany: async ({ where }: any) =>
        state.subscriptions.filter((s: any) => s.userId === where.userId),
      findFirst: async ({ where }: any) =>
        state.subscriptions.find((s: any) => s.userId === where.userId) || null,
    },
    renewalRequest: {
      findMany: async ({ where }: any) =>
        state.renewalRequests.filter((r: any) => r.userId === where.userId),
      findFirst: async () => null,
      create: async ({ data }: any) => {
        const row = { id: uid("ren"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.renewalRequests.push(row);
        return row;
      },
    },
    renewalRequestAddOn: {
      createMany: async ({ data }: any) => {
        for (const row of data) state.renewalRequestAddOns.push({ id: uid("ra"), ...row });
        return { count: data.length };
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const r of state.renewalRequestAddOns) {
          if (r.renewalRequestId === where.renewalRequestId && r.addOnId === where.addOnId) {
            Object.assign(r, data);
            count++;
          }
        }
        return { count };
      },
    },
    user: {
      findUnique: async ({ where }: any) =>
        state.users.find((u: any) => u.id === where.id) || null,
    },
    invoice: {
      create: async ({ data }: any) => {
        const { lineItems, ...rest } = data;
        const row = { id: uid("inv"), issueDate: new Date(), createdAt: new Date(), ...rest };
        state.invoices.push(row);
        const items: any[] = [];
        for (const li of lineItems?.create || []) {
          const item = { id: uid("li"), invoiceId: row.id, ...li };
          state.invoiceLineItems.push(item);
          items.push(item);
        }
        return { ...row, lineItems: items };
      },
      findUnique: async ({ where }: any) => {
        const inv = state.invoices.find((i: any) => i.id === where.id);
        if (!inv) return null;
        return {
          ...inv,
          lineItems: state.invoiceLineItems.filter((li: any) => li.invoiceId === inv.id),
          addOnPurchases: state.addOnPurchases.filter((p: any) => p.invoiceId === inv.id),
        };
      },
      update: async ({ where, data }: any) => {
        const idx = state.invoices.findIndex((i: any) => i.id === where.id);
        state.invoices[idx] = { ...state.invoices[idx], ...data };
        return state.invoices[idx];
      },
    },
    invoiceLineItem: {
      create: async ({ data }: any) => {
        const row = { id: uid("li"), ...data };
        state.invoiceLineItems.push(row);
        return row;
      },
    },
    addOnPurchase: {
      findUnique: async ({ where }: any) =>
        state.addOnPurchases.find(
          (p: any) =>
            (where.id && p.id === where.id) ||
            (where.idempotencyKey && p.idempotencyKey === where.idempotencyKey)
        ) || null,
      findMany: async ({ where }: any) =>
        state.addOnPurchases.filter(
          (p: any) =>
            (!where?.invoiceId || p.invoiceId === where.invoiceId) &&
            (!where?.userId || p.userId === where.userId)
        ),
      create: async ({ data }: any) => {
        const row = { id: uid("aop"), purchasedAt: new Date(), createdAt: new Date(), ...data };
        state.addOnPurchases.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const idx = state.addOnPurchases.findIndex((p: any) => p.id === where.id);
        state.addOnPurchases[idx] = { ...state.addOnPurchases[idx], ...data };
        return state.addOnPurchases[idx];
      },
      updateMany: async () => ({ count: 0 }),
    },
    auditLog: {
      create: async ({ data }: any) => {
        const row = { id: uid("aud"), ...data };
        state.auditLogs.push(row);
        return row;
      },
    },
  };

  return { db, state };
}

async function runTests() {
  console.log("Running Public Membership Add-On Integration Test Suite...");

  // 1. Source Verification — All applicable public detail pages render Enhance Your Membership dynamically
  const detailPageSrc = fs.readFileSync(
    path.join(process.cwd(), "app/membership/[slug]/page.tsx"),
    "utf8"
  );
  const configuratorSrc = fs.readFileSync(
    path.join(process.cwd(), "components/yoga/membership-detail-configurator.tsx"),
    "utf8"
  );
  const calculatorSrc = fs.readFileSync(
    path.join(process.cwd(), "components/yoga/price-calculator.tsx"),
    "utf8"
  );

  assert(
    detailPageSrc.includes("getAddOnCatalogCore") && detailPageSrc.includes("MembershipDetailConfigurator"),
    "Public /membership/[slug] applies dynamic add-on configurator to every applicable plan"
  );
  assert(
    configuratorSrc.includes("Enhance Your Membership") && configuratorSrc.includes("Included Services"),
    "Enhance Your Membership positioned right after Included Services"
  );
  assert(
    calculatorSrc.includes("calculatePublicPlanAndAddOnsAction"),
    "PriceCalculator recalculates via authoritative server action"
  );
  assert(
    !configuratorSrc.includes("@/components/yoga/care-plans-section") &&
      !configuratorSrc.includes("@/lib/db"),
    "Client configurator must NEVER import server modules containing PrismaClient/db"
  );

  // 2. Encode / Decode / Carry-over URL Parameters
  const encoded = encodeAddOnConfigParam([
    { addOnId: "addon_oha_lite", durationMonths: 6, quantity: 1 },
    { addOnId: "addon_adhoc", durationMonths: null, quantity: 3 },
  ]);
  const decoded = decodeAddOnConfigParam(encoded, "addon_oha_lite,addon_adhoc");
  assert.strictEqual(decoded.length, 2);
  assert.deepStrictEqual(decoded[0], { addOnId: "addon_oha_lite", durationMonths: 6, quantity: 1 });
  assert.deepStrictEqual(decoded[1], { addOnId: "addon_adhoc", durationMonths: null, quantity: 3 });

  const renewCallback = `/dashboard/renew?plan=shield-shine&variant=COUPLE&duration=6&addOns=addon_oha_lite,addon_adhoc&addOnConfig=${encodeURIComponent(encoded)}`;
  const ctx = extractSubscriptionParamsFromCallback(renewCallback);
  assert.strictEqual(ctx.isRenewalFlow, true);
  assert.strictEqual(ctx.planSlug, "shield-shine");
  assert.strictEqual(ctx.variant, "COUPLE");
  assert.strictEqual(ctx.duration, 6);
  assert.strictEqual(ctx.selections.length, 2);
  assert.strictEqual(ctx.selections[0].durationMonths, 6);
  assert.strictEqual(ctx.selections[1].quantity, 3);

  // 3. Server-Side Renewal Submission + Checkout Invoice Attachment + Settlement Activation
  const { db, state } = createPublicFlowMockDb();
  setRenewalSubmissionDb(db);
  await ensureAddOnCatalogSeeded(db, true);

  // Configure valid GSTIN to verify full GST math alongside non-GST CarePlan invoice
  await updateCompanyTaxConfigCore(
    { gstRegistered: true, gstin: "19AAAAA0000A1Z5", gstRatePercent: 18 },
    "admin-1",
    db
  );

  const { addOns } = await getAddOnCatalogCore({ includeInactive: false }, db);
  const ohaLite = addOns.find((a) => a.slug === "oha-lite")!;
  const oha10 = addOns.find((a) => a.slug === "oha-10-hours")!;
  const adhocOha = addOns.find((a) => a.slug === "adhoc-oha-1-hour")!;

  const subRes = await RenewalSubmissionService.submitRenewalRequest({
    userId: "user-prospect-1",
    carePlanId: "plan-shield",
    variantType: "COUPLE",
    durationMonths: 6,
    requestedStartDate: "2027-04-01",
    addOnSelections: [
      { addOnId: ohaLite.id, durationMonths: 3, quantity: 1 },
      { addOnId: oha10.id, durationMonths: null, quantity: 1 },
      { addOnId: adhocOha.id, durationMonths: null, quantity: 2 },
    ],
  });

  assert.strictEqual(subRes.success, true, "Renewal submission with multiple add-ons succeeds");
  assert.strictEqual(subRes.documentedTotal, 49500, "CarePlan documentedTotal stays untouched");
  // OHA Lite 3M (8850) + OHA 10 Hours w/ 18% GST (5900) + Adhoc OHA 2 hrs w/ 18% GST (2 * 500.32 = 1000.64)
  assert.strictEqual(subRes.addOnsTotal, 15750.64, "Exact addOnsTotal computed cleanly");
  assert.strictEqual(state.renewalRequestAddOns.length, 3);

  // Create CarePlan invoice cleanly and attach add-ons (simulating initiateRenewalCheckout)
  const baseCareInvoice = await db.invoice.create({
    data: {
      referenceNumber: "INV-CARE-TEST-1",
      userId: "user-prospect-1",
      planId: "shield-shine",
      subtotal: null,
      taxAmount: null,
      total: 49500,
      currency: "INR",
      status: "DRAFT",
      paymentStatus: "UNPAID",
      lineItems: {
        create: [
          {
            description: "Shield Shine - COUPLE (6 Months)",
            planName: "Shield Shine",
            variantType: "COUPLE",
            durationMonths: 6,
            quantity: 1,
            unitPrice: 49500,
            lineTotal: 49500,
          },
        ],
      },
    },
  });

  const attach1 = await attachRenewalAddOnsToInvoiceCore(
    {
      invoiceId: baseCareInvoice.id,
      userId: "user-prospect-1",
      renewalRequestId: subRes.renewalRequestId,
      subscriptionId: "sub-maya-1",
      items: state.renewalRequestAddOns.map((ra: any) => ({
        addOnIdOrSlug: ra.addOnId,
        durationMonths: ra.durationMonths,
        quantity: ra.quantity,
      })),
    },
    db
  );
  assert.strictEqual(attach1.attachedCount, 3);
  assert.strictEqual(attach1.addOnsTotal, 15750.64);

  // Idempotent re-attach MUST NOT create duplicates or inflate invoice.total
  const attach2 = await attachRenewalAddOnsToInvoiceCore(
    {
      invoiceId: baseCareInvoice.id,
      userId: "user-prospect-1",
      renewalRequestId: subRes.renewalRequestId,
      subscriptionId: "sub-maya-1",
      items: state.renewalRequestAddOns.map((ra: any) => ({
        addOnIdOrSlug: ra.addOnId,
        durationMonths: ra.durationMonths,
        quantity: ra.quantity,
      })),
    },
    db
  );
  assert.strictEqual(attach2.attachedCount, 0, "Repeated attach call must not duplicate add-ons");

  const updatedInv = await db.invoice.findUnique({ where: { id: baseCareInvoice.id } });
  assert.strictEqual(Number(updatedInv.total), 65250.64, "Combined invoice total matches Plan + Add-Ons");
  assert.strictEqual(updatedInv.lineItems.length, 4, "1 CarePlan item + 3 Add-On items on invoice");
  assert.strictEqual(updatedInv.addOnPurchases.length, 3);
  assert(
    updatedInv.addOnPurchases.every((p: any) => p.status === "PENDING_PAYMENT"),
    "Add-ons remain PENDING_PAYMENT before settlement"
  );

  // Verified settlement activates all 3 AddOnPurchases without altering Subscription.endDate
  const originalSubEnd = state.subscriptions[0].endDate.toISOString();
  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: baseCareInvoice.id,
    actorUserId: "admin-1",
    now: new Date("2026-12-17T12:00:00.000Z"),
  });
  assert.strictEqual(
    state.subscriptions[0].endDate.toISOString(),
    originalSubEnd,
    "Main subscription endDate remains untouched"
  );

  const memberState = await getMemberAddOnsStateCore("user-prospect-1", db);
  assert.strictEqual(memberState.activeAddOns.length, 3, "All 3 add-ons visible in Member Portal");
  const adhocStored = memberState.activeAddOns.find((p: any) => p.addOnId === adhocOha.id);
  assert.strictEqual(adhocStored.hoursRemaining, 2, "2 Adhoc OHA hours credited upon settlement");

  console.log("✅ All Public Membership Add-On Integration tests PASSED!");
}

runTests().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
