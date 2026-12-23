import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  activateAddOnPurchasesForInvoiceInTx,
  adminEditAddOnPurchaseCore,
  createAddOnPurchaseOrderCore,
  deductAddOnHoursOnVisitCompletionInTx,
} from "../../lib/services/add-ons/purchases";
import { ensureAddOnCatalogSeeded } from "../../lib/services/add-ons/catalog";
import { computeOhaMonthlyHourMonitor } from "../../lib/services/add-ons/monthly-hours";
import {
  getOhaEventTitle,
  saveOhaVisitScheduleCore,
  summarizeOhaPurchaseSchedule,
  updateSingleOhaVisitOccurrenceCore,
} from "../../lib/services/add-ons/oha-scheduling";
import { unifyCoupleScheduleVisits } from "../../lib/services/visit-schedule-presentation";

function createInMemoryOhaDb() {
  let seqCounter = 1000;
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
        name: "Biraj Bhusan Chatterjee",
        email: "biraj@example.com",
        role: "MEMBER",
        status: "ACTIVE",
        memberProfile: {
          id: "mp-1",
          userId: "user-member-1",
          memberId: "SECS1061BIEE",
          salutation: "Mr",
          firstName: "Biraj Bhusan",
          lastName: "Chatterjee",
          mobileNumber: "9830011223",
          serviceAddress: "14B Parkview Residency, Kolkata",
          city: "Kolkata",
          elders: [
            {
              id: "elder-1",
              userId: "user-member-1",
              firstName: "Biraj Bhusan",
              lastName: "Chatterjee",
              relationship: "SELF",
            },
          ],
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
        startDate: new Date("2026-12-01T00:00:00.000Z"),
        endDate: new Date("2027-05-31T00:00:00.000Z"),
      },
    ],
    elders: [
      {
        id: "elder-1",
        userId: "user-member-1",
        firstName: "Biraj Bhusan",
        lastName: "Chatterjee",
        relationship: "SELF",
      },
    ],
    careCases: [
      {
        id: "case-1",
        elderId: "elder-1",
        subscriptionId: "sub-1",
        status: "ACTIVE",
        startDate: new Date("2026-12-01T00:00:00.000Z"),
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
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
      {
        id: "emp-2",
        employeeId: "EMP102",
        firstName: "Riya",
        lastName: "Das",
        status: "ACTIVE",
        designation: "OHA Specialist",
      },
      {
        id: "emp-inactive",
        employeeId: "EMP999",
        firstName: "Former",
        lastName: "Staff",
        status: "INACTIVE",
        designation: "Care Executive",
      },
    ],
    outOfStationRequests: [] as any[],
    addOnVisitSchedules: [] as any[],
    careVisits: [] as any[],
    visitAssignments: [] as any[],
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
            memberProfile: u.memberProfile
              ? {
                  ...u.memberProfile,
                  elders: state.elders.filter((e: any) => e.userId === u.id),
                }
              : null,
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
      careVisits: state.careVisits
        .filter((v: any) => v.addOnPurchaseId === p.id)
        .map((v: any) => ({
          ...v,
          assignedEmp: state.employees.find((e: any) => e.id === v.assignedEmpId) || null,
          assignedEmployee: state.employees.find((e: any) => e.id === v.assignedEmpId) || null,
        }))
        .sort(
          (a: any, b: any) =>
            new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime()
        ),
      visitSchedules: state.addOnVisitSchedules
        .filter((vs: any) => vs.addOnPurchaseId === p.id)
        .map((vs: any) => ({
          ...vs,
          assignedEmp: state.employees.find((e: any) => e.id === vs.assignedEmpId) || null,
        })),
    };
  }

  function hydrateVisit(v: any) {
    if (!v) return null;
    const emp = state.employees.find((e: any) => e.id === v.assignedEmpId) || null;
    return {
      ...v,
      assignedEmp: emp,
      assignedEmployee: emp,
      addOnPurchase: hydratePurchase(
        state.addOnPurchases.find((p: any) => p.id === v.addOnPurchaseId)
      ),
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
        if (where?.active !== undefined) rows = rows.filter((a: any) => a.active === where.active);
        return rows.map(hydrateAddOn);
      },
      findUnique: async ({ where }: any) =>
        hydrateAddOn(state.addOns.find((x: any) => x.id === where.id || x.slug === where.slug)),
      findFirst: async ({ where }: any) => {
        const orList = where?.OR || [];
        const a = state.addOns.find(
          (x: any) =>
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
      findUnique: async ({ where }: any) =>
        state.durationOptions.find((o: any) => o.id === where.id) || null,
      findMany: async ({ where }: any = {}) =>
        state.durationOptions.filter((o: any) => !where?.addOnId || o.addOnId === where.addOnId),
      findFirst: async ({ where }: any) =>
        state.durationOptions.find(
          (o: any) =>
            (!where?.addOnId || o.addOnId === where.addOnId) &&
            (where.durationMonths === undefined || o.durationMonths === where.durationMonths)
        ) || null,
      create: async ({ data }: any) => {
        const rec = { id: uid("opt"), isActive: true, ...data, createdAt: new Date() };
        state.durationOptions.push(rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const idx = state.durationOptions.findIndex((o: any) => o.id === where.id);
        state.durationOptions[idx] = { ...state.durationOptions[idx], ...data };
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
    elder: {
      create: async ({ data }: any) => {
        const rec = { id: uid("elder"), ...data };
        state.elders.push(rec);
        return rec;
      },
    },
    careCase: {
      findFirst: async ({ where }: any) =>
        state.careCases.find(
          (c: any) =>
            (!where?.elderId || c.elderId === where.elderId) &&
            (!where?.subscriptionId || c.subscriptionId === where.subscriptionId)
        ) || null,
      create: async ({ data }: any) => {
        const rec = { id: uid("case"), ...data, createdAt: new Date() };
        state.careCases.push(rec);
        return rec;
      },
    },
    employee: {
      findMany: async ({ where }: any = {}) =>
        state.employees.filter((e: any) => {
          if (where?.id?.in && !where.id.in.includes(e.id)) return false;
          if (where?.status && e.status !== where.status) return false;
          return true;
        }),
      findUnique: async ({ where }: any) =>
        state.employees.find((e: any) => e.id === where.id) || null,
    },
    outOfStationRequest: {
      findMany: async ({ where }: any = {}) =>
        state.outOfStationRequests.filter((r: any) => {
          if (where?.userId && r.userId !== where.userId) return false;
          if (where?.status?.in && !where.status.in.includes(r.status)) return false;
          return true;
        }),
    },
    addOnVisitSchedule: {
      findMany: async ({ where }: any = {}) =>
        state.addOnVisitSchedules.filter((s: any) => {
          if (where?.addOnPurchaseId && s.addOnPurchaseId !== where.addOnPurchaseId) return false;
          if (where?.isActive !== undefined && s.isActive !== where.isActive) return false;
          return true;
        }),
      create: async ({ data }: any) => {
        const rec = { id: uid("slot"), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.addOnVisitSchedules.push(rec);
        return rec;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const s of state.addOnVisitSchedules) {
          if (where?.addOnPurchaseId && s.addOnPurchaseId !== where.addOnPurchaseId) continue;
          if (where?.isActive !== undefined && s.isActive !== where.isActive) continue;
          Object.assign(s, data, { updatedAt: new Date() });
          count += 1;
        }
        return { count };
      },
    },
    careVisit: {
      findUnique: async ({ where }: any) =>
        hydrateVisit(state.careVisits.find((v: any) => v.id === where.id)),
      findFirst: async ({ where }: any = {}) => {
        const rows = state.careVisits.filter((v: any) => {
          if (where?.id?.not && v.id === where.id.not) return false;
          if (where?.status?.in && !where.status.in.includes(v.status)) return false;
          if (where?.scheduledStart?.lt && new Date(v.scheduledStart) >= where.scheduledStart.lt) return false;
          if (where?.scheduledEnd?.gt && new Date(v.scheduledEnd) <= where.scheduledEnd.gt) return false;
          if (where?.OR) {
            return where.OR.some(
              (c: any) =>
                (c.assignedEmpId && v.assignedEmpId === c.assignedEmpId) ||
                (c.assignedEmpId?.in && c.assignedEmpId.in.includes(v.assignedEmpId))
            );
          }
          return true;
        });
        return rows[0] ? hydrateVisit(rows[0]) : null;
      },
      findMany: async ({ where }: any = {}) => {
        let rows = [...state.careVisits];
        if (where?.addOnPurchaseId) {
          rows = rows.filter((v: any) => v.addOnPurchaseId === where.addOnPurchaseId);
        }
        if (where?.status?.in) {
          rows = rows.filter((v: any) => where.status.in.includes(v.status));
        }
        if (where?.scheduledStart?.lt) {
          rows = rows.filter(
            (v: any) => new Date(v.scheduledStart).getTime() < where.scheduledStart.lt.getTime()
          );
        }
        if (where?.scheduledEnd?.gt) {
          rows = rows.filter(
            (v: any) => new Date(v.scheduledEnd).getTime() > where.scheduledEnd.gt.getTime()
          );
        }
        if (where?.OR) {
          rows = rows.filter((v: any) =>
            where.OR.some((clause: any) => {
              if (clause.assignedEmpId?.in) {
                return clause.assignedEmpId.in.includes(v.assignedEmpId);
              }
              return false;
            })
          );
        }
        return rows.map(hydrateVisit);
      },
      create: async ({ data }: any) => {
        const rec = {
          id: uid("visit"),
          actualStart: null,
          actualEnd: null,
          isIndividuallyRescheduled: false,
          cancellationReason: null,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.careVisits.push(rec);
        return hydrateVisit(rec);
      },
      update: async ({ where, data }: any) => {
        const v = state.careVisits.find((x: any) => x.id === where.id);
        Object.assign(v, data, { updatedAt: new Date() });
        return hydrateVisit(v);
      },
      deleteMany: async ({ where }: any) => {
        const ids: string[] = where?.id?.in || [];
        const before = state.careVisits.length;
        state.careVisits = state.careVisits.filter((v: any) => !ids.includes(v.id));
        return { count: before - state.careVisits.length };
      },
    },
    visitAssignment: {
      create: async ({ data }: any) => {
        const rec = { id: uid("va"), ...data, createdAt: new Date() };
        state.visitAssignments.push(rec);
        return rec;
      },
      deleteMany: async ({ where }: any) => {
        const ids: string[] = where?.visitId?.in || (where?.visitId ? [where.visitId] : []);
        const before = state.visitAssignments.length;
        state.visitAssignments = state.visitAssignments.filter((va: any) => !ids.includes(va.visitId));
        return { count: before - state.visitAssignments.length };
      },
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
      update: async ({ where, data }: any) => {
        const inv = state.invoices.find((i: any) => i.id === where.id);
        Object.assign(inv, data);
        return inv;
      },
    },
    addOnPurchase: {
      findUnique: async ({ where }: any) =>
        hydratePurchase(
          state.addOnPurchases.find(
            (x: any) =>
              (where.id && x.id === where.id) ||
              (where.idempotencyKey && x.idempotencyKey === where.idempotencyKey)
          )
        ),
      findFirst: async ({ where }: any) =>
        hydratePurchase(
          state.addOnPurchases.find((x: any) => {
            if (where.userId && x.userId !== where.userId) return false;
            if (where.addOnId && x.addOnId !== where.addOnId) return false;
            if (where.status?.in && !where.status.in.includes(x.status)) return false;
            return true;
          })
        ),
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
    },
    addOnHourUsageLog: {
      findFirst: async ({ where }: any) =>
        state.addOnHourUsageLogs.find(
          (l: any) =>
            (!where?.purchaseId || l.purchaseId === where.purchaseId) &&
            (!where?.careVisitId || l.careVisitId === where.careVisitId) &&
            (!where?.actionType || l.actionType === where.actionType)
        ) || null,
      findMany: async ({ where }: any = {}) =>
        state.addOnHourUsageLogs.filter(
          (l: any) => !where?.purchaseId || l.purchaseId === where.purchaseId
        ),
      create: async ({ data }: any) => {
        const rec = { id: uid("log"), ...data, createdAt: new Date() };
        state.addOnHourUsageLogs.push(rec);
        return rec;
      },
    },
    payment: {
      findMany: async ({ where }: any = {}) =>
        state.payments.filter(
          (p: any) =>
            (!where?.invoiceId || p.invoiceId === where.invoiceId) &&
            (!where?.status || p.status === where.status)
        ),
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
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const pay of state.payments) {
          if (where.id && pay.id !== where.id) continue;
          if (where.addOnPurchaseId !== undefined && pay.addOnPurchaseId !== where.addOnPurchaseId) {
            continue;
          }
          Object.assign(pay, data);
          count += 1;
        }
        return { count };
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        const rec = { id: uid("audit"), ...data, createdAt: new Date() };
        state.auditLogs.push(rec);
        return rec;
      },
    },
  };

  return { db, state };
}

async function runTests() {
  const { db, state } = createInMemoryOhaDb();
  await ensureAddOnCatalogSeeded(db);

  // =========================================================================
  // SCENARIO A: OHA Recurring Scheduling + Calendar Title + Conflicts + OOS
  // =========================================================================
  const ohaOrder = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha",
      durationMonths: 3, // 30 total hrs (10 hrs/mo)
      serviceStartDate: "2027-01-04", // Monday
      expiresAt: "2027-04-03",
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  assert.strictEqual(ohaOrder.success, true, ohaOrder.error || "ohaOrder failed");
  assert.strictEqual(ohaOrder.purchase.totalHoursPurchased, 30);
  assert.strictEqual(ohaOrder.purchase.hoursRemaining, 30);
  assert.strictEqual(getOhaEventTitle({ slug: "oha", name: "OHA" }), "OHA Visit");

  // Unpaid purchase cannot be scheduled before verified payment!
  const unpaidSchedAttempt = await saveOhaVisitScheduleCore(
    {
      purchaseId: ohaOrder.purchase.id,
      slots: [{ weekday: "Monday", visitTime: "08:00 AM", durationMinutes: 60 }],
    },
    "user-admin-1",
    db,
    new Date("2027-01-01T00:00:00Z")
  );
  assert.strictEqual(unpaidSchedAttempt.success, false);
  assert.ok(unpaidSchedAttempt.error?.includes("PENDING_PAYMENT"));

  // Verify offline payment & activate OHA order
  const ohaPay = await db.payment.create({
    data: {
      userId: "user-member-1",
      invoiceId: ohaOrder.invoice.id,
      amount: ohaOrder.purchase.totalAmount,
      status: "VERIFIED",
      provider: "SYSTEM",
      paymentMethod: "OFFLINE",
      reference: "IMPS-VERIFIED-9001",
    },
  });
  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: ohaOrder.invoice.id,
    paymentId: ohaPay.id,
    actorUserId: "user-admin-1",
    now: new Date("2027-01-01T00:00:00Z"),
  });

  // Restore exact test dates 2027-01-04 .. 2027-04-03
  const ohaRaw = state.addOnPurchases.find((p: any) => p.id === ohaOrder.purchase.id);
  ohaRaw.serviceStartDate = new Date("2027-01-04T00:00:00.000Z");
  ohaRaw.expiresAt = new Date("2027-04-03T00:00:00.000Z");

  // Inactive employee must be rejected cleanly
  const inactiveEmpRes = await saveOhaVisitScheduleCore(
    {
      purchaseId: ohaOrder.purchase.id,
      slots: [
        {
          weekday: "Monday",
          visitTime: "08:00 AM",
          durationMinutes: 60,
          assignedEmpId: "emp-inactive",
        },
      ],
    },
    "user-admin-1",
    db,
    new Date("2027-01-01T00:00:00Z")
  );
  assert.strictEqual(inactiveEmpRes.success, false);
  assert.ok(
    inactiveEmpRes.error?.includes("Assigned employee must be active"),
    `Unexpected error: ${inactiveEmpRes.error}`
  );

  // Completed/resumed Out of Station span (2027-01-17 .. 2027-01-20 skips Monday 2027-01-18 only)
  state.outOfStationRequests.push({
    id: "oos-1",
    requestNumber: "OOS-1001",
    userId: "user-member-1",
    status: "SERVICES_RESUMED",
    approvedDepartureDate: new Date("2027-01-17T00:00:00.000Z"),
    approvedReturnDate: new Date("2027-01-20T00:00:00.000Z"),
    actualReturnDate: new Date("2027-01-20T00:00:00.000Z"),
    resumedAt: new Date("2027-01-21T00:00:00.000Z"),
  });

  // Save valid recurring Monday 08:00 AM (2 hrs) schedule
  const saveMonday = await saveOhaVisitScheduleCore(
    {
      purchaseId: ohaOrder.purchase.id,
      slots: [
        {
          weekday: "Monday",
          visitTime: "08:00 AM",
          durationMinutes: 120,
          assignedEmpId: "emp-1",
          notes: "Weekly vitals & mobility",
        },
      ],
    },
    "user-admin-1",
    db,
    new Date("2027-01-01T00:00:00Z")
  );
  assert.strictEqual(saveMonday.success, true, saveMonday.error || "saveMonday failed");
  assert.ok(
    (saveMonday.createdCount || 0) >= 10,
    `Expected >= 10 Mondays (1 skipped for OOS), got ${saveMonday.createdCount}`
  );

  // Check generated CareVisit DTO attributes & OOS skip
  const ohaVisits = state.careVisits.filter((v: any) => v.addOnPurchaseId === ohaOrder.purchase.id);
  assert.ok(
    !ohaVisits.some((v: any) => v.scheduledStart.toISOString().startsWith("2027-01-18")),
    "Must skip OOS Monday 2027-01-18"
  );
  const firstVisit = ohaVisits[0];
  assert.strictEqual(firstVisit.approvedServiceHours, 2);
  assert.ok(firstVisit.addOnScheduleSlotId, "CareVisit must link AddOnVisitSchedule slot");
  const unified = unifyCoupleScheduleVisits([
    {
      id: firstVisit.id,
      addOnPurchaseId: firstVisit.addOnPurchaseId,
      isEmergency: false,
      scheduledStart: firstVisit.scheduledStart,
      scheduledEnd: firstVisit.scheduledEnd,
      status: "SCHEDULED",
      occurrenceType: "RECURRING",
      member: { name: "Biraj Bhusan Chatterjee" },
      elder: { firstName: "Biraj", lastName: "Chatterjee", relationship: "SELF" },
    } as any,
    {
      id: "visit-other-spouse",
      addOnPurchaseId: firstVisit.addOnPurchaseId,
      isEmergency: false,
      scheduledStart: firstVisit.scheduledStart,
      scheduledEnd: firstVisit.scheduledEnd,
      status: "SCHEDULED",
      occurrenceType: "RECURRING",
      member: { name: "Biraj Bhusan Chatterjee" },
      elder: { firstName: "Spouse", lastName: "Chatterjee", relationship: "SPOUSE" },
    } as any,
  ]);
  assert.strictEqual(
    unified.length,
    2,
    "OHA visits must not be merged as regular couple pairs"
  );

  // Employee double-booking prevention: conflict against firstVisit at Monday 08:30 AM (overlapping 08:00-10:00)
  const ohaConflictPurchase = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha",
      durationMonths: 1,
      serviceStartDate: "2027-01-04",
      expiresAt: "2027-02-03",
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  const conflictPay = await db.payment.create({
    data: {
      userId: "user-member-1",
      invoiceId: ohaConflictPurchase.invoice.id,
      amount: ohaConflictPurchase.purchase.totalAmount,
      status: "VERIFIED",
      provider: "SYSTEM",
      paymentMethod: "OFFLINE",
      reference: "IMPS-VERIFIED-9002",
    },
  });
  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: ohaConflictPurchase.invoice.id,
    paymentId: conflictPay.id,
    actorUserId: "user-admin-1",
    now: new Date("2027-01-01T00:00:00Z"),
  });
  const conflictRaw = state.addOnPurchases.find((p: any) => p.id === ohaConflictPurchase.purchase.id);
  conflictRaw.serviceStartDate = new Date("2027-01-04T00:00:00.000Z");
  conflictRaw.expiresAt = new Date("2027-02-03T00:00:00.000Z");
  const overlapAttempt = await saveOhaVisitScheduleCore(
    {
      purchaseId: ohaConflictPurchase.purchase.id,
      slots: [
        {
          weekday: "Monday",
          visitTime: "08:30 AM",
          durationMinutes: 60,
          assignedEmpId: "emp-1",
        },
      ],
    },
    "user-admin-1",
    db,
    new Date("2027-01-01T00:00:00Z")
  );
  assert.strictEqual(overlapAttempt.success, false);
  assert.ok(overlapAttempt.error?.includes("Employee scheduling conflict detected"));

  // =========================================================================
  // SCENARIO B: OHA Lite Scheduling + 5 hrs/mo Entitlement
  // =========================================================================
  assert.strictEqual(getOhaEventTitle({ slug: "oha-lite", name: "OHA Lite" }), "OHA Lite Visit");
  const ohaLiteOrder = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha-lite",
      durationMonths: 3, // 15 total hrs (5 hrs/mo)
      serviceStartDate: "2027-01-04",
      expiresAt: "2027-04-03",
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  const litePay = await db.payment.create({
    data: {
      userId: "user-member-1",
      invoiceId: ohaLiteOrder.invoice.id,
      amount: ohaLiteOrder.purchase.totalAmount,
      status: "VERIFIED",
      provider: "SYSTEM",
      paymentMethod: "OFFLINE",
      reference: "IMPS-VERIFIED-LITE-1",
    },
  });
  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: ohaLiteOrder.invoice.id,
    paymentId: litePay.id,
    actorUserId: "user-admin-1",
    now: new Date("2027-01-01T00:00:00Z"),
  });
  const liteRaw = state.addOnPurchases.find((p: any) => p.id === ohaLiteOrder.purchase.id);
  liteRaw.serviceStartDate = new Date("2027-01-04T00:00:00.000Z");
  liteRaw.expiresAt = new Date("2027-04-03T00:00:00.000Z");
  assert.strictEqual(ohaLiteOrder.purchase.totalHoursPurchased, 15);
  assert.strictEqual(ohaLiteOrder.purchase.hoursRemaining, 15);

  const liteSave = await saveOhaVisitScheduleCore(
    {
      purchaseId: ohaLiteOrder.purchase.id,
      slots: [
        {
          weekday: "Wednesday",
          visitTime: "10:30 AM",
          durationMinutes: 60,
          assignedEmpId: "emp-2",
        },
      ],
    },
    "user-admin-1",
    db,
    new Date("2027-01-01T00:00:00Z")
  );
  assert.strictEqual(liteSave.success, true);

  // Summarize schedule status helper
  const liteHydrated = await db.addOnPurchase.findUnique({ where: { id: ohaLiteOrder.purchase.id } });
  const liteSummary = summarizeOhaPurchaseSchedule(
    liteHydrated.visitSchedules,
    liteHydrated.careVisits
  );
  assert.ok(liteSummary.statusLabel.includes("Wednesday"));
  assert.strictEqual(liteSummary.primaryCaregiverName, "Riya Das");

  // =========================================================================
  // SCENARIO C: Schedule Modification, Guard, Completed & Rescheduled Preserve
  // =========================================================================
  // Mark visit #0 COMPLETED (2 hrs actual duration)
  const v0 = state.careVisits.find((v: any) => v.id === firstVisit.id);
  v0.status = "COMPLETED";
  v0.actualStart = new Date("2027-01-04T02:30:00.000Z"); // 08:00 IST
  v0.actualEnd = new Date("2027-01-04T04:00:00.000Z"); // 09:30 IST (1.5 hrs actual!)
  await deductAddOnHoursOnVisitCompletionInTx(db, {
    careVisitId: v0.id,
    actorUserId: "emp-1",
  });
  // Idempotent repeat call must not double-deduct!
  await deductAddOnHoursOnVisitCompletionInTx(db, {
    careVisitId: v0.id,
    actorUserId: "emp-1",
  });
  const afterComplete = state.addOnPurchases.find((p: any) => p.id === ohaOrder.purchase.id);
  assert.strictEqual(afterComplete.hoursUsed, 1.5);
  assert.strictEqual(afterComplete.hoursRemaining, 28.5);

  // Individually reschedule visit #1 from Care Operations calendar / Manage Visits
  const secondVisit = ohaVisits[1];
  const singleResched = await updateSingleOhaVisitOccurrenceCore(
    {
      visitId: secondVisit.id,
      dateKey: "2027-01-12", // moved to Tuesday
      startTime: "16:00",
      durationMinutes: 90,
      assignedEmpId: "emp-2",
    },
    "user-admin-1",
    db,
    new Date("2027-01-05T10:00:00Z")
  );
  assert.strictEqual(singleResched.success, true);
  assert.strictEqual(singleResched.visit.isIndividuallyRescheduled, true);
  assert.strictEqual(singleResched.visit.approvedServiceHours, 1.5);

  // Cancel visit #2 -> must NOT deduct hours
  const thirdVisit = ohaVisits[2];
  await updateSingleOhaVisitOccurrenceCore(
    {
      visitId: thirdVisit.id,
      status: "CANCELLED",
      cancellationReason: "Doctor appointment outside",
    },
    "user-admin-1",
    db,
    new Date("2027-01-06T10:00:00Z")
  );

  // Changing schedule Monday -> Thursday WITHOUT confirmation must trigger guard
  const unconfirmedMod = await saveOhaVisitScheduleCore(
    {
      purchaseId: ohaOrder.purchase.id,
      slots: [
        {
          weekday: "Thursday",
          visitTime: "09:00 AM",
          durationMinutes: 60,
          assignedEmpId: "emp-1",
        },
      ],
      confirmFutureVisitUpdates: false,
    },
    "user-admin-1",
    db,
    new Date("2027-01-06T10:00:00Z")
  );
  assert.strictEqual(unconfirmedMod.success, false);
  assert.strictEqual(unconfirmedMod.requiresConfirmation, true);

  // Confirmed schedule change preserves completed v0 AND individually rescheduled secondVisit
  const confirmedMod = await saveOhaVisitScheduleCore(
    {
      purchaseId: ohaOrder.purchase.id,
      slots: [
        {
          weekday: "Thursday",
          visitTime: "09:00 AM",
          durationMinutes: 60,
          assignedEmpId: "emp-1",
        },
      ],
      confirmFutureVisitUpdates: true,
    },
    "user-admin-1",
    db,
    new Date("2027-01-06T10:00:00Z")
  );
  assert.strictEqual(confirmedMod.success, true);
  assert.ok(state.careVisits.some((v: any) => v.id === v0.id && v.status === "COMPLETED"));
  assert.ok(
    state.careVisits.some(
      (v: any) => v.id === secondVisit.id && v.isIndividuallyRescheduled === true
    ),
    "Individually rescheduled visit must be preserved across recurring schedule updates"
  );
  assert.ok(
    state.careVisits.some((v: any) => v.id === thirdVisit.id && v.status === "CANCELLED"),
    "Cancelled historical occurrence must remain untouched"
  );

  // =========================================================================
  // SCENARIO D: Monthly OHA Hours Monitor Accuracy (Completed vs Planned vs Cancelled)
  // =========================================================================
  const monitor = computeOhaMonthlyHourMonitor(
    afterComplete,
    state.careVisits.filter((v: any) => v.addOnPurchaseId === ohaOrder.purchase.id),
    state.addOnHourUsageLogs.filter((l: any) => l.purchaseId === ohaOrder.purchase.id),
    new Date("2027-01-06T10:00:00Z")
  );
  assert.strictEqual(monitor.isOhaSeries, true);
  assert.strictEqual(monitor.monthlyEntitledHours, 10);
  assert.strictEqual(monitor.completedHoursInPeriod, 1.5);
  assert.strictEqual(monitor.remainingAvailableInPeriod, 8.5);
  assert.ok(monitor.upcomingScheduledHoursInPeriod > 0, "Planned upcoming hours shown separately");
  assert.strictEqual(monitor.cancelledVisitsCount, 1);
  assert.strictEqual(monitor.packageTotalHours, 30);

  const liteMonitor = computeOhaMonthlyHourMonitor(
    ohaLiteOrder.purchase,
    state.careVisits.filter((v: any) => v.addOnPurchaseId === ohaLiteOrder.purchase.id),
    [],
    new Date("2027-01-06T10:00:00Z")
  );
  assert.strictEqual(liteMonitor.monthlyEntitledHours, 5);
  assert.strictEqual(liteMonitor.completedHoursInPeriod, 0);
  assert.strictEqual(liteMonitor.remainingAvailableInPeriod, 5);

  // =========================================================================
  // SCENARIO E: Combined Checkout / Settlement / Edit Preservation / Biraj Unpaid Guard
  // =========================================================================
  // 1. Edit purchase dates must NOT wipe OHA 30-hour capacity to null!
  const dateEditRes = await adminEditAddOnPurchaseCore(
    {
      purchaseId: ohaOrder.purchase.id,
      serviceStartDate: "2027-01-05",
      expiresAt: "2027-04-04",
      reason: "Adjust service start by 1 day without changing hours",
      confirmSignificantChanges: true,
    },
    "user-admin-1",
    db,
    new Date("2027-01-02T00:00:00Z")
  );
  assert.strictEqual(dateEditRes.success, true);
  assert.strictEqual(dateEditRes.purchase.totalHoursPurchased, 30);
  assert.strictEqual(dateEditRes.purchase.hoursRemaining, 28.5);

  // 2. Biraj-style strict unpaid safeguard: ₹17,700 add-on on DRAFT invoice with ZERO payments
  const birajOrder = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha",
      durationMonths: 3,
      source: "SIGNUP",
      actorUserId: "user-admin-1",
    },
    db
  );
  const birajInv = state.invoices.find((i: any) => i.id === birajOrder.invoice.id);
  assert.strictEqual(Number(birajInv.total), 17700);
  assert.strictEqual(birajInv.paymentStatus, "UNPAID");

  // Attempting to mark an UNPAID purchase ACTIVE via admin edit must be blocked
  const forceActiveUnpaid = await adminEditAddOnPurchaseCore(
    {
      purchaseId: birajOrder.purchase.id,
      status: "ACTIVE",
      reason: "Attempt activating without verified payment",
      confirmSignificantChanges: true,
    },
    "user-admin-1",
    db
  );
  assert.strictEqual(forceActiveUnpaid.success, false);
  const birajPurchaseAfter = state.addOnPurchases.find((p: any) => p.id === birajOrder.purchase.id);
  assert.strictEqual(birajPurchaseAfter.paymentStatus, "UNPAID");
  assert.strictEqual(birajPurchaseAfter.status, "PENDING_PAYMENT");

  // 3. Multi-addon invoice full settlement + idempotent repeat call
  const pMulti1 = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha-lite",
      durationMonths: 1, // 2950 -> 5 hrs
      source: "SIGNUP",
      actorUserId: "user-member-1",
    },
    db
  );
  const combinedInvoice = state.invoices.find((i: any) => i.id === pMulti1.invoice.id);
  const pMulti2 = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha",
      durationMonths: 1, // 5900 -> 10 hrs
      source: "SIGNUP",
      actorUserId: "user-member-1",
    },
    db
  );
  combinedInvoice.total = 8850;
  // Combine both add-on purchases on the single combined invoice and wipe hours to test self-heal activation
  const rawM2 = state.addOnPurchases.find((p: any) => p.id === pMulti2.purchase.id);
  rawM2.invoiceId = combinedInvoice.id;
  rawM2.totalHoursPurchased = null;
  rawM2.hoursRemaining = null;

  const verifiedPay = await db.payment.create({
    data: {
      userId: "user-member-1",
      invoiceId: combinedInvoice.id,
      amount: 8850,
      status: "VERIFIED",
      provider: "RAZORPAY",
      providerRef: "pay_RZP_COMBINED_01",
    },
  });

  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: combinedInvoice.id,
    paymentId: verifiedPay.id,
    actorUserId: "user-member-1",
    now: new Date("2027-01-10T06:00:00Z"),
  });
  // Repeat idempotent call (e.g. webhook + callback)
  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: combinedInvoice.id,
    paymentId: verifiedPay.id,
    actorUserId: "user-member-1",
    now: new Date("2027-01-10T06:00:05Z"),
  });

  const m1Done = state.addOnPurchases.find((p: any) => p.id === pMulti1.purchase.id);
  const m2Done = state.addOnPurchases.find((p: any) => p.id === pMulti2.purchase.id);
  assert.strictEqual(m1Done.status, "ACTIVE");
  assert.strictEqual(m1Done.paymentStatus, "PAID");
  assert.strictEqual(m2Done.status, "ACTIVE");
  assert.strictEqual(m2Done.paymentStatus, "PAID");
  assert.strictEqual(m2Done.totalHoursPurchased, 10, "Self-heals capacity on activation");
  assert.strictEqual(m2Done.hoursRemaining, 10);
  assert.ok(m2Done.serviceStartDate && m2Done.expiresAt);

  // =========================================================================
  // SCENARIO F: UI & Regular Scheduler Isolation Verification
  // =========================================================================
  const root = path.resolve(__dirname, "../..");
  const adminClientSrc = fs.readFileSync(
    path.join(root, "components/admin/add-ons/AdminAddOnsClient.tsx"),
    "utf8"
  );
  assert.ok(adminClientSrc.includes('slug === "oha-lite" || slug === "oha"'));
  assert.ok(!adminClientSrc.includes("({a.billingModel})"));
  assert.ok(adminClientSrc.includes("Care Visit Schedule"));
  assert.ok(adminClientSrc.includes("onManageVisits"));
  assert.ok(adminClientSrc.includes("onVerifyPayment"));

  const recurringSrc = fs.readFileSync(
    path.join(root, "lib/services/recurring-scheduler.ts"),
    "utf8"
  );
  assert.ok(recurringSrc.includes("addOnPurchaseId: null"));

  // =========================================================================
  // SCENARIO G: Fortnightly Patterns, 90-Day Horizon & Preferred Schedule UI
  // =========================================================================
  assert.strictEqual(liteSummary.statusLabel, "Weekly · Wednesday · 10:30 AM");

  // Create a 12-month OHA purchase (2027-01-01 .. 2027-12-31) with Fortnightly WEEK_1_3
  const ohaAnnual = await createAddOnPurchaseOrderCore(
    {
      userId: "user-member-1",
      addOnIdOrSlug: "oha",
      durationMonths: 12,
      serviceStartDate: "2027-01-01",
      expiresAt: "2027-12-31",
      source: "ADMIN_MANUAL",
      actorUserId: "user-admin-1",
    },
    db
  );
  const annualPay = await db.payment.create({
    data: {
      userId: "user-member-1",
      invoiceId: ohaAnnual.invoice.id,
      amount: ohaAnnual.purchase.totalAmount,
      status: "VERIFIED",
      provider: "SYSTEM",
      paymentMethod: "OFFLINE",
      reference: "IMPS-ANNUAL-01",
    },
  });
  await activateAddOnPurchasesForInvoiceInTx(db, {
    invoiceId: ohaAnnual.invoice.id,
    paymentId: annualPay.id,
    actorUserId: "user-admin-1",
    now: new Date("2027-01-01T00:00:00Z"),
  });
  const annualRaw = state.addOnPurchases.find((p: any) => p.id === ohaAnnual.purchase.id);
  annualRaw.serviceStartDate = new Date("2027-01-01T00:00:00.000Z");
  annualRaw.expiresAt = new Date("2027-12-31T00:00:00.000Z");

  // Save Fortnightly Friday 10:30 AM WEEK_1_3 -> Jan 2027 has 5 Fridays (1, 8, 15, 22, 29):
  // Only W1 (Jan 1) and W3 (Jan 15) in Jan, W1 (Feb 5) and W3 (Feb 19) in Feb, W1 (Mar 5) and W3 (Mar 19) in Mar, bounded at 90 days (2027-04-01)!
  const saveFortnight = await saveOhaVisitScheduleCore(
    {
      purchaseId: ohaAnnual.purchase.id,
      slots: [
        {
          frequency: "FORTNIGHTLY",
          fortnightPattern: "WEEK_1_3",
          weekday: "Friday",
          visitTime: "10:30 AM",
          durationMinutes: 90,
          assignedEmpId: "emp-1",
        },
      ],
    },
    "user-admin-1",
    db,
    new Date("2027-01-01T00:00:00Z")
  );
  assert.strictEqual(saveFortnight.success, true, saveFortnight.error);
  const fnVisits = state.careVisits.filter((v: any) => v.addOnPurchaseId === ohaAnnual.purchase.id);
  const fnDateKeys = fnVisits.map((v: any) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(v.scheduledStart)
  );
  assert.deepStrictEqual(
    fnDateKeys,
    ["2027-01-01", "2027-01-15", "2027-02-05", "2027-02-19", "2027-03-05", "2027-03-19"],
    "Fortnightly WEEK_1_3 must generate W1 & W3 only, skip 5th Friday (Jan 29), and stay bounded by 90-day horizon"
  );

  const annualHydrated = await db.addOnPurchase.findUnique({ where: { id: ohaAnnual.purchase.id } });
  const fnSummary = summarizeOhaPurchaseSchedule(
    annualHydrated.visitSchedules,
    annualHydrated.careVisits
  );
  assert.strictEqual(fnSummary.statusLabel, "Fortnightly · Friday · 10:30 AM");

  // Verify Preferred Care Visit Schedule UI pattern shared cleanly in both modals
  const manageModalSrc = fs.readFileSync(
    path.join(root, "components/admin/add-ons/ManageOhaVisitsModal.tsx"),
    "utf8"
  );
  assert.ok(adminClientSrc.includes("RecurringCareScheduleSelector"));
  assert.ok(manageModalSrc.includes("RecurringCareScheduleSelector"));
  assert.ok(adminClientSrc.includes("FORTNIGHTLY_PATTERN_LABELS"));
  assert.ok(manageModalSrc.includes("FORTNIGHTLY_PATTERN_LABELS"));

  // =========================================================================
  // SCENARIO H: Slim /admin/members Table Parity, Portal Actions & Banner
  // =========================================================================
  const actionsSrc = fs.readFileSync(
    path.join(root, "components/admin/add-ons/AddOnPurchaseRowActions.tsx"),
    "utf8"
  );
  assert.ok(actionsSrc.includes("createPortal("), "Overflow menu must portal to document.body to avoid overflow clipping");
  for (const label of ["Manage Visits", "Schedule Visit", "Verify Payment", "Edit", "Hours", "Download PDF", "View Logs", "Refund"]) {
    assert.ok(actionsSrc.includes(label), `Row action menu must preserve action: ${label}`);
  }
  assert.ok(adminClientSrc.includes("AddOnPurchaseRowActions"));
  assert.ok(adminClientSrc.includes("min-w-[1460px]"));
  assert.ok(adminClientSrc.includes("Manage OHA Lite and OHA plans"));
  assert.ok(!adminClientSrc.includes("OHA 10 Hours & Adhoc OHA catalogue"));
  assert.ok(!adminClientSrc.includes("Tax Configuration Flagged for Authorised Review"));
  assert.ok(adminClientSrc.includes("Tax & GST Config"));

  console.log("✅ All 17 OHA Visit Scheduling, Table Parity & Reconciliation Tests PASSED!");
}

runTests().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
