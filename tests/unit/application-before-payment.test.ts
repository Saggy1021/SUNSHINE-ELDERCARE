import assert from "node:assert";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "../../lib/db";
import { carePricingService } from "../../lib/services/care-plans";
import {
  submitMembershipApplicationCore,
  adminMarkApplicationUnderReviewCore,
  adminRequestAdditionalInfoCore,
  submitAdditionalInfoResponseCore,
  adminModifyApplicationPackageCore,
  acknowledgeModifiedApplicationCore,
  adminApproveApplicationCore,
  adminRejectApplicationCore,
  verifyApplicationPaymentEligibility,
  APPLICATION_STATUS,
} from "../../lib/services/applications";
import { PaymentService } from "../../lib/services/payment";
import { settleSuccessfulPayment } from "../../lib/services/payment/settlement";
import { MemberIdentityService } from "../../lib/services/member-identity";
import { DocumentSequenceService } from "../../lib/services/document-sequence";
import { notificationService } from "../../lib/services/notification";

function createApplicationMockDb() {
  let seqNum = 1000;
  let aonSeq = 1000;
  let idCounter = 1;
  const nextId = (p: string) => `${p}-${idCounter++}`;

  const state = {
    users: [
      {
        id: "usr-app-1",
        name: "Mira Bose",
        email: "mira@example.com",
        status: "ACTIVE",
        memberProfile: {
          id: "mp-app-1",
          userId: "usr-app-1",
          memberId: null,
          salutation: "Mrs.",
          firstName: "Mira",
          lastName: "Bose",
          serviceAddress: "12B Ballygunge Circular Rd, Kolkata",
          mobileNumber: "9830098300",
          enrollmentDate: null,
          dateOfEnrollment: null,
        },
      },
      {
        id: "usr-other-2",
        name: "Other User",
        email: "other@example.com",
        status: "ACTIVE",
        memberProfile: null,
      },
    ],
    websiteSettings: [{ key: "gst_registered", value: "true" }],
    carePlans: [
      { id: "cp-shield", slug: "shield-shine", name: "Shield Shine", active: true },
      { id: "cp-semi", slug: "semi-shield-shine", name: "Semi Shield Shine", active: true },
    ],
    addOns: [
      {
        id: "addon-oha-lite",
        slug: "oha-lite",
        name: "OHA Lite",
        price: 2950,
        billingModel: "RECURRING_DURATION",
        taxMode: "STANDARD_GST",
        defaultHours: null,
        requiresScheduling: true,
        allowMultipleActive: true,
        active: true,
        sortOrder: 1,
        options: [
          {
            id: "opt-lite-1",
            addOnId: "addon-oha-lite",
            durationMonths: 1,
            hoursIncluded: null,
            baseAmount: new Prisma.Decimal(2500),
            taxRate: new Prisma.Decimal(18),
            taxAmount: new Prisma.Decimal(450),
            totalAmount: new Prisma.Decimal(2950),
            active: true,
          },
        ],
      },
      {
        id: "addon-oha",
        slug: "oha",
        name: "OHA",
        price: 5900,
        billingModel: "RECURRING_DURATION",
        taxMode: "STANDARD_GST",
        defaultHours: 10,
        requiresScheduling: true,
        allowMultipleActive: true,
        active: true,
        sortOrder: 2,
        options: [
          {
            id: "opt-oha-1",
            addOnId: "addon-oha",
            durationMonths: 1,
            hoursIncluded: 10,
            baseAmount: new Prisma.Decimal(5000),
            taxRate: new Prisma.Decimal(18),
            taxAmount: new Prisma.Decimal(900),
            totalAmount: new Prisma.Decimal(5900),
            active: true,
          },
        ],
      },
      {
        id: "addon-adhoc",
        slug: "adhoc-oha",
        name: "Adhoc OHA - 1 Hour",
        price: 424,
        billingModel: "ADHOC_HOURLY",
        taxMode: "STANDARD_GST",
        defaultHours: 1,
        requiresScheduling: true,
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
    applications: [] as any[],
    applicationAddOns: [] as any[],
    invoices: [] as any[],
    invoiceLineItems: [] as any[],
    payments: [] as any[],
    receipts: [] as any[],
    subscriptions: [] as any[],
    subscriptionAddOns: [] as any[],
    addOnPurchases: [] as any[],
    auditLogs: [] as any[],
  };

  const txProxy: any = {
    membershipApplicationSequence: {
      upsert: async () => {
        seqNum += 1;
        return { id: "APP_SEQ", current: seqNum };
      },
    },
    addOnSequence: {
      upsert: async () => {
        aonSeq += 1;
        return { id: "AON_SEQ", current: aonSeq };
      },
    },
    websiteSetting: { findMany: async () => state.websiteSettings },
    carePlan: {
      findFirst: async ({ where }: any) =>
        state.carePlans.find(
          (c) =>
            c.slug === where?.slug ||
            where?.OR?.some((o: any) => o.id === c.id || o.slug === c.slug)
        ) || null,
    },
    plan: { findUnique: async () => null },
    addOn: {
      count: async () => state.addOns.length,
      findMany: async () => state.addOns.map((a) => ({ ...a, durationOptions: a.options })),
      findFirst: async ({ where }: any) => {
        const m = state.addOns.find(
          (a) =>
            (where?.id && a.id === where.id) ||
            (where?.slug && a.slug === where.slug) ||
            where?.OR?.some((o: any) => o.id === a.id || o.slug === a.slug)
        );
        return m ? { ...m, durationOptions: m.options } : null;
      },
    },
    user: {
      findUnique: async ({ where }: any) =>
        state.users.find((u) => u.id === where?.id) || null,
    },
    memberProfile: {
      findUnique: async ({ where }: any) =>
        state.users.find((u) => u.id === where?.userId)?.memberProfile || null,
      update: async () => ({}),
    },
    membershipApplication: {
      findUnique: async ({ where }: any) => {
        const a = state.applications.find(
          (x) =>
            (where?.id && x.id === where.id) ||
            (where?.idempotencyKey && x.idempotencyKey === where.idempotencyKey)
        );
        if (!a) return null;
        const u = state.users.find((x) => x.id === a.userId);
        const inv = state.invoices.find((i) => i.applicationId === a.id) || null;
        return {
          ...a,
          user: u,
          addOns: state.applicationAddOns.filter((aa) => aa.applicationId === a.id),
          invoice: inv
            ? {
                ...inv,
                lineItems: state.invoiceLineItems.filter((li) => li.invoiceId === inv.id),
              }
            : null,
        };
      },
      findFirst: async ({ where }: any) => {
        const a = state.applications.find(
          (x) =>
            x.userId === where?.userId &&
            (!where?.status?.in || where.status.in.includes(x.status))
        );
        if (!a) return null;
        return {
          ...a,
          addOns: state.applicationAddOns.filter((aa) => aa.applicationId === a.id),
        };
      },
      create: async ({ data }: any) => {
        const addOnList = data.addOns?.create || [];
        const row = { id: nextId("app"), createdAt: new Date(), ...data };
        delete row.addOns;
        state.applications.push(row);
        const createdAddOns = addOnList.map((ao: any) => {
          const item = { id: nextId("aao"), applicationId: row.id, ...ao };
          state.applicationAddOns.push(item);
          return item;
        });
        return { ...row, addOns: createdAddOns };
      },
      update: async ({ where, data }: any) => {
        const idx = state.applications.findIndex((a) => a.id === where.id);
        const addOnCreate = data.addOns?.create;
        const cleanData = { ...data };
        delete cleanData.addOns;
        state.applications[idx] = { ...state.applications[idx], ...cleanData };
        if (addOnCreate) {
          for (const ao of addOnCreate) {
            state.applicationAddOns.push({
              id: nextId("aao"),
              applicationId: where.id,
              ...ao,
            });
          }
        }
        return {
          ...state.applications[idx],
          addOns: state.applicationAddOns.filter((aa) => aa.applicationId === where.id),
        };
      },
    },
    membershipApplicationAddOn: {
      deleteMany: async ({ where }: any) => {
        state.applicationAddOns = state.applicationAddOns.filter(
          (aa) => aa.applicationId !== where.applicationId
        );
        return { count: 1 };
      },
    },
    invoice: {
      findUnique: async ({ where }: any) => {
        const inv = state.invoices.find((i) => i.id === where?.id);
        if (!inv) return null;
        const app = inv.applicationId
          ? state.applications.find((a) => a.id === inv.applicationId)
          : null;
        return {
          ...inv,
          lineItems: state.invoiceLineItems.filter((l) => l.invoiceId === inv.id),
          application: app
            ? { ...app, addOns: state.applicationAddOns.filter((aa) => aa.applicationId === app.id) }
            : null,
          payments: state.payments.filter(
            (p) =>
              p.invoiceId === inv.id &&
              ["VERIFIED", "VERIFICATION_PENDING"].includes(p.status)
          ),
        };
      },
      create: async ({ data }: any) => {
        const lines = data.lineItems?.create || [];
        const row = { id: nextId("inv"), invoiceNumber: null, createdAt: new Date(), ...data };
        delete row.lineItems;
        state.invoices.push(row);
        const createdLines = lines.map((li: any) => {
          const l = { id: nextId("li"), invoiceId: row.id, ...li };
          state.invoiceLineItems.push(l);
          return l;
        });
        return { ...row, lineItems: createdLines };
      },
      update: async ({ where, data }: any) => {
        const idx = state.invoices.findIndex((i) => i.id === where.id);
        if (idx >= 0) state.invoices[idx] = { ...state.invoices[idx], ...data };
        return state.invoices[idx];
      },
    },
    payment: {
      findFirst: async ({ where }: any) =>
        state.payments.find(
          (p) =>
            (where?.id && p.id === where.id) ||
            where?.OR?.some(
              (o: any) =>
                (o.providerRef && p.providerRef === o.providerRef) ||
                (o.reference && p.reference === o.reference)
            )
        ) || null,
      create: async ({ data }: any) => {
        const p = { id: nextId("pay"), createdAt: new Date(), ...data };
        state.payments.push(p);
        return p;
      },
      update: async ({ where, data }: any) => {
        const idx = state.payments.findIndex((p) => p.id === where.id);
        if (idx >= 0) state.payments[idx] = { ...state.payments[idx], ...data };
        return state.payments[idx];
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (let i = 0; i < state.payments.length; i++) {
          if (state.payments[i].id === where.id && state.payments[i].status !== where.status?.not) {
            state.payments[i] = { ...state.payments[i], ...data };
            count++;
          }
        }
        return { count };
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
        state.subscriptions.find((s) => !where?.userId || s.userId === where.userId) || null,
      create: async ({ data }: any) => {
        const s = { id: nextId("sub"), createdAt: new Date(), ...data };
        state.subscriptions.push(s);
        return s;
      },
      updateMany: async () => ({ count: 0 }),
    },
    subscriptionAddOn: {
      findFirst: async () => null,
      create: async ({ data }: any) => {
        const sa = { id: nextId("sao"), ...data };
        state.subscriptionAddOns.push(sa);
        return sa;
      },
    },
    addOnPurchase: {
      findUnique: async ({ where }: any) =>
        state.addOnPurchases.find((p) => p.idempotencyKey === where?.idempotencyKey) || null,
      findMany: async () => [],
      create: async ({ data }: any) => {
        const row = { id: nextId("aop"), ...data };
        state.addOnPurchases.push(row);
        return row;
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        const l = { id: nextId("audit"), createdAt: new Date(), ...data };
        state.auditLogs.push(l);
        return l;
      },
    },
    $transaction: async (fn: any) => fn(txProxy),
  };

  return { state, mockDb: txProxy };
}

async function runTests() {
  console.log("================================================================");
  console.log("Sunshine Eldercare — Mandatory Pre-Payment Admin Approval Suite");
  console.log("================================================================\n");

  const { state, mockDb } = createApplicationMockDb();

  const origLookup = carePricingService.lookupPrice.bind(carePricingService);
  carePricingService.lookupPrice = async ({ planSlug, variantType, months }) => ({
    planSlug,
    planName: planSlug === "semi-shield-shine" ? "Semi Shield Shine" : "Shield Shine",
    variantType,
    months,
    monthlyBasePrice: 4000,
    monthlyGst: 720,
    monthlyTotal: 4720,
    documentedTotal: planSlug === "semi-shield-shine" ? 3540 * months : 4720 * months,
    hasDiscount: false,
    discountNote: null,
    services: [{ serviceName: "Daily Check-in", serviceNote: null }],
  });

  // Admin-only hourly add-ons cannot be submitted via customer membership applications
  const blockedAppSubmit = await submitMembershipApplicationCore(
    {
      userId: "usr-app-1",
      planSlug: "shield-shine",
      variantType: "SINGLE",
      months: 1,
      addOns: [{ addOnIdOrSlug: "addon-adhoc", quantity: 2 }],
    },
    mockDb
  );
  assert.strictEqual(blockedAppSubmit.success, false);
  assert.ok((blockedAppSubmit.error || "").includes("administrative service"));

  // 1. Customer submits application -> zero invoices / zero Razorpay orders created
  console.log("[1] Customer submits application (zero payable orders or Razorpay sessions)...");
  const submitRes = await submitMembershipApplicationCore(
    {
      userId: "usr-app-1",
      planSlug: "shield-shine",
      variantType: "SINGLE",
      months: 1,
      addOns: [
        { addOnIdOrSlug: "addon-oha-lite", durationMonths: 1, quantity: 1 },
        { addOnIdOrSlug: "addon-oha", durationMonths: 1, quantity: 1 },
      ],
      applicantNotes: "Prefer morning visits",
      idempotencyKey: "app-idem-1",
    },
    mockDb
  );
  assert.strictEqual(submitRes.success, true);
  assert.strictEqual(submitRes.application.status, APPLICATION_STATUS.SUBMITTED);
  assert.strictEqual(state.invoices.length, 0, "NO invoice allowed before approval");
  assert.strictEqual(state.payments.length, 0, "NO payment allowed before approval");
  assert.strictEqual(state.subscriptions.length, 0, "NO subscription activated before payment");

  // 2. Pending / Under Review / Info Requested applications MUST fail eligibility gate
  console.log("[2] Pending, under-review & info-requested applications strictly blocked from payment...");
  const pendingGate = await verifyApplicationPaymentEligibility(
    {
      invoice: {
        id: "inv-fake",
        userId: "usr-app-1",
        total: submitRes.application.proposedTotal,
        status: "ISSUED",
        paymentStatus: "UNPAID",
        application: submitRes.application,
      },
      userId: "usr-app-1",
      paymentToken: "any",
    },
    mockDb
  );
  assert.strictEqual(pendingGate.allowed, false);
  assert.strictEqual((pendingGate as any).code, "APPLICATION_NOT_APPROVED");

  await adminMarkApplicationUnderReviewCore(submitRes.application.id, "admin-1", "Reviewing", mockDb);
  await adminRequestAdditionalInfoCore(submitRes.application.id, "admin-1", "Upload PAN card", mockDb);
  assert.strictEqual(state.applications[0].status, APPLICATION_STATUS.ADDITIONAL_INFO_REQUIRED);

  // Admin cannot approve while additional info is still pending from customer
  const blockedApprove = await adminApproveApplicationCore(
    { applicationId: submitRes.application.id, adminUserId: "admin-1" },
    mockDb
  );
  assert.strictEqual(blockedApprove.success, false);

  await submitAdditionalInfoResponseCore(submitRes.application.id, "usr-app-1", "Uploaded PAN copy", mockDb);
  assert.strictEqual(state.applications[0].status, APPLICATION_STATUS.UNDER_REVIEW);

  // 3. Admin approves -> paymentToken & locked Invoice issued -> Razorpay checkout allowed
  console.log("[3] Admin approval generates locked Invoice + cryptographic paymentToken...");
  const approve1 = await adminApproveApplicationCore(
    { applicationId: submitRes.application.id, adminUserId: "admin-1", adminNotes: "Verified" },
    mockDb
  );
  assert.strictEqual(approve1.success, true);
  assert.strictEqual(state.applications[0].status, APPLICATION_STATUS.APPROVED_PENDING_PAYMENT);
  assert(approve1.paymentToken && approve1.invoice);

  // Wrong owner or invalid token strictly blocked
  const wrongOwner = await verifyApplicationPaymentEligibility(
    { invoice: approve1.invoice, userId: "usr-other-2", paymentToken: approve1.paymentToken },
    mockDb
  );
  assert.strictEqual(wrongOwner.allowed, false);
  assert.strictEqual((wrongOwner as any).code, "UNAUTHORIZED_APPLICATION");

  const badToken = await verifyApplicationPaymentEligibility(
    { invoice: approve1.invoice, userId: "usr-app-1", paymentToken: "tampered_token" },
    mockDb
  );
  assert.strictEqual(badToken.allowed, false);
  assert.strictEqual((badToken as any).code, "INVALID_PAYMENT_TOKEN");

  // Tampered invoice amount rejected
  const tamperedAmount = await verifyApplicationPaymentEligibility(
    {
      invoice: { ...approve1.invoice, total: 100 },
      userId: "usr-app-1",
      paymentToken: approve1.paymentToken,
    },
    mockDb
  );
  assert.strictEqual(tamperedAmount.allowed, false);
  assert.strictEqual((tamperedAmount as any).code, "APPROVED_AMOUNT_MISMATCH");

  // 4. Admin modifies AFTER approval -> requires customer acknowledgement AND fresh admin approval!
  console.log("[4] Post-approval modification invalidates prior token & requires acknowledgement + re-approval...");
  const modRes = await adminModifyApplicationPackageCore(
    {
      applicationId: submitRes.application.id,
      adminUserId: "admin-1",
      planSlug: "semi-shield-shine",
      variantType: "COUPLE",
      months: 3,
      addOns: [{ addOnIdOrSlug: "addon-oha-lite", durationMonths: 1, quantity: 1 }],
      adminNotes: "Switched to Couple 3M per phone call",
    },
    mockDb
  );
  assert.strictEqual(modRes.success, true);
  assert.strictEqual(modRes.wasPreviouslyApproved, true);
  assert.strictEqual(
    state.applications[0].status,
    APPLICATION_STATUS.MODIFIED_PENDING_ACKNOWLEDGEMENT
  );
  assert.strictEqual(state.applications[0].paymentToken, null, "Old paymentToken must be wiped");
  assert.strictEqual(state.invoices[0].status, "VOID", "Superseded invoice must be voided");

  // Old token fails immediately
  const staleGate = await verifyApplicationPaymentEligibility(
    {
      invoice: state.invoices[0],
      userId: "usr-app-1",
      paymentToken: approve1.paymentToken,
    },
    mockDb
  );
  assert.strictEqual(staleGate.allowed, false);

  // Admin cannot skip customer acknowledgement
  const skipAckApprove = await adminApproveApplicationCore(
    { applicationId: submitRes.application.id, adminUserId: "admin-1" },
    mockDb
  );
  assert.strictEqual(skipAckApprove.success, false);

  // Customer acknowledges -> status becomes UNDER_REVIEW -> admin approves again
  await acknowledgeModifiedApplicationCore(submitRes.application.id, "usr-app-1", mockDb);
  assert.strictEqual(state.applications[0].status, APPLICATION_STATUS.UNDER_REVIEW);

  const approve2 = await adminApproveApplicationCore(
    { applicationId: submitRes.application.id, adminUserId: "admin-1" },
    mockDb
  );
  assert.strictEqual(approve2.success, true);
  assert.strictEqual(state.applications[0].status, APPLICATION_STATUS.APPROVED_PENDING_PAYMENT);

  // 5. Expired approval strictly rejected
  console.log("[5] Expired approval window rejected by PaymentService & eligibility gate...");
  const expiredGate = await verifyApplicationPaymentEligibility(
    {
      invoice: approve2.invoice,
      userId: "usr-app-1",
      paymentToken: approve2.paymentToken,
      now: new Date(Date.now() + 10 * 86_400_000),
    },
    mockDb
  );
  assert.strictEqual(expiredGate.allowed, false);
  assert.strictEqual((expiredGate as any).code, "APPROVAL_EXPIRED");

  // 6. PaymentService.createCheckoutSession + settleSuccessfulPayment end-to-end activation
  console.log("[6] Verifying PaymentService + Razorpay settlement activates ONLY approved products...");
  const origDbMethods = {
    invoiceFindUnique: db.invoice.findUnique,
    invoiceUpdate: db.invoice.update,
    appFindUnique: (db as any).membershipApplication.findUnique,
    appUpdate: (db as any).membershipApplication.update,
    payCreate: db.payment.create,
    payFindFirst: db.payment.findFirst,
    subFindFirst: db.subscription.findFirst,
    tx: db.$transaction,
    invSeq: DocumentSequenceService.generateInvoiceNumber,
    rcptSeq: DocumentSequenceService.generateReceiptNumber,
    mid: MemberIdentityService.ensureMemberIdForUser,
    notif: notificationService.onPaymentVerified,
  };

  (db.invoice as any).findUnique = mockDb.invoice.findUnique;
  (db.invoice as any).update = mockDb.invoice.update;
  (db as any).membershipApplication.findUnique = mockDb.membershipApplication.findUnique;
  (db as any).membershipApplication.update = mockDb.membershipApplication.update;
  (db.payment as any).create = mockDb.payment.create;
  (db.payment as any).findFirst = mockDb.payment.findFirst;
  (db.subscription as any).findFirst = mockDb.subscription.findFirst;
  (db as any).$transaction = mockDb.$transaction;
  DocumentSequenceService.generateInvoiceNumber = async () => "SEC/APP/2026-27";
  DocumentSequenceService.generateReceiptNumber = async () => "RCPT/APP/2026-27";
  MemberIdentityService.ensureMemberIdForUser = async () => "SECD1088MIBO";
  notificationService.onPaymentVerified = async () => {};

  const mockAdapter = {
    createCheckoutSession: async () => ({
      checkoutUrl: "https://rzp.test/pay",
      providerOrderId: "order_app_rzp_999",
      amount: Math.round(Number(approve2.invoice.total) * 100),
      currency: "INR",
    }),
    verifyWebhook: async () => true,
  };
  const paymentSvc = new PaymentService(mockAdapter);

  // Direct session attempt WITHOUT paymentToken fails closed!
  await assert.rejects(
    paymentSvc.createCheckoutSession({
      userId: "usr-app-1",
      invoiceId: approve2.invoice.id,
      successUrl: "https://www.sunshineeldercare.in/dashboard",
      cancelUrl: "https://www.sunshineeldercare.in/checkout",
    }),
    /INVALID_PAYMENT_TOKEN/
  );

  // Authorized session creation with valid paymentToken succeeds & enters PAYMENT_PROCESSING
  const rzpSession = await paymentSvc.createCheckoutSession({
    userId: "usr-app-1",
    invoiceId: approve2.invoice.id,
    paymentToken: approve2.paymentToken,
    successUrl: "https://www.sunshineeldercare.in/dashboard",
    cancelUrl: "https://www.sunshineeldercare.in/checkout",
  });
  assert.strictEqual(rzpSession.providerOrderId, "order_app_rzp_999");
  assert.strictEqual(state.applications[0].status, APPLICATION_STATUS.PAYMENT_PROCESSING);

  // Verified settlement activates approved Semi Shield Shine (COUPLE 3M) + OHA Lite (1M)
  const settleRes = await settleSuccessfulPayment({
    orderId: "order_app_rzp_999",
    invoiceId: approve2.invoice.id,
    providerPaymentId: "pay_app_verified_999",
  });

  // Restore DB monkeypatches
  (db.invoice as any).findUnique = origDbMethods.invoiceFindUnique;
  (db.invoice as any).update = origDbMethods.invoiceUpdate;
  (db as any).membershipApplication.findUnique = origDbMethods.appFindUnique;
  (db as any).membershipApplication.update = origDbMethods.appUpdate;
  (db.payment as any).create = origDbMethods.payCreate;
  (db.payment as any).findFirst = origDbMethods.payFindFirst;
  (db.subscription as any).findFirst = origDbMethods.subFindFirst;
  (db as any).$transaction = origDbMethods.tx;
  DocumentSequenceService.generateInvoiceNumber = origDbMethods.invSeq;
  DocumentSequenceService.generateReceiptNumber = origDbMethods.rcptSeq;
  MemberIdentityService.ensureMemberIdForUser = origDbMethods.mid;
  notificationService.onPaymentVerified = origDbMethods.notif;

  assert.strictEqual(settleRes.success, true);
  assert.strictEqual(state.applications[0].status, APPLICATION_STATUS.PAYMENT_SUCCESSFUL);
  assert.strictEqual(state.applications[0].paymentToken, null, "Token consumed single-use");
  assert.strictEqual(state.receipts.length, 1);
  assert.strictEqual(state.subscriptions.length, 1);
  assert.strictEqual(state.subscriptions[0].carePlanId, "cp-semi");
  assert.strictEqual(state.subscriptions[0].variantType, "COUPLE");
  assert.strictEqual(state.subscriptions[0].durationMonths, 3);
  assert.strictEqual(state.subscriptions[0].status, "ACTIVE");
  assert.strictEqual(state.addOnPurchases.length, 1, "Only modified approved add-on activated");
  assert.strictEqual(state.addOnPurchases[0].addOnId, "addon-oha-lite");
  assert.strictEqual(state.addOnPurchases[0].status, "ACTIVE");

  // 7. Rejected application strictly cannot pay
  console.log("[7] Rejected application strictly blocked from payment...");
  const secondSubmit = await submitMembershipApplicationCore(
    {
      userId: "usr-other-2",
      planSlug: "shield-shine",
      variantType: "SINGLE",
      months: 1,
    },
    mockDb
  );
  assert.strictEqual(secondSubmit.success, true);
  const rejRes = await adminRejectApplicationCore(
    secondSubmit.application.id,
    "admin-1",
    "Service area outside Kolkata limits",
    mockDb
  );
  assert.strictEqual(rejRes.success, true);
  const rejectedApp = state.applications.find((a) => a.id === secondSubmit.application.id);
  assert.strictEqual(rejectedApp?.status, APPLICATION_STATUS.REJECTED);
  const rejectedGate = await verifyApplicationPaymentEligibility(
    {
      invoice: {
        id: "inv-rej",
        userId: "usr-other-2",
        total: secondSubmit.application.proposedTotal,
        status: "ISSUED",
        paymentStatus: "UNPAID",
        application: rejectedApp,
      },
      userId: "usr-other-2",
      paymentToken: crypto.randomBytes(12).toString("hex"),
    },
    mockDb
  );
  assert.strictEqual(rejectedGate.allowed, false);
  assert.strictEqual((rejectedGate as any).code, "APPLICATION_REJECTED");

  carePricingService.lookupPrice = origLookup;

  console.log("\n================================================================");
  console.log("✓ ALL 7 MANDATORY PRE-PAYMENT APPROVAL TEST SCENARIOS PASSED!");
  console.log("================================================================");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
