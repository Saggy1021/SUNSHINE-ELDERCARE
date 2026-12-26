import { db as defaultDb } from "@/lib/db";
import { formatFullMembershipName } from "@/lib/utils/format-membership";
import { getMigrationReasonLabel } from "@/lib/constants/plan-migration";
import { isSerialExcludedMember } from "@/lib/constants/members";
import { formatCustodianSummary, type CustodianSummary } from "@/lib/services/member-custodian";

export interface MemberHistorySearchHit {
  userId: string;
  memberId: string | null;
  serialNumber: number | null;
  memberName: string;
  email: string;
  userStatus: string;
  isInactive: boolean;
  doe: string | null;
  activeServicesCount: number;
  totalServicesCount: number;
  custodian?: CustodianSummary | null;
}

export type MemberHistoryServiceType =
  | "Core Membership"
  | "Renewal"
  | "Plan Migration"
  | "Add-On / OHA";

export type MemberHistoryStatus =
  | "Active"
  | "Inactive"
  | "Expired"
  | "Migrated"
  | "Pending"
  | "Refunded";

export interface MemberHistoryRow {
  id: string;
  recordKind: "SUBSCRIPTION" | "ADDON";
  serviceName: string;
  serviceType: MemberHistoryServiceType;
  status: MemberHistoryStatus;
  rawStatus: string;
  memberId: string | null;
  memberUserId: string;
  memberName: string;
  assignedTo: string;
  startDate: string | null;
  endDate: string | null;
  scheduleTime: string;
  scheduleDay: string;
  amountPaid: number;
  paymentStatus: string;
  invoiceRef: string | null;
  invoiceId: string | null;
  notes: string;
  sortTimestamp: number;
}

export interface MemberHistoryLedgerResponse {
  member: {
    userId: string;
    memberId: string | null;
    serialNumber: number | null;
    memberName: string;
    email: string;
    mobileNumber: string | null;
    userStatus: string;
    isInactive: boolean;
    memberSince: string | null;
    custodian: CustodianSummary | null;
    custodianName: string | null;
  };
  summary: {
    lifetimeAmountPaid: number;
    totalServicesCount: number;
    activeServicesCount: number;
    inactiveServicesCount: number;
    memberSince: string | null;
  };
  rows: MemberHistoryRow[];
}

function formatDisplayMemberName(user: any): string {
  const mp = user?.memberProfile;
  if (mp?.firstName) {
    return `${mp.salutation || "Mr"} ${mp.firstName} ${mp.lastName || ""}`.trim();
  }
  return user?.name || user?.email || "Unknown Member";
}

function mapSubscriptionStatus(rawStatus: string): MemberHistoryStatus {
  const s = String(rawStatus || "").toUpperCase();
  if (s === "ACTIVE" || s === "EXPIRING" || s === "SCHEDULED" || s === "SUSPENDED" || s === "APPROVED") {
    return "Active";
  }
  if (s === "MIGRATED") return "Migrated";
  if (s === "EXPIRED") return "Expired";
  if (s === "CANCELLED") return "Inactive";
  return "Pending";
}

function mapAddOnStatus(rawStatus: string, paymentStatus: string): MemberHistoryStatus {
  const ps = String(paymentStatus || "").toUpperCase();
  const s = String(rawStatus || "").toUpperCase();
  if (s === "REFUNDED" || ps === "REFUNDED") return "Refunded";
  if (s === "ACTIVE" || s === "SCHEDULED") return "Active";
  if (s === "EXPIRED" || s === "DEPLETED") return "Expired";
  if (s === "CANCELLED" || s === "REJECTED") return "Inactive";
  return "Pending";
}

