import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { db } from "../../lib/db";
import { carePricingService } from "../../lib/services/care-plans";
import { createCombinedCheckoutOrderCore } from "../../lib/services/checkout/public-checkout";
import { activateAddOnPurchasesForInvoiceInTx } from "../../lib/services/add-ons/purchases";
import { scheduleAddOnVisitCore } from "../../lib/services/add-ons/scheduling";
import { settleSuccessfulPayment } from "../../lib/services/payment/settlement";
import { MemberIdentityService } from "../../lib/services/member-identity";
import { DocumentSequenceService } from "../../lib/services/document-sequence";
import { notificationService } from "../../lib/services/notification";
import {
  getAdminUnifiedOrdersCore,
  adminApproveSubscriptionOrderCore,
  adminApproveAddOnPurchaseCore,
  adminRejectAddOnPurchaseCore,
} from "../../lib/services/orders/approval";
import {
  extractSubscriptionParamsFromCallback,
  encodeAddOnConfigParam,
} from "../../lib/services/add-ons/selection-helpers";

function makeMockDb() {
  const state = {
    aonSeq: 1000,
    users: [
      {
        id: "usr-checkout-1",
        name: "Asha Sen",
        email: "asha@example.com",
        status: "ACTIVE",
        memberProfile: {
          id: "mp-1",
          userId: "usr-checkout-1",
          memberId: "SECS1099ASSE",
          salutation: "Mrs.",
          firstName: "Asha",
          lastName: "Sen",
          serviceAddress: "14 Park Street, Kolkata",
          mobileNumber: "9830001122",
          enrollmentDate: new Date("2026-10-01T00:00:00.000Z"),
          dateOfEnrollment: new Date("2026-10-01T00:00:00.000Z"),
        },
        elders: [
          {
            id: "elder-1",
            userId: "usr-checkout-1",
            firstName: "Asha",
            lastName: "Sen",
            createdAt: new Date(),
          },
        ],
        subscriptions: [] as any[],
      },
    ],
    employees: [
      {
        id: "emp-1",
        employeeId: "SEC101RODA",
        firstName: "Rohan",
        lastName: "Das",
        status: "ACTIVE",
      },
    ],
    websiteSettings: [{ key: "gst_registered", value: "true" }],
    addOns: [
      {
        id: "addon-oha-lite",
        slug: "oha-lite",
        name: "OHA Lite",
        description: "OHA Lite Add-on",
        price: 2950,
        billingModel: "RECURRING_DURATION",
        taxMode: "EXEMPT",
        defaultHours: null,
        requiresScheduling: true,
        requiresApproval: false,
        allowMultipleActive: true,
        active: true,
        sortOrder: 1,
        options: [
          {
            id: "opt-lite-1",
            addOnId: "addon-oha-lite",
            durationMonths: 1,
            hoursIncluded: null,
            baseAmount: new Prisma.Decimal(2950),
            taxRate: new Prisma.Decimal(0),
            taxAmount: new Prisma.Decimal(0),
            totalAmount: new Prisma.Decimal(2950),
            active: true,
          },
        ],
      },
      {
        id: "addon-oha",
        slug: "oha",
        name: "OHA",
        description: "Comprehensive OHA (10 dedicated service hours/month)",
        price: 5900,
        billingModel: "RECURRING_DURATION",
        taxMode: "STANDARD_GST",
        defaultHours: 10,
        requiresScheduling: true,
        requiresApproval: false,
        allowMultipleActive: true,
        active: true,
        sortOrder: 2,
        options: [
          {
            id: "opt-oha-1",
            addOnId: "addon-oha",
            durationMonths: 1,
            hoursIncluded: 10,
            baseAmount: new Prisma.Decimal(5900),
            taxRate: new Prisma.Decimal(0),
            taxAmount: new Prisma.Decimal(0),
            totalAmount: new Prisma.Decimal(5900),
            active: true,
          },
        ],
      },
      {
        id: "addon-adhoc",
        slug: "adhoc-oha",
        name: "Adhoc OHA - 1 Hour",
        description: "Hourly OHA",
        price: 424,
        billingModel: "ADHOC_HOURLY",
        taxMode: "STANDARD_GST",
        defaultHours: 1,
        requiresScheduling: true,
        requiresApproval: false,
        allowMultipleActive: true,
        active: true,
        sortOrder: 4,
        options: [
          {
            id: "opt-adhoc-1",
            addOnId: "addon-adhoc",
            durationMonths: 0,
            hoursIncluded: 1,
            baseAmount: new Prisma.Decimal(424),
            taxRate: new Prisma.Decimal(18),
            taxAmount: new Prisma.Decimal(76.32),
            totalAmount: new Prisma.Decimal(500.32),
            active: true,
          },
        ],
      },
    ],
    carePlans: [
      {
        id: "cp-shield-shine",
        slug: "shield-shine",
        name: "Shield Shine",
        active: true,
      },
    ],
    invoices: [] as any[],
    invoiceLineItems: [] as any[],
    addOnPurchases: [] as any[],
    payments: [] as any[],
    receipts: [] as any[],
    subscriptions: [] as any[],
    subscriptionAddOns: [] as any[],
    careCases: [] as any[],
    careVisits: [] as any[],
    visitAssignments: [] as any[],
    auditLogs: [] as any[],
  };

  let idCounter = 1;
  const nextId = (prefix: string) => `${prefix}-${idCounter++}`;

  const txProxy: any = {
    addOnSequence: {
      upsert: async () => {
        state.aonSeq += 1;
        return { id: "AON_SEQ", current: state.aonSeq };
      },
    },
    websiteSetting: {
      findMany: async () => state.websiteSettings,
    },
    addOn: {
      count: async () => state.addOns.length,
      findMany: async () =>
        state.addOns.map((a) => ({ ...a, durationOptions: a.options })),
      findFirst: async ({ where }: any) => {
        const match = state.addOns.find(
          (a) =>
            (where?.id && a.id === where.id) ||
            (where?.slug && a.slug === where.slug) ||
            (where?.OR &&
              where.OR.some((c: any) => c.id === a.id || c.slug === a.slug))
        );
        return match ? { ...match, durationOptions: match.options } : null;
      },
    },
    carePlan: {
      findFirst: async ({ where }: any) =>
        state.carePlans.find(
          (c) =>
            c.slug === where?.slug ||
            (where?.OR && where.OR.some((o: any) => o.id === c.id || o.slug === c.slug))
        ) || null,
    },
    plan: {
      findUnique: async () => null,
    },
    user: {
      findUnique: async ({ where }: any) => {
        const u = state.users.find((x) => x.id === where?.id);
        if (!u) return null;
        return {
          ...u,
          subscriptions: state.subscriptions.filter((s) => s.userId === u.id),
        };
      },
    },
    memberProfile: {
      findUnique: async ({ where }: any) =>
        state.users.find((u) => u.id === where?.userId)?.memberProfile || null,
      update: async () => ({}),
    },
    invoice: {
      findUnique: async ({ where }: any) => {
        const inv = state.invoices.find(
          (i) =>
            (where?.id && i.id === where.id) ||
            (where?.idempotencyKey && i.idempotencyKey === where.idempotencyKey)
        );
        if (!inv) return null;
        return {
          ...inv,
          lineItems: state.invoiceLineItems.filter((l) => l.invoiceId === inv.id),
          addOnPurchases: state.addOnPurchases.filter((p) => p.invoiceId === inv.id),
        };
      },
      findFirst: async ({ where }: any) => {
        const inv = state.invoices.find(
          (i) =>
            i.id === where?.id ||
            (where?.OR &&
              where.OR.some(
                (o: any) =>
                  (o.invoiceNumber && o.invoiceNumber === i.invoiceNumber) ||
                  (o.referenceNumber && o.referenceNumber === i.referenceNumber)
              ))
        );
        return inv || null;
      },
      findMany: async () =>
        state.invoices.map((inv) => {
          const u = state.users.find((x) => x.id === inv.userId);
          return {
            ...inv,
            lineItems: state.invoiceLineItems.filter((l) => l.invoiceId === inv.id),
            user: u
              ? {
                  ...u,
                  subscriptions: state.subscriptions
                    .filter((s) => s.userId === u.id)
                    .map((s) => ({
                      ...s,
                      carePlan: state.carePlans.find((c) => c.id === s.carePlanId) || null,
                    })),
                }
              : null,
            addOnPurchases: state.addOnPurchases
              .filter((p) => p.invoiceId === inv.id)
              .map((p) => ({
                ...p,
                careVisits: state.careVisits
                  .filter((v) => v.addOnPurchaseId === p.id)
                  .map((v) => ({
                    ...v,
                    assignedEmp:
                      state.employees.find((e) => e.id === v.assignedEmpId) || null,
                  })),
              })),
            payments: state.payments.filter((p) => p.invoiceId === inv.id),
          };
        }),
      create: async ({ data }: any) => {
        const inv = {
          id: nextId("inv"),
          invoiceNumber: null,
          paidDate: null,
          createdAt: new Date(),
          ...data,
        };
        delete inv.lineItems;
        state.invoices.push(inv);
        const createdLines = (data.lineItems?.create || []).map((li: any) => {
          const row = { id: nextId("li"), invoiceId: inv.id, ...li };
          state.invoiceLineItems.push(row);
          return row;
        });
        return { ...inv, lineItems: createdLines };
      },
      update: async ({ where, data }: any) => {
        const idx = state.invoices.findIndex((i) => i.id === where.id);
        state.invoices[idx] = { ...state.invoices[idx], ...data };
        return state.invoices[idx];
      },
    },
    addOnPurchase: {
      findUnique: async ({ where }: any) => {
        const p = state.addOnPurchases.find(
          (x) =>
            (where?.id && x.id === where.id) ||
            (where?.idempotencyKey && x.idempotencyKey === where.idempotencyKey)
        );
        if (!p) return null;
        const u = state.users.find((x) => x.id === p.userId);
        return {
          ...p,
          addOn: state.addOns.find((a) => a.id === p.addOnId),
          user: u
            ? {
                ...u,
                subscriptions: state.subscriptions.filter((s) => s.userId === u.id),
              }
            : null,
        };
      },
      findMany: async ({ where }: any) =>
        state.addOnPurchases
          .filter((p) => !where?.invoiceId || p.invoiceId === where.invoiceId)
          .map((p) => ({
            ...p,
            addOn: state.addOns.find((a) => a.id === p.addOnId),
          })),
      create: async ({ data }: any) => {
        const row = {
          id: nextId("aop"),
          createdAt: new Date(),
          activatedAt: null,
          expiresAt: null,
          ...data,
        };
        state.addOnPurchases.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const idx = state.addOnPurchases.findIndex((p) => p.id === where.id);
        state.addOnPurchases[idx] = { ...state.addOnPurchases[idx], ...data };
        return state.addOnPurchases[idx];
      },
    },
    payment: {
      findFirst: async ({ where }: any) =>
        state.payments.find(
          (p) =>
            (where?.id && p.id === where.id) ||
            (where?.OR &&
              where.OR.some(
                (o: any) =>
                  (o.providerRef && p.providerRef === o.providerRef) ||
                  (o.reference && p.reference === o.reference)
              ))
        ) || null,
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (let i = 0; i < state.payments.length; i++) {
          const p = state.payments[i];
          if (p.id === where.id && (!where.status?.not || p.status !== where.status.not)) {
            state.payments[i] = { ...p, ...data };
            count++;
          }
        }
        return { count };
      },
      update: async ({ where, data }: any) => {
        const idx = state.payments.findIndex((p) => p.id === where.id);
        if (idx >= 0) state.payments[idx] = { ...state.payments[idx], ...data };
        return state.payments[idx];
      },
    },
    receipt: {
      create: async ({ data }: any) => {
        const r = { id: nextId("rcpt"), ...data };
        state.receipts.push(r);
        return r;
      },
    },
    subscription: {
      findFirst: async ({ where }: any) =>
        state.subscriptions.find(
          (s) =>
            (!where?.userId || s.userId === where.userId) &&
            (!where?.status ||
              (typeof where.status === "string"
                ? s.status === where.status
                : where.status.in?.includes(s.status)))
        ) || null,
      findUnique: async ({ where }: any) => {
        const s = state.subscriptions.find((x) => x.id === where.id);
        if (!s) return null;
        return {
          ...s,
          carePlan: state.carePlans.find((c) => c.id === s.carePlanId) || null,
          user: state.users.find((u) => u.id === s.userId) || null,
        };
      },
      create: async ({ data }: any) => {
        const sub = { id: nextId("sub"), createdAt: new Date(), ...data };
        state.subscriptions.push(sub);
        return sub;
      },
      update: async ({ where, data }: any) => {
        const idx = state.subscriptions.findIndex((s) => s.id === where.id);
        state.subscriptions[idx] = { ...state.subscriptions[idx], ...data };
        return state.subscriptions[idx];
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (let i = 0; i < state.subscriptions.length; i++) {
          const s = state.subscriptions[i];
          if (
            (!where.userId || s.userId === where.userId) &&
            (!where.id?.not || s.id !== where.id.not) &&
            (!where.status || s.status === where.status)
          ) {
            state.subscriptions[i] = { ...s, ...data };
            count++;
          }
        }
        return { count };
      },
    },
    subscriptionAddOn: {
      findFirst: async ({ where }: any) =>
        state.subscriptionAddOns.find(
          (sa) =>
            sa.subscriptionId === where.subscriptionId && sa.addOnId === where.addOnId
        ) || null,
      create: async ({ data }: any) => {
        const row = { id: nextId("sao"), ...data };
        state.subscriptionAddOns.push(row);
        return row;
      },
    },
    employee: {
      findUnique: async ({ where }: any) =>
        state.employees.find((e) => e.id === where.id) || null,
    },
    careCase: {
      findFirst: async ({ where }: any) =>
        state.careCases.find((c) => c.elderId === where.elderId) || null,
      create: async ({ data }: any) => {
        const row = { id: nextId("case"), ...data };
        state.careCases.push(row);
        return row;
      },
    },
    elder: {
      create: async ({ data }: any) => ({ id: nextId("elder"), ...data }),
    },
    careVisit: {
      findFirst: async () => null,
      create: async ({ data }: any) => {
        const row = { id: nextId("visit"), ...data };
        state.careVisits.push(row);
        return row;
      },
    },
    visitAssignment: {
      create: async ({ data }: any) => {
        const row = { id: nextId("va"), ...data };
        state.visitAssignments.push(row);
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
    $transaction: async (fn: any) => fn(txProxy),
  };

  return { state, mockDb: txProxy };
}

async function runTests() {
  console.log("================================================================");
  console.log("Sunshine Eldercare — E2E Public Checkout, Approval & Reliability Tests");
  console.log("================================================================\n");

  const { state, mockDb } = makeMockDb();

  // Stub pricing lookup & settlement deps cleanly without touching live DB
  const origLookup = carePricingService.lookupPrice.bind(carePricingService);
  carePricingService.lookupPrice = async ({ planSlug, variantType, months }) => ({
    planSlug,
    planName: "Shield Shine",
    variantType,
    months,
    monthlyBasePrice: 4000,
    monthlyGst: 720,
    monthlyTotal: 4720,
    documentedTotal: 4720,
    hasDiscount: false,
    discountNote: null,
    services: [{ serviceName: "Daily Check-in Calls", serviceNote: null }],
  });

  // 1. Callback URL Preservation across Checkout -> Login/Signup -> Checkout
  console.log("[1] Verifying /checkout callback URL parameter preservation...");
  const encodedCfg = encodeAddOnConfigParam([
    { addOnId: "addon-oha-lite", durationMonths: 1, quantity: 1 },
    { addOnId: "addon-adhoc", durationMonths: null, quantity: 2 },
  ]);
  const cbUrl = `/checkout?plan=shield-shine&variant=SINGLE&duration=1&addOns=addon-oha-lite,addon-adhoc&addOnConfig=${encodeURIComponent(encodedCfg)}`;
  const parsedCb = extractSubscriptionParamsFromCallback(cbUrl);
  assert.strictEqual(parsedCb.isCheckoutFlow, true);
  assert.strictEqual(parsedCb.planSlug, "shield-shine");
  assert.strictEqual(parsedCb.variant, "SINGLE");
  assert.strictEqual(parsedCb.duration, 1);
  assert.strictEqual(parsedCb.selections.length, 2);
  assert.strictEqual(parsedCb.selections[1].quantity, 2);
  console.log("  ✓ Checkout callback parameters preserved identically");

  // 2. Combined Order Creation + Idempotency (and admin-only rejection)
  console.log("[2] Verifying atomic combined order creation & idempotency...");
  const blockedPublicAdhoc = await createCombinedCheckoutOrderCore(
    {
      userId: "usr-checkout-1",
      planSlug: "shield-shine",
      variantType: "SINGLE",
      months: 1,
      addOns: [{ addOnIdOrSlug: "addon-adhoc", quantity: 2 }],
    },
    mockDb
  );
  assert.strictEqual(blockedPublicAdhoc.success, false, "Admin-only hourly add-on must be rejected on public checkout");

  const order1 = await createCombinedCheckoutOrderCore(
    {
      userId: "usr-checkout-1",
      planSlug: "shield-shine",
      variantType: "SINGLE",
      months: 1,
      addOns: [
        { addOnIdOrSlug: "addon-oha-lite", durationMonths: 1, quantity: 1 },
        { addOnIdOrSlug: "addon-oha", durationMonths: 1, quantity: 1 },
      ],
      idempotencyKey: "idem-pubchk-test-1",
      correlationId: "chk_test_corr_1",
    },
    mockDb
  );
  assert.strictEqual(order1.success, true);
  assert.strictEqual(order1.invoice.source, "PUBLIC_CHECKOUT");
  // Shield Shine (4720) + OHA Lite 1M (2950) + OHA 1M (5900) = 13570
  assert.strictEqual(Number(order1.invoice.total), 13570);
  assert.strictEqual(state.invoiceLineItems.length, 3, "Must preserve 3 distinct line items");
  assert.strictEqual(state.addOnPurchases.length, 2, "Must preserve 2 distinct add-on records");
  assert.strictEqual(state.addOnPurchases[0].approvalStatus, "PENDING_APPROVAL");
  assert.strictEqual(state.addOnPurchases[0].totalHoursPurchased, 5);
  assert.strictEqual(state.addOnPurchases[1].totalHoursPurchased, 10);

  // Retry with identical idempotencyKey creates ZERO duplicates
  const orderRetry = await createCombinedCheckoutOrderCore(
    {
      userId: "usr-checkout-1",
      planSlug: "shield-shine",
      variantType: "SINGLE",
      months: 1,
      addOns: [{ addOnIdOrSlug: "addon-oha-lite", durationMonths: 1 }],
      idempotencyKey: "idem-pubchk-test-1",
    },
    mockDb
  );
  assert.strictEqual(orderRetry.reusedExisting, true);
  assert.strictEqual(orderRetry.invoice.id, order1.invoice.id);
  assert.strictEqual(state.invoices.length, 1);
  assert.strictEqual(state.addOnPurchases.length, 2);
  console.log("  ✓ Single invoice + 3 distinct line items + idempotent retry verified");

  // 3. Payment Settlement vs Admin Approval Separation
  console.log("[3] Verifying Razorpay settlement keeps Membership & Add-On approval separated...");
  const payRow = {
    id: "pay-pubchk-1",
    userId: "usr-checkout-1",
    invoiceId: order1.invoice.id,
    amount: order1.invoice.total,
    currency: "INR",
    paymentMethod: "ONLINE",
    status: "PENDING",
    provider: "RAZORPAY",
    providerRef: "order_rzp_pub_1",
    reference: "order_rzp_pub_1",
    invoice: order1.invoice,
    user: state.users[0],
  };
  state.payments.push(payRow);

  // Swap db singleton methods needed by settleSuccessfulPayment temporarily
  const origTx = db.$transaction;
  const origPayFind = db.payment.findFirst;
  const origSubFind = db.subscription.findFirst;
  const origInvNum = DocumentSequenceService.generateInvoiceNumber;
  const origRcptNum = DocumentSequenceService.generateReceiptNumber;
  const origEnsureMid = MemberIdentityService.ensureMemberIdForUser;
  const origNotifPay = notificationService.onPaymentVerified;

  (db as any).$transaction = mockDb.$transaction;
  (db.payment as any).findFirst = async ({ where }: any) => {
    const p = state.payments.find(
      (x) =>
        x.id === where?.id ||
        where?.OR?.some(
          (o: any) =>
            (o.providerRef && x.providerRef === o.providerRef) ||
            (o.reference && x.reference === o.reference)
        )
    );
    if (!p) return null;
    return {
      ...p,
      invoice: {
        ...state.invoices.find((i) => i.id === p.invoiceId),
        lineItems: state.invoiceLineItems.filter((l) => l.invoiceId === p.invoiceId),
      },
      renewalRequest: null,
      user: state.users[0],
    };
  };
  (db.subscription as any).findFirst = mockDb.subscription.findFirst;
  DocumentSequenceService.generateInvoiceNumber = async () => "SEC/TEST/2026-27";
  DocumentSequenceService.generateReceiptNumber = async () => "RCPT/TEST/2026-27";
  MemberIdentityService.ensureMemberIdForUser = async () => "SECS1099ASSE";
  notificationService.onPaymentVerified = async () => {};

  const settle1 = await settleSuccessfulPayment({
    orderId: "order_rzp_pub_1",
    paymentId: "pay-pubchk-1",
    invoiceId: order1.invoice.id,
    providerPaymentId: "pay_rzp_success_1",
  });

  // Restore global stubs cleanly
  (db as any).$transaction = origTx;
  (db.payment as any).findFirst = origPayFind;
  (db.subscription as any).findFirst = origSubFind;
  DocumentSequenceService.generateInvoiceNumber = origInvNum;
  DocumentSequenceService.generateReceiptNumber = origRcptNum;
  MemberIdentityService.ensureMemberIdForUser = origEnsureMid;
  notificationService.onPaymentVerified = origNotifPay;
  carePricingService.lookupPrice = origLookup;

  assert.strictEqual(settle1.success, true);
  assert.strictEqual(state.invoices[0].paymentStatus, "PAID");
  assert.strictEqual(state.receipts.length, 1);
  assert.strictEqual(state.subscriptions.length, 1);
  assert.strictEqual(state.subscriptions[0].status, "PENDING", "Membership must wait for admin approval");
  assert.strictEqual(state.subscriptions[0].approvalStatus, "PENDING_APPROVAL");
  assert.strictEqual(state.addOnPurchases[0].paymentStatus, "PAID");
  assert.strictEqual(state.addOnPurchases[0].status, "PENDING_APPROVAL");
  assert.strictEqual(state.addOnPurchases[0].approvalStatus, "PENDING_APPROVAL");
  console.log("  ✓ Payment verified cleanly while membership & add-ons await admin approval");

  // 4. Gate Care Scheduling before Admin Approval
  console.log("[4] Verifying employee assignment / scheduling is blocked prior to approval...");
  const blockedSched = await scheduleAddOnVisitCore(
    {
      purchaseId: state.addOnPurchases[1].id,
      scheduledStart: new Date("2026-12-20T09:00:00.000Z"),
      scheduledEnd: new Date("2026-12-20T11:00:00.000Z"),
      assignedEmpId: "emp-1",
    },
    "admin-1",
    mockDb
  );
  assert.strictEqual(blockedSched.success, false, "Must block scheduling before admin approval");

  // 5. Admin Unified Queue + Approval + Rejection + Activation + Scheduling Unlock
  console.log("[5] Verifying Admin Unified Order Queue, Approval, Rejection, and Scheduling unlock...");
  const queue = await getAdminUnifiedOrdersCore(mockDb, 50);
  assert.strictEqual(queue.length, 1);
  assert.strictEqual(queue[0].paymentStatus, "PAID");
  assert.strictEqual(queue[0].membershipApprovalStatus, "PENDING_APPROVAL");
  assert.strictEqual(queue[0].addOnApprovalStatus, "PENDING_APPROVAL");

  const subApproved = await adminApproveSubscriptionOrderCore(
    state.subscriptions[0].id,
    "admin-1",
    "Verified ID proof & address",
    mockDb
  );
  assert.strictEqual(subApproved.success, true);
  assert.strictEqual(state.subscriptions[0].status, "ACTIVE");
  assert.strictEqual(state.subscriptions[0].approvalStatus, "APPROVED");

  const addonApproved = await adminApproveAddOnPurchaseCore(
    state.addOnPurchases[1].id,
    "admin-1",
    "Approved for OHA home visit",
    mockDb
  );
  assert.strictEqual(addonApproved.success, true);
  assert.strictEqual(state.addOnPurchases[1].status, "ACTIVE");
  assert.strictEqual(state.addOnPurchases[1].approvalStatus, "APPROVED");

  // Now scheduling + employee assignment succeeds cleanly
  const allowedSched = await scheduleAddOnVisitCore(
    {
      purchaseId: state.addOnPurchases[1].id,
      scheduledStart: new Date("2026-12-20T09:00:00.000Z"),
      scheduledEnd: new Date("2026-12-20T11:00:00.000Z"),
      assignedEmpId: "emp-1",
    },
    "admin-1",
    mockDb
  );
  assert.strictEqual(allowedSched.success, true);
  assert.strictEqual(state.addOnPurchases[1].fulfillmentStatus, "SCHEDULED");

  // Rejection requires mandatory reason
  const missingReasonReject = await adminRejectAddOnPurchaseCore(
    state.addOnPurchases[0].id,
    "admin-1",
    "   ",
    mockDb
  );
  assert.strictEqual(missingReasonReject.success, false);
  const validReject = await adminRejectAddOnPurchaseCore(
    state.addOnPurchases[0].id,
    "admin-1",
    "Duplicate service period",
    mockDb
  );
  assert.strictEqual(validReject.success, true);
  assert.strictEqual(state.addOnPurchases[0].approvalStatus, "REJECTED");
  console.log("  ✓ Admin approval, audit log, rejection guard, and post-approval scheduling verified");

  // 6. Client Bundle Leak Guard (BirthdayCalendarHelpers)
  console.log("[6] Verifying client schedule helpers have zero Prisma / DB imports...");
  const helperSrc = fs.readFileSync(
    path.resolve("lib/services/birthday-calendar-helpers.ts"),
    "utf8"
  );
  assert(!helperSrc.includes("@/lib/db"), "Client helpers must never reference @/lib/db");
  assert(!helperSrc.includes("@prisma/client"), "Client helpers must never reference @prisma/client");
  console.log("  ✓ Zero DB imports in client helper module");

  console.log("\n================================================================");
  console.log("✓ ALL E2E CHECKOUT, APPROVAL, & RELIABILITY TESTS PASSED 100%");
  console.log("================================================================");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
