import assert from "node:assert";
import {
  activateAddOnPurchasesForInvoiceInTx,
  adminEditAddOnPurchaseCore,
  calculateAddOnValidityEndDate,
  createAddOnPurchaseOrderCore,
  getAdminAddOnsDashboardDataCore,
  getMemberAddOnsStateCore,
  resolveEffectiveAddOnPurchaseStatus,
  syncExpiredDurationAddOns,
} from "../../lib/services/add-ons/purchases";
import { ensureAddOnCatalogSeeded } from "../../lib/services/add-ons/catalog";
import { parseCalendarDateKey } from "../../lib/utils/calendar-date";

function createInMemoryAddOnEditDb() {
  let seqCounter = 2000;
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
          serviceAddress: "123 Ballygunge Gardens, Kolkata",
          city: "Kolkata",
        },
      },
      {
        id: "user-admin-1",
        name: "Admin Coordinator",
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
    careVisits: [] as any[],
    invoices: [] as any[],
    invoiceLineItems: [] as any[],
    addOnPurchases: [] as any[],
    addOnHourUsageLogs: [] as any[],
    addOnRefunds: [] as any[],
    payments: [] as any[],
    auditLogs: [] as any[],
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
            subscriptions: state.subscriptions.filter((s: any) => s.userId === u.id),
          }
        : null,
      addOn: hydrateAddOn(state.addOns.find((a: any) => a.id === p.addOnId)),
      durationOption:
        state.durationOptions.find((o: any) => o.id === p.durationOptionId) || null,
      invoice: inv
        ? {
            ...inv,
            payments: state.payments.filter((pay: any) => pay.invoiceId === inv.id),
            lineItems: state.invoiceLineItems.filter((li: any) => li.invoiceId === inv.id),
          }
        : null,
      payments: state.payments.filter(
        (pay: any) =>
          pay.addOnPurchaseId === p.id || (p.invoiceId && pay.invoiceId === p.invoiceId)
      ),
      usageLogs: state.addOnHourUsageLogs
        .filter((l: any) => l.purchaseId === p.id)
        .map((l: any) => ({
          ...l,
          employee: state.employees.find((e: any) => e.id === l.employeeId) || null,
        })),
      refunds: state.addOnRefunds.filter((r: any) => r.purchaseId === p.id),
      careVisits: state.careVisits.filter((v: any) => v.addOnPurchaseId === p.id),
    };
  }

  const db: any = {
    $transaction: async (fn: any) => fn(db),
    $executeRawUnsafe: async () => 1,
    websiteSetting: {
      findUnique: async ({ where }: any) =>
        state.websiteSettings.find((s: any) => s.key === where.key) || null,
      create: async ({ data }: any) => {
        const rec = { id: uid("ws"), ...data, updatedAt: new Date() };
        state.websiteSettings.push(rec);
        return rec;
      },
      upsert: async ({ where, update, create }: any) => {
        const idx = state.websiteSettings.findIndex((s: any) => s.key === where.key);
        if (idx >= 0) {
          state.websiteSettings[idx] = { ...state.websiteSettings[idx], ...update, updatedAt: new Date() };
          return state.websiteSettings[idx];
        }
        const rec = { id: uid("ws"), ...create, updatedAt: new Date() };
        state.websiteSettings.push(rec);
        return rec;
      },
    },
    taxRule: {
      findMany: async () => state.taxRules,
      findUnique: async ({ where }: any) =>
        state.taxRules.find((r: any) => r.taxCode === where.taxCode) || null,
      findFirst: async ({ where }: any) =>
        state.taxRules.find((r: any) => !where?.category || r.category === where.category) || null,
      create: async ({ data }: any) => {
        const rec = { id: uid("tr"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.taxRules.push(rec);
        return rec;
      },
      upsert: async ({ where, create, update }: any) => {
        let row = state.taxRules.find((r: any) => r.taxCode === where.taxCode);
        if (!row) {
          row = { id: uid("tr"), ...create, updatedAt: new Date() };
          state.taxRules.push(row);
        } else {
          Object.assign(row, update, { updatedAt: new Date() });
        }
        return row;
      },
    },
    addOn: {
      findMany: async ({ where }: any = {}) => {
        let rows = [...state.addOns];
        if (where?.active !== undefined) {
          rows = rows.filter((a: any) => a.active === where.active);
        }
        return rows.map(hydrateAddOn);
      },
      findUnique: async ({ where }: any) => {
        const a = state.addOns.find((x: any) => x.id === where.id || x.slug === where.slug);
        return hydrateAddOn(a);
      },
      findFirst: async ({ where }: any) => {
        const orList = where?.OR || [];
        const a = state.addOns.find((x: any) =>
          (!where?.id || x.id === where.id) &&
          (!where?.slug || x.slug === where.slug) &&
          (!where?.OR ||
            orList.some((c: any) => (c.id && x.id === c.id) || (c.slug && x.slug === c.slug)))
        );
        return hydrateAddOn(a);
      },
      create: async ({ data }: any) => {
        const a = { id: uid("addon"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.addOns.push(a);
        return hydrateAddOn(a);
      },
      update: async ({ where, data }: any) => {
        const idx = state.addOns.findIndex((a: any) => a.id === where.id);
        state.addOns[idx] = { ...state.addOns[idx], ...data, updatedAt: new Date() };
        return hydrateAddOn(state.addOns[idx]);
      },
      upsert: async ({ where, create }: any) => {
        let a = state.addOns.find((x: any) => x.slug === where.slug || x.name === create.name);
        if (!a) {
          a = { id: uid("addon"), ...create, createdAt: new Date() };
          state.addOns.push(a);
        }
        return hydrateAddOn(a);
      },
    },
    addOnDurationOption: {
      findMany: async ({ where }: any = {}) =>
        state.durationOptions.filter((o: any) => !where?.addOnId || o.addOnId === where.addOnId),
      findFirst: async ({ where }: any) =>
        state.durationOptions.find(
          (o: any) =>
            (!where?.addOnId || o.addOnId === where.addOnId) &&
            (where.durationMonths === undefined || o.durationMonths === where.durationMonths)
        ) || null,
      findUnique: async ({ where }: any) =>
        state.durationOptions.find((o: any) => o.id === where.id) || null,
      create: async ({ data }: any) => {
        const rec = { id: uid("opt"), isActive: true, ...data, createdAt: new Date(), updatedAt: new Date() };
        state.durationOptions.push(rec);
        return rec;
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
        return { id: "AON_SEQ", current: seqCounter };
      },
    },
    user: {
      findUnique: async ({ where }: any) => {
        const u = state.users.find((x: any) => x.id === where.id);
        if (!u) return null;
        return {
          ...u,
          subscriptions: state.subscriptions.filter((s: any) => s.userId === u.id),
        };
      },
    },
    subscription: {
      findFirst: async ({ where }: any) =>
        state.subscriptions.find((s: any) => s.userId === where.userId) || null,
    },
    invoice: {
      findUnique: async ({ where }: any) => {
        const inv = state.invoices.find((i: any) => i.id === where.id);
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
        if (lineItems?.create) {
          for (const li of lineItems.create) {
            state.invoiceLineItems.push({ id: uid("li"), invoiceId: inv.id, ...li });
          }
        }
        return {
          ...inv,
          lineItems: state.invoiceLineItems.filter((l: any) => l.invoiceId === inv.id),
        };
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
      findFirst: async ({ where }: any) => {
        const p = state.addOnPurchases.find((x: any) => {
          if (where.userId && x.userId !== where.userId) return false;
          if (where.addOnId && x.addOnId !== where.addOnId) return false;
          if (where.status?.in && !where.status.in.includes(x.status)) return false;
          return true;
        });
        return hydratePurchase(p);
      },
      findMany: async ({ where }: any = {}) => {
        let rows = [...state.addOnPurchases];
        if (where?.userId) rows = rows.filter((x: any) => x.userId === where.userId);
        if (where?.invoiceId) rows = rows.filter((x: any) => x.invoiceId === where.invoiceId);
        if (where?.status?.in) rows = rows.filter((x: any) => where.status.in.includes(x.status));
        return rows.map(hydratePurchase);
      },
      create: async ({ data }: any) => {
        const rec = { id: uid("pur"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.addOnPurchases.push(rec);
        return hydratePurchase(rec);
      },
      update: async ({ where, data }: any) => {
        const row = state.addOnPurchases.find((x: any) => x.id === where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return hydratePurchase(row);
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const p of state.addOnPurchases) {
          if (where.status && p.status !== where.status) continue;
          if (where.expiresAt?.not === null && p.expiresAt === null) continue;
          if (where.expiresAt?.lt) {
            if (!p.expiresAt || new Date(p.expiresAt).getTime() >= where.expiresAt.lt.getTime()) {
              continue;
            }
          }
          Object.assign(p, data);
          count += 1;
        }
        return { count };
      },
    },
    addOnHourUsageLog: {
      create: async ({ data }: any) => {
        const rec = { id: uid("log"), ...data, createdAt: new Date() };
        state.addOnHourUsageLogs.push(rec);
        return rec;
      },
    },
    addOnRefund: {
      findMany: async () => state.addOnRefunds,
    },
    careVisit: {
      findMany: async ({ where }: any = {}) =>
        where?.addOnPurchaseId?.not === null
          ? state.careVisits.filter((v: any) => v.addOnPurchaseId != null)
          : state.careVisits,
    },
    employee: {
      findMany: async () => state.employees,
    },
    payment: {
      create: async ({ data }: any) => {
        const rec = { id: uid("pay"), ...data, createdAt: new Date() };
        state.payments.push(rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const row = state.payments.find((p: any) => p.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        const rec = { id: uid("aud"), ...data, createdAt: new Date() };
        state.auditLogs.push(rec);
        return rec;
      },
      findMany: async ({ where }: any = {}) => {
        let rows = [...state.auditLogs];
        if (where?.entityType) rows = rows.filter((r: any) => r.entityType === where.entityType);
        return rows
          .sort((a: any, b: any) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((r: any) => ({
            ...r,
            actor: state.users.find((u: any) => u.id === r.actorUserId) || null,
          }));
      },
    },
  };

  return { db, state };
}

async function runTests() {
  console.log("Running Add-On Purchase Date Management & Admin Edit Tests...");
  const { db, state } = createInMemoryAddOnEditDb();
  await ensureAddOnCatalogSeeded(db);

  // 1 & 4. Auto end-date calculation + month-end clamping + 1-month OHA Lite
  const sixMonthEnd = calculateAddOnValidityEndDate("2026-12-18", 6);
  assert.strictEqual(
    parseCalendarDateKey(sixMonthEnd),
    "2027-06-17",
    "18 Dec 2026 + 6 months must equal 17 Jun 2027 (inclusive validity)"
  );
  const oneMonthEnd = calculateAddOnValidityEndDate("2026-12-18", 1);
  assert.strictEqual(parseCalendarDateKey(oneMonthEnd), "2027-01-17");
  assert.strictEqual(
    parseCalendarDateKey(calculateAddOnValidityEndDate("2026-01-31", 1)),
    "2026-02-27",
    "Month-end clamping Jan 31 + 1m -> Feb 28 - 1d = Feb 27"
  );

  // Scenario 1: Manual OHA Lite 1-month assignment
  const p1Res = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha-lite",
      durationMonths: 1,
      serviceStartDate: "2026-12-18",
      source: "ADMIN_MANUAL",
      notes: "1M manual OHA Lite test",
      adminRemarks: "Initial assignment",
      actorUserId: "user-admin-1",
    },
    db
  );
  assert.strictEqual(p1Res.success, true);
  assert.strictEqual(parseCalendarDateKey(p1Res.purchase.serviceStartDate), "2026-12-18");
  assert.strictEqual(parseCalendarDateKey(p1Res.purchase.expiresAt), "2027-01-17");
  assert.ok(
    p1Res.invoice.lineItems[0].discountNote.includes("18 Dec 2026 - 17 Jan 2027"),
    "Invoice line item note must carry explicit validity window"
  );

  // Scenario 2: Manual OHA 6-month assignment
  const p2Res = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha",
      durationMonths: 6,
      serviceStartDate: "2026-12-18",
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  assert.strictEqual(p2Res.success, true);
  assert.strictEqual(parseCalendarDateKey(p2Res.purchase.serviceStartDate), "2026-12-18");
  assert.strictEqual(parseCalendarDateKey(p2Res.purchase.expiresAt), "2027-06-17");

  // Scenario 3 & 5: Custom start + custom overridden end date + invalid range guard
  const badDates = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha-lite",
      durationMonths: 1,
      serviceStartDate: "2026-12-20",
      expiresAt: "2026-12-10",
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  assert.strictEqual(badDates.success, false);
  assert.ok(badDates.error?.includes("cannot be earlier"));

  const overrideRes = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha-lite",
      durationMonths: 1,
      serviceStartDate: "2026-12-20",
      expiresAt: "2027-02-05",
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  assert.strictEqual(overrideRes.success, true);
  assert.strictEqual(parseCalendarDateKey(overrideRes.purchase.expiresAt), "2027-02-05");

  // Simulate payment verification & activation — must NOT clobber custom start/end dates
  await db.payment.create({
    userId: "user-member-1",
    invoiceId: overrideRes.invoice.id,
    addOnPurchaseId: overrideRes.purchase.id,
    amount: overrideRes.purchase.totalAmount,
    currency: "INR",
    paymentMethod: "RAZORPAY",
    status: "VERIFIED",
    provider: "RAZORPAY",
    reference: "pay_test_override_01",
  });
  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: overrideRes.invoice.id,
    actorUserId: "user-admin-1",
    now: new Date("2026-12-18T12:00:00.000Z"),
  });
  const activatedOverride = await db.addOnPurchase.findUnique({
    where: { id: overrideRes.purchase.id },
  });
  assert.strictEqual(activatedOverride.status, "ACTIVE");
  assert.strictEqual(parseCalendarDateKey(activatedOverride.serviceStartDate), "2026-12-20");
  assert.strictEqual(parseCalendarDateKey(activatedOverride.expiresAt), "2027-02-05");

  // Scenario 10: Hour-based services (OHA 10 Hours & Adhoc OHA)
  const hrsRes = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha-10-hours",
      serviceStartDate: "2026-12-18",
      expiresAt: null,
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  assert.strictEqual(hrsRes.success, true);
  assert.strictEqual(hrsRes.purchase.durationMonths, null, "Hour package must NOT set durationMonths");
  assert.strictEqual(hrsRes.purchase.totalHoursPurchased, 10);
  assert.strictEqual(hrsRes.purchase.expiresAt, null);
  assert.strictEqual(parseCalendarDateKey(hrsRes.purchase.serviceStartDate), "2026-12-18");

  await db.payment.create({
    userId: "user-member-1",
    invoiceId: hrsRes.invoice.id,
    addOnPurchaseId: hrsRes.purchase.id,
    amount: hrsRes.purchase.totalAmount,
    status: "VERIFIED",
    provider: "OFFLINE",
    paymentMethod: "OFFLINE",
    reference: "UTR-HRS-10",
  });
  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: hrsRes.invoice.id,
    actorUserId: "user-admin-1",
    now: new Date("2026-12-18T10:00:00.000Z"),
  });

  // Simulate 3 consumed hours + completed CareVisit
  const hrsRow = state.addOnPurchases.find((p: any) => p.id === hrsRes.purchase.id);
  hrsRow.hoursUsed = 3;
  hrsRow.hoursRemaining = 7;
  state.careVisits.push({
    id: "visit-done-1",
    addOnPurchaseId: hrsRow.id,
    status: "COMPLETED",
    approvedServiceHours: 3,
  });

  // Negative balance guard on hours edit
  const negHoursEdit = await adminEditAddOnPurchaseCore(
    {
      purchaseId: hrsRow.id,
      totalHoursPurchased: 2,
      reason: "Attempt invalid reduction below consumed hours",
      confirmSignificantChanges: true,
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(negHoursEdit.success, false);
  assert.ok(negHoursEdit.error?.includes("cannot be less than hours already used"));

  // Valid hours edit & configurable validity date on hour package preserves remaining hours properly
  const validHoursEdit = await adminEditAddOnPurchaseCore(
    {
      purchaseId: hrsRow.id,
      serviceStartDate: "2026-12-18",
      expiresAt: "2027-03-18",
      totalHoursPurchased: 12,
      notes: "Added 2 complimentary hours",
      adminRemarks: "Approved by supervisor",
      reason: "Client escalation goodwill credit + validity extension",
      confirmSignificantChanges: true,
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(validHoursEdit.success, true);
  assert.strictEqual(validHoursEdit.purchase.totalHoursPurchased, 12);
  assert.strictEqual(validHoursEdit.purchase.hoursRemaining, 9);
  assert.strictEqual(validHoursEdit.purchase.durationMonths, null);
  assert.strictEqual(state.careVisits.length, 1, "Completed CareVisit must be preserved");

  // Scenario 6, 7 & 8: Edit PAID duration purchase -> strict financial protection + audit history
  const originalBase = Number(activatedOverride.baseAmount);
  const originalTax = Number(activatedOverride.taxAmount);
  const originalTotal = Number(activatedOverride.totalAmount);
  const ohaService = state.addOns.find((a: any) => a.slug === "oha");

  // Changing service/duration that alters commercial value must require explicit financial confirmation flag
  const unconfirmedCommercialChange = await adminEditAddOnPurchaseCore(
    {
      purchaseId: activatedOverride.id,
      addOnId: ohaService.id,
      durationMonths: 3,
      serviceStartDate: "2026-12-20",
      expiresAt: "2027-03-19",
      reason: "Upgrade operational coverage to OHA 3M",
      confirmSignificantChanges: true,
      financialAdjustmentApproved: false,
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(unconfirmedCommercialChange.success, false);
  assert.strictEqual(unconfirmedCommercialChange.requiresFinancialAdjustmentConfirmation, true);

  // Confirming operational override updates operational record while keeping paid financials 100% intact
  const confirmedEdit = await adminEditAddOnPurchaseCore(
    {
      purchaseId: activatedOverride.id,
      addOnId: ohaService.id,
      durationMonths: 3,
      serviceStartDate: "2026-12-20",
      expiresAt: "2027-03-19",
      notes: "Updated start/end dates & service operationally",
      adminRemarks: "Invoice difference settled via separate credit note",
      reason: "Operational upgrade with financial records locked",
      confirmSignificantChanges: true,
      financialAdjustmentApproved: true,
    },
    "user-admin-1",
    db,
    new Date("2026-12-18T11:00:00.000Z")
  );
  assert.strictEqual(confirmedEdit.success, true);
  assert.strictEqual(confirmedEdit.purchase.addOnNameSnapshot, "OHA");
  assert.strictEqual(confirmedEdit.purchase.durationMonths, 3);
  assert.strictEqual(parseCalendarDateKey(confirmedEdit.purchase.expiresAt), "2027-03-19");
  // Financial protection check:
  assert.strictEqual(Number(confirmedEdit.purchase.baseAmount), originalBase);
  assert.strictEqual(Number(confirmedEdit.purchase.taxAmount), originalTax);
  assert.strictEqual(Number(confirmedEdit.purchase.totalAmount), originalTotal);
  const invAfter = state.invoices.find((i: any) => i.id === activatedOverride.invoiceId);
  assert.strictEqual(Number(invAfter.total), originalTotal, "Original invoice total must stay immutable");

  // Scenario 8: Verify Edit Audit History in Admin Dashboard Data
  const adminData = await getAdminAddOnsDashboardDataCore(db);
  const updatedRowInAdmin = adminData.purchases.find((p: any) => p.id === activatedOverride.id);
  const editAudit = updatedRowInAdmin.editLogs.find((l: any) => l.action === "ADDON_PURCHASE_EDITED");
  assert.ok(editAudit, "Admin dashboard Logs must include ADDON_PURCHASE_EDITED audit entry");
  assert.strictEqual(editAudit.metadata.memberId, "SECD1017SOYA");
  assert.strictEqual(editAudit.metadata.previousValues.addOnName, "OHA Lite");
  assert.strictEqual(editAudit.metadata.updatedValues.addOnName, "OHA");
  assert.strictEqual(editAudit.metadata.financialRecordsPreserved, true);

  // Scenario 9: Member Portal date consistency & ACTIVE <-> EXPIRED recalculation
  // Move end date to past -> recalculates EXPIRED; move forward -> recalculates ACTIVE
  const pastEdit = await adminEditAddOnPurchaseCore(
    {
      purchaseId: activatedOverride.id,
      serviceStartDate: "2026-10-01",
      expiresAt: "2026-11-30",
      reason: "Test past validity recalculation",
      confirmSignificantChanges: true,
    },
    "user-admin-1",
    db,
    new Date("2026-12-18T11:00:00.000Z")
  );
  assert.strictEqual(pastEdit.success, true);
  assert.strictEqual(pastEdit.purchase.status, "EXPIRED");

  const extendFutureEdit = await adminEditAddOnPurchaseCore(
    {
      purchaseId: activatedOverride.id,
      serviceStartDate: "2026-12-01",
      expiresAt: "2027-02-28",
      reason: "Extend expiry back into future",
      confirmSignificantChanges: true,
    },
    "user-admin-1",
    db,
    new Date("2026-12-18T11:00:00.000Z")
  );
  assert.strictEqual(extendFutureEdit.success, true);
  assert.strictEqual(extendFutureEdit.purchase.status, "ACTIVE");

  const memberState = await getMemberAddOnsStateCore("user-member-1", db);
  const memberPurchase = memberState.purchases.find((p: any) => p.id === activatedOverride.id);
  assert.strictEqual(parseCalendarDateKey(memberPurchase.serviceStartDate), "2026-12-01");
  assert.strictEqual(parseCalendarDateKey(memberPurchase.expiresAt), "2027-02-28");
  assert.strictEqual(memberPurchase.status, "ACTIVE");

  // syncExpiredDurationAddOns stays inclusive on today's IST date
  const todayStatusCheck = resolveEffectiveAddOnPurchaseStatus({
    currentStatus: "ACTIVE",
    paymentStatus: "PAID",
    billingModel: "RECURRING_DURATION",
    expiresAt: new Date("2026-12-18T00:00:00.000Z"),
    now: new Date("2026-12-18T12:00:00.000Z"), // 17:30 IST on Dec 18
  });
  assert.strictEqual(todayStatusCheck, "ACTIVE", "Inclusive end date today must stay ACTIVE all day");
  const tomorrowSyncCount = await syncExpiredDurationAddOns(
    db,
    new Date("2027-04-01T00:05:00+05:30")
  );
  assert.ok(tomorrowSyncCount >= 1);

  // Scenario 11: Refund protection & unpaid ACTIVE block
  const unpaidEditAttempt = await adminEditAddOnPurchaseCore(
    {
      purchaseId: p1Res.purchase.id, // UNPAID
      status: "ACTIVE",
      reason: "Try marking unpaid active without payment",
      confirmSignificantChanges: true,
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(unpaidEditAttempt.success, false);
  assert.ok(unpaidEditAttempt.error?.includes("Unpaid purchases cannot be marked ACTIVE"));

  const p1Raw = state.addOnPurchases.find((x: any) => x.id === p1Res.purchase.id);
  p1Raw.status = "REFUNDED";
  p1Raw.paymentStatus = "REFUNDED";
  const refundedEditAttempt = await adminEditAddOnPurchaseCore(
    {
      purchaseId: p1Raw.id,
      status: "ACTIVE",
      reason: "Try reactivating refunded purchase",
      confirmSignificantChanges: true,
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(refundedEditAttempt.success, false);
  assert.ok(refundedEditAttempt.error?.includes("Refunded purchases cannot be edited"));

  console.log("✅ All 12 Add-On Purchase Date Management & Admin Edit tests PASSED!");
}

runTests().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