function normalizeString(val?: string | null): string {
  return String(val || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function pickLineItemHistoricalAmount(
  invoice: any,
  planName: string,
  planSlug: string | null | undefined,
  variantType: string | null | undefined,
  durationMonths: number | null | undefined
): number {
  const items: any[] = Array.isArray(invoice?.lineItems) ? invoice.lineItems : [];
  if (items.length === 0) {
    return Number(invoice?.total || 0);
  }

  // Filter out explicit add-on line items when computing membership invoice portion
  const membershipItems = items.filter((li) => {
    const cls = String(li.taxClassification || "").toUpperCase();
    const desc = String(li.description || "").toLowerCase();
    if (cls.includes("ADDON") || cls.includes("OHA")) return false;
    if (desc.includes("oha lite") || desc.includes("oha ") || desc.includes("adhoc oha")) return false;
    return true;
  });

  if (membershipItems.length === 1) {
    return Number(membershipItems[0].lineTotal ?? invoice.total ?? 0);
  }

  const normPlan = normalizeString(planName || planSlug);
  const exactItem = items.find((li) => {
    const liPlan = normalizeString(li.planName || li.description);
    const planMatches = normPlan && liPlan.includes(normPlan);
    const tierMatches =
      !variantType ||
      !li.variantType ||
      String(li.variantType).toUpperCase() === String(variantType).toUpperCase();
    const durMatches =
      !durationMonths ||
      !li.durationMonths ||
      Number(li.durationMonths) === Number(durationMonths);
    return planMatches && tierMatches && durMatches;
  });

  if (exactItem) {
    return Number(exactItem.lineTotal ?? invoice.total ?? 0);
  }

  if (membershipItems.length > 0) {
    return membershipItems.reduce((sum, li) => sum + Number(li.lineTotal || 0), 0);
  }

  return Number(invoice?.total || 0);
}

/**
 * Searches member accounts for Admin Member History autocomplete and quick lookup.
 */
export async function searchMemberHistoryDirectoryCore(
  params: {
    q?: string;
    includeInactive?: boolean;
    limit?: number;
  },
  database: typeof defaultDb = defaultDb
): Promise<MemberHistorySearchHit[]> {
  const query = (params.q || "").trim();
  const includeInactive = Boolean(params.includeInactive);
  const limit = Math.min(Math.max(Number(params.limit || 25), 1), 50);

  const andClauses: any[] = [
    {
      OR: [{ role: "MEMBER" }, { memberProfile: { isNot: null } }],
    },
  ];

  if (!includeInactive) {
    andClauses.push({
      status: { notIn: ["ARCHIVED", "INACTIVE", "SUSPENDED", "DELETED"] },
    });
  }

  if (query.length > 0) {
    andClauses.push({
      OR: [
        { name: { contains: query, mode: "insensitive" } },
        { email: { contains: query, mode: "insensitive" } },
        {
          memberProfile: {
            OR: [
              { memberId: { contains: query, mode: "insensitive" } },
              { firstName: { contains: query, mode: "insensitive" } },
              { lastName: { contains: query, mode: "insensitive" } },
              { mobileNumber: { contains: query, mode: "insensitive" } },
            ],
          },
        },
      ],
    });
  }

  const users = await database.user.findMany({
    where: { AND: andClauses },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      memberProfile: {
        select: {
          memberId: true,
          serialNumber: true,
          salutation: true,
          firstName: true,
          lastName: true,
          enrollmentDate: true,
          dateOfEnrollment: true,
          custodian: {
            select: {
              id: true,
              employeeId: true,
              firstName: true,
              lastName: true,
              designation: true,
            },
          },
        },
      },
      subscriptions: {
        select: { id: true, status: true },
      },
      addOnPurchases: {
        select: { id: true, status: true },
      },
    },
    orderBy: [{ memberProfile: { serialNumber: "asc" } }, { name: "asc" }],
    take: includeInactive ? limit * 2 : limit * 2,
  });

  const mapped: MemberHistorySearchHit[] = [];
  for (const u of users || []) {
    if (isSerialExcludedMember(u)) continue;

    const subs = u.subscriptions || [];
    const addons = u.addOnPurchases || [];
    const activeSubs = subs.filter((s: any) =>
      ["ACTIVE", "EXPIRING", "SCHEDULED", "APPROVED"].includes(String(s.status).toUpperCase())
    ).length;
    const activeAddons = addons.filter((a: any) =>
      ["ACTIVE", "SCHEDULED"].includes(String(a.status).toUpperCase())
    ).length;
    const activeCount = activeSubs + activeAddons;
    const totalCount = subs.length + addons.length;

    const isUserArchivedOrDeleted = [
      "ARCHIVED",
      "INACTIVE",
      "SUSPENDED",
      "DELETED",
    ].includes(String(u.status || "").toUpperCase());
    const hasOnlyInactiveServices = totalCount > 0 && activeCount === 0;
    const isInactive = isUserArchivedOrDeleted || hasOnlyInactiveServices;

    if (!includeInactive && isInactive) {
      continue;
    }

    const doe = u.memberProfile?.enrollmentDate || u.memberProfile?.dateOfEnrollment || null;
    mapped.push({
      userId: u.id,
      memberId: u.memberProfile?.memberId || null,
      serialNumber: u.memberProfile?.serialNumber ?? null,
      memberName: formatDisplayMemberName(u),
      email: u.email || "",
      userStatus: u.status,
      isInactive,
      doe: doe ? new Date(doe).toISOString() : null,
      activeServicesCount: activeCount,
      totalServicesCount: totalCount,
      custodian: formatCustodianSummary(u.memberProfile?.custodian),
    });

    if (mapped.length >= limit) break;
  }

  return mapped;
}

/**
 * Loads the complete chronological service & historical payment ledger for a member
 * (resolving by userId OR canonical Member ID / MID). Never mutates data or fabricates prices.
 */
export async function getMemberHistoryLedgerCore(
  params: {
    memberIdOrMid: string;
    sortOrder?: "asc" | "desc";
  },
  database: typeof defaultDb = defaultDb
): Promise<MemberHistoryLedgerResponse | null> {
  const lookup = (params.memberIdOrMid || "").trim();
  if (!lookup) return null;

  const sortOrder = params.sortOrder === "desc" ? "desc" : "asc";

  let targetUser = await database.user.findUnique({
    where: { id: lookup },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      createdAt: true,
      memberProfile: {
        select: {
          memberId: true,
          serialNumber: true,
          salutation: true,
          firstName: true,
          lastName: true,
          mobileNumber: true,
          enrollmentDate: true,
          dateOfEnrollment: true,
          preferredVisitDay: true,
          preferredVisitTime: true,
          preferredVisitFrequency: true,
          custodianId: true,
          custodian: {
            select: {
              id: true,
              employeeId: true,
              firstName: true,
              lastName: true,
              designation: true,
            },
          },
        },
      },
    },
  });

  if (!targetUser) {
    const profileMatch = await database.memberProfile.findFirst({
      where: { memberId: { equals: lookup, mode: "insensitive" } },
      select: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            status: true,
            createdAt: true,
            memberProfile: {
              select: {
                memberId: true,
                serialNumber: true,
                salutation: true,
                firstName: true,
                lastName: true,
                mobileNumber: true,
                enrollmentDate: true,
                dateOfEnrollment: true,
                preferredVisitDay: true,
                preferredVisitTime: true,
                preferredVisitFrequency: true,
                custodianId: true,
                custodian: {
                  select: {
                    id: true,
                    employeeId: true,
                    firstName: true,
                    lastName: true,
                    designation: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    targetUser = profileMatch?.user || null;
  }

  if (!targetUser) return null;

  const userId = targetUser.id;

  const [subscriptions, invoices, renewalRequests, addOnPurchases] = await Promise.all([
    database.subscription.findMany({
      where: { userId },
      include: {
        carePlan: { select: { id: true, slug: true, name: true } },
        plan: { select: { id: true, slug: true, name: true } },
        customPlan: { select: { id: true, name: true, amount: true } },
        application: {
          select: {
            id: true,
            applicationNumber: true,
            carePlanSlug: true,
            planNameSnapshot: true,
            approvedPlanTotal: true,
            proposedPlanTotal: true,
          },
        },
        careCases: {
          include: {
            assignments: {
              include: {
                employee: { select: { firstName: true, lastName: true, employeeId: true } },
              },
              orderBy: { startDate: "desc" },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    database.invoice.findMany({
      where: { userId },
      include: {
        lineItems: true,
        payments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { issueDate: "asc" },
    }),
    database.renewalRequest.findMany({
      where: { userId },
      include: {
        carePlan: { select: { id: true, name: true, slug: true } },
        payments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "asc" },
    }),
    database.addOnPurchase.findMany({
      where: { userId },
      include: {
        addOn: { select: { id: true, name: true, slug: true, billingModel: true } },
        invoice: { select: { id: true, invoiceNumber: true, referenceNumber: true } },
        payments: { orderBy: { createdAt: "desc" } },
        refunds: true,
        visitSchedules: {
          where: { isActive: true },
          include: {
            assignedEmp: { select: { firstName: true, lastName: true, employeeId: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const memberName = formatDisplayMemberName(targetUser);
  const memberId = targetUser.memberProfile?.memberId || null;
  const profile = targetUser.memberProfile;

  const fallbackPlanName =
    (subscriptions || [])
      .map((s: any) => s.customPlan?.name || s.carePlan?.name || s.plan?.name || s.application?.planNameSnapshot)
      .find(Boolean) || null;

  const consumedInvoiceIds = new Set<string>();
  const consumedRenewalIds = new Set<string>();

  // Prioritize active/migrated/expired subscriptions before pending enrollment stubs when matching invoices
  const subPriorityOrder = [...(subscriptions || [])].sort((a: any, b: any) => {
    const score = (s: any) =>
      s.status === "ACTIVE" || s.status === "MIGRATED" || s.status === "EXPIRED"
        ? 0
        : s.carePlanId || s.customPlanId || s.applicationId
        ? 1
        : 2;
    const diff = score(a) - score(b);
    if (diff !== 0) return diff;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });

  const resolvedFinancialBySubId = new Map<
    string,
    { amountPaid: number; paymentStatus: string; invoiceRef: string | null; invoiceId: string | null; matchedRenewal?: any }
  >();

  let firstCoreProcessed = false;
  const coreSubIds = new Set<string>();
  const renewalSubIds = new Set<string>();

  // Determine serviceType chronologically first
  for (const sub of subscriptions || []) {
    if (sub.migratedFromSubscriptionId) {
      continue;
    }
    const matchingRenewal = (renewalRequests || []).find(
      (r: any) =>
        !consumedRenewalIds.has(r.id) &&
        r.carePlanId === sub.carePlanId &&
        String(r.variantType || "").toUpperCase() === String(sub.variantType || "").toUpperCase() &&
        Number(r.durationMonths) === Number(sub.durationMonths) &&
        sub.startDate &&
        Math.abs(new Date(r.requestedStartDate).getTime() - new Date(sub.startDate).getTime()) <= 7 * 86400000
    );

    if (matchingRenewal || firstCoreProcessed) {
      if (sub.status !== "PENDING" || matchingRenewal) {
        renewalSubIds.add(sub.id);
        if (matchingRenewal) consumedRenewalIds.add(matchingRenewal.id);
      }
    } else if (sub.status !== "PENDING") {
      coreSubIds.add(sub.id);
      firstCoreProcessed = true;
    }
  }

  // Match historical Invoices/Payments without double-counting
  for (const sub of subPriorityOrder) {
    const rawPlanName =
      sub.customPlan?.name ||
      sub.carePlan?.name ||
      sub.plan?.name ||
      sub.application?.planNameSnapshot ||
      fallbackPlanName ||
      "Membership Plan";

    // A newly created migrated subscription inherits entitlement unless separately invoiced
    if (sub.migratedFromSubscriptionId) {
      resolvedFinancialBySubId.set(sub.id, {
        amountPaid: 0,
        paymentStatus: "MIGRATED_COVERAGE",
        invoiceRef: null,
        invoiceId: null,
      });
      continue;
    }

    // Ignore orphan PENDING onboarding stub if an ACTIVE subscription with the exact same period already exists
    const isOrphanPendingDuplicate =
      sub.status === "PENDING" &&
      !sub.carePlanId &&
      !sub.planId &&
      !sub.customPlanId &&
      (subscriptions || []).some(
        (other: any) =>
          other.id !== sub.id &&
          other.status !== "PENDING" &&
          other.startDate &&
          sub.startDate &&
          new Date(other.startDate).getTime() === new Date(sub.startDate).getTime()
      );

    if (isOrphanPendingDuplicate) {
      resolvedFinancialBySubId.set(sub.id, {
        amountPaid: 0,
        paymentStatus: "SUPERSEDED",
        invoiceRef: null,
        invoiceId: null,
      });
      continue;
    }

    let matchedInvoice = (invoices || []).find(
      (inv: any) =>
        !consumedInvoiceIds.has(inv.id) &&
        ((sub.applicationId && inv.applicationId === sub.applicationId) ||
          (sub.checkoutOrderRef && inv.referenceNumber === sub.checkoutOrderRef))
    );

    if (!matchedInvoice) {
      const normPlan = normalizeString(rawPlanName || sub.carePlan?.slug);
      matchedInvoice = (invoices || []).find((inv: any) => {
        if (consumedInvoiceIds.has(inv.id)) return false;
        if (inv.source === "ADDON_CHECKOUT") return false;
        const hasVerifiedPay =
          inv.paymentStatus === "PAID" ||
          (inv.payments || []).some((p: any) => p.status === "VERIFIED");
        if (!hasVerifiedPay && sub.status === "ACTIVE") return false;

        const slugMatches =
          sub.carePlan?.slug && inv.carePlanSlug && inv.carePlanSlug === sub.carePlan.slug;
        const itemMatches = (inv.lineItems || []).some((li: any) => {
          const desc = normalizeString(li.planName || li.description);
          return normPlan && desc.includes(normPlan);
        });
        return Boolean(slugMatches || itemMatches);
      });
    }

    if (matchedInvoice) {
      consumedInvoiceIds.add(matchedInvoice.id);
      const isPaid =
        matchedInvoice.paymentStatus === "PAID" ||
        (matchedInvoice.payments || []).some((p: any) => p.status === "VERIFIED");

      const amountPaid = isPaid
        ? pickLineItemHistoricalAmount(
            matchedInvoice,
            rawPlanName,
            sub.carePlan?.slug,
            sub.variantType,
            sub.durationMonths
          )
        : 0;

      resolvedFinancialBySubId.set(sub.id, {
        amountPaid,
        paymentStatus: isPaid ? "PAID" : matchedInvoice.paymentStatus || "UNPAID",
        invoiceRef: matchedInvoice.invoiceNumber || matchedInvoice.referenceNumber,
        invoiceId: matchedInvoice.id,
      });
      continue;
    }

    // Check RenewalRequest verified payments fallback
    const matchedRenewal = (renewalRequests || []).find(
      (r: any) =>
        r.carePlanId === sub.carePlanId &&
        String(r.variantType || "").toUpperCase() === String(sub.variantType || "").toUpperCase() &&
        Number(r.durationMonths) === Number(sub.durationMonths) &&
        (r.payments || []).some((p: any) => p.status === "VERIFIED")
    );
    if (matchedRenewal) {
      const verifiedPay = matchedRenewal.payments.find((p: any) => p.status === "VERIFIED");
      resolvedFinancialBySubId.set(sub.id, {
        amountPaid: Number(verifiedPay?.amount ?? matchedRenewal.customPrice ?? matchedRenewal.documentedTotal ?? 0),
        paymentStatus: "PAID",
        invoiceRef: verifiedPay?.reference || null,
        invoiceId: verifiedPay?.invoiceId || null,
      });
      continue;
    }

    // Custom plan agreement fallback if active/paid
    if (sub.customPlan && ["ACTIVE", "EXPIRED", "MIGRATED"].includes(sub.status)) {
      resolvedFinancialBySubId.set(sub.id, {
        amountPaid: Number(sub.customPlan.amount || 0),
        paymentStatus: "PAID",
        invoiceRef: null,
        invoiceId: null,
      });
      continue;
    }

    resolvedFinancialBySubId.set(sub.id, {
      amountPaid: 0,
      paymentStatus: "UNPAID",
      invoiceRef: null,
      invoiceId: null,
    });
  }

  const rows: MemberHistoryRow[] = [];

  for (const sub of subscriptions || []) {
    const rawPlanName =
      sub.customPlan?.name ||
      sub.carePlan?.name ||
      sub.plan?.name ||
      sub.application?.planNameSnapshot ||
      fallbackPlanName ||
      "Membership Record";
    const serviceName = formatFullMembershipName(rawPlanName, sub.variantType, sub.durationMonths);

    let serviceType: MemberHistoryServiceType = "Core Membership";
    if (sub.migratedFromSubscriptionId) {
      serviceType = "Plan Migration";
    } else if (renewalSubIds.has(sub.id)) {
      serviceType = "Renewal";
    } else if (coreSubIds.has(sub.id)) {
      serviceType = "Core Membership";
    }

    const activeAssignments = (sub.careCases || [])
      .flatMap((cc: any) => cc.assignments || [])
      .filter((a: any) => a.status === "ACTIVE" && a.employee);
    const anyAssignments = (sub.careCases || [])
      .flatMap((cc: any) => cc.assignments || [])
      .filter((a: any) => a.employee);
    const pickedAssignment = activeAssignments[0] || anyAssignments[0] || null;
    const assignedTo = pickedAssignment?.employee
      ? `${pickedAssignment.employee.firstName} ${pickedAssignment.employee.lastName}`.trim()
      : "—";

    const scheduleDay = profile?.preferredVisitDay
      ? `${profile.preferredVisitDay} (${profile.preferredVisitFrequency === "FORTNIGHTLY" ? "Fortnightly" : "Weekly"})`
      : "—";
    const scheduleTime = profile?.preferredVisitTime
      ? `${profile.preferredVisitTime} IST`
      : "—";

    const fin = resolvedFinancialBySubId.get(sub.id) || {
      amountPaid: 0,
      paymentStatus: "UNPAID",
      invoiceRef: null,
      invoiceId: null,
    };

    const migMeta: any = sub.migrationMetadata || null;
    const noteParts: string[] = [];
    if (sub.migratedFromSubscriptionId) {
      const fromText = migMeta?.previousPlanName
        ? `Migrated from ${migMeta.previousPlanName} (${migMeta.previousTier || ""} ${migMeta.previousDurationMonths || ""}M)`
        : "Migrated subscription";
      noteParts.push(fromText);
    }
    if (sub.migrationReasonCategory || sub.migrationReasonDetails) {
      noteParts.push(
        `${getMigrationReasonLabel(sub.migrationReasonCategory)}: ${sub.migrationReasonDetails || ""}`.trim()
      );
    }
    if (migMeta?.financialAdjustmentNote) {
      noteParts.push(`Adjustment: ${migMeta.financialAdjustmentNote}`);
    }
    if (sub.status === "MIGRATED" && migMeta?.newPlanName) {
      noteParts.push(`Replaced by ${migMeta.newPlanName} (${migMeta.newTier || ""} ${migMeta.newDurationMonths || ""}M)`);
    }
    if (noteParts.length === 0 && sub.approvalNotes) {
      noteParts.push(sub.approvalNotes);
    }

    const startIso = sub.startDate
      ? new Date(sub.startDate).toISOString()
      : new Date(sub.createdAt).toISOString();
    const sortTs = new Date(startIso).getTime();

    rows.push({
      id: `sub:${sub.id}`,
      recordKind: "SUBSCRIPTION",
      serviceName,
      serviceType,
      status: mapSubscriptionStatus(sub.status),
      rawStatus: sub.status,
      memberId,
      memberUserId: userId,
      memberName,
      assignedTo,
      startDate: sub.startDate ? new Date(sub.startDate).toISOString() : null,
      endDate: sub.endDate ? new Date(sub.endDate).toISOString() : null,
      scheduleTime,
      scheduleDay,
      amountPaid: fin.amountPaid,
      paymentStatus: fin.paymentStatus,
      invoiceRef: fin.invoiceRef,
      invoiceId: fin.invoiceId,
      notes: noteParts.join(" · ") || "—",
      sortTimestamp: sortTs,
    });
  }

  for (const aon of addOnPurchases || []) {
    const durationLabel =
      aon.durationMonths && aon.durationMonths > 0
        ? `${aon.durationMonths} Month${aon.durationMonths > 1 ? "s" : ""}`
        : aon.totalHoursPurchased
        ? `${aon.totalHoursPurchased} Hours`
        : `${aon.quantity || 1} Unit`;
    const serviceName = `${aon.addOnNameSnapshot || aon.addOn?.name || "Add-On Service"} — ${durationLabel}`;

    const verifiedPayments = (aon.payments || []).filter((p: any) => p.status === "VERIFIED");
    const isRefunded = aon.status === "REFUNDED" || aon.paymentStatus === "REFUNDED";
    const isPaid =
      aon.paymentStatus === "PAID" || verifiedPayments.length > 0;

    let amountPaid = 0;
    if (isRefunded) {
      amountPaid = 0;
    } else if (verifiedPayments.length > 0) {
      amountPaid = verifiedPayments.reduce((acc: number, p: any) => acc + Number(p.amount || 0), 0);
    } else if (isPaid) {
      amountPaid = Number(aon.totalAmount || 0);
    }

    const firstSchedule = (aon.visitSchedules || [])[0] || null;
    const assignedTo = firstSchedule?.assignedEmp
      ? `${firstSchedule.assignedEmp.firstName} ${firstSchedule.assignedEmp.lastName}`.trim()
      : "—";
    const scheduleTime = firstSchedule?.visitTime ? `${firstSchedule.visitTime} IST` : "—";
    const scheduleDay = firstSchedule?.weekday
      ? `${firstSchedule.weekday} (${firstSchedule.frequency === "FORTNIGHTLY" ? "Fortnightly" : "Weekly"})`
      : "—";

    const noteParts: string[] = [];
    if (isRefunded && aon.refunds?.length > 0) {
      noteParts.push(`Refunded ₹${Number(aon.refunds[0].amount || 0).toLocaleString("en-IN")}`);
    }
    if (aon.adminRemarks) noteParts.push(aon.adminRemarks);
    else if (aon.notes) noteParts.push(aon.notes);

    const startDateVal = aon.serviceStartDate || aon.activatedAt || aon.purchasedAt || aon.createdAt;
    const sortTs = new Date(startDateVal).getTime();

    rows.push({
      id: `aon:${aon.id}`,
      recordKind: "ADDON",
      serviceName,
      serviceType: "Add-On / OHA",
      status: mapAddOnStatus(aon.status, aon.paymentStatus),
      rawStatus: aon.status,
      memberId,
      memberUserId: userId,
      memberName,
      assignedTo,
      startDate: aon.serviceStartDate
        ? new Date(aon.serviceStartDate).toISOString()
        : aon.activatedAt
        ? new Date(aon.activatedAt).toISOString()
        : null,
      endDate: aon.expiresAt ? new Date(aon.expiresAt).toISOString() : null,
      scheduleTime,
      scheduleDay,
      amountPaid,
      paymentStatus: isRefunded ? "REFUNDED" : isPaid ? "PAID" : aon.paymentStatus || "UNPAID",
      invoiceRef:
        aon.invoice?.invoiceNumber || aon.invoice?.referenceNumber || aon.purchaseNumber || null,
      invoiceId: aon.invoice?.id || null,
      notes: noteParts.join(" · ") || "—",
      sortTimestamp: sortTs,
    });
  }

  rows.sort((a, b) =>
    sortOrder === "asc" ? a.sortTimestamp - b.sortTimestamp : b.sortTimestamp - a.sortTimestamp
  );

  const lifetimeAmountPaid = rows.reduce((sum, r) => sum + Number(r.amountPaid || 0), 0);
  const activeServicesCount = rows.filter((r) => r.status === "Active").length;
  const totalServicesCount = rows.length;
  const doe =
    profile?.enrollmentDate ||
    profile?.dateOfEnrollment ||
    rows.find((r) => r.startDate)?.startDate ||
    null;

  const isUserInactive =
    ["ARCHIVED", "INACTIVE", "SUSPENDED", "DELETED"].includes(
      String(targetUser.status || "").toUpperCase()
    ) || (totalServicesCount > 0 && activeServicesCount === 0);

  const resolvedCustodian = formatCustodianSummary(profile?.custodian);

  return {
    member: {
      userId,
      memberId,
      serialNumber: profile?.serialNumber ?? null,
      memberName,
      email: targetUser.email || "",
      mobileNumber: profile?.mobileNumber || null,
      userStatus: targetUser.status,
      isInactive: isUserInactive,
      memberSince: doe ? new Date(doe).toISOString() : null,
      custodian: resolvedCustodian,
      custodianName: resolvedCustodian?.name || null,
    },
    summary: {
      lifetimeAmountPaid: Math.round(lifetimeAmountPaid * 100) / 100,
      totalServicesCount,
      activeServicesCount,
      inactiveServicesCount: Math.max(0, totalServicesCount - activeServicesCount),
      memberSince: doe ? new Date(doe).toISOString() : null,
    },
    rows,
  };
}
