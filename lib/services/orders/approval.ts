import { db as defaultDb } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { calculateEndDate } from "@/lib/services/dates";
import { logger } from "@/lib/logger";

export interface UnifiedAdminOrderRow {
  invoiceId: string;
  orderRef: string;
  source: string;
  userId: string;
  memberId: string | null;
  memberName: string;
  memberEmail: string;
  memberPhone: string | null;
  membershipPackage: string | null;
  membershipVariant: string | null;
  membershipDurationMonths: number | null;
  subscriptionId: string | null;
  totalAmount: number;
  paymentStatus: string;
  membershipApprovalStatus: string; // PENDING_APPROVAL | APPROVED | REJECTED | N/A
  addOnApprovalStatus: string; // PENDING_APPROVAL | PARTIAL | APPROVED | REJECTED | N/A
  serviceActivationStatus: string; // ACTIVE | PENDING | SCHEDULED | REJECTED | INACTIVE
  assignedEmployees: string[];
  serviceFulfillmentStatus: string; // NOT_SCHEDULED | SCHEDULED | IN_PROGRESS | COMPLETED
  submittedAt: string;
  paidAt: string | null;
  addOns: Array<{
    id: string;
    purchaseNumber: string;
    name: string;
    billingModel: string;
    durationMonths: number | null;
    quantity: number;
    totalHoursPurchased: number | null;
    hoursRemaining: number | null;
    totalAmount: number;
    status: string;
    paymentStatus: string;
    approvalStatus: string;
    fulfillmentStatus: string;
    approvedAt: string | null;
  }>;
}

function resolveMemberName(user: any): string {
  const mp = user?.memberProfile;
  if (mp?.firstName) {
    return [mp.salutation, mp.firstName, mp.lastName].filter(Boolean).join(" ").trim();
  }
  return user?.name || user?.email || "Member";
}

/**
 * Queries unified public/member orders (Invoices linked to memberships and/or add-ons)
 * with strictly separated Payment, Membership Approval, Add-On Approval, Service Activation,
 * Employee Assignment, and Service Fulfilment statuses.
 */
export interface AdminApplicationRow {
  id: string;
  applicationNumber: string;
  userId: string;
  applicantName: string;
  applicantEmail: string;
  applicantPhone: string | null;
  memberId: string | null;
  carePlanSlug: string;
  planName: string;
  variantType: string;
  durationMonths: number;
  proposedTotal: number;
  approvedTotal: number | null;
  status: string;
  modifiedAfterApproval: boolean;
  submittedAt: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  invoiceId: string | null;
  addOns: Array<{
    id: string;
    name: string;
    billingModel: string;
    durationMonths: number | null;
    quantity: number;
    totalHoursPurchased: number | null;
    totalAmount: number;
  }>;
}

export async function getAdminApplicationsListCore(
  database: any = defaultDb,
  limit: number = 100
): Promise<AdminApplicationRow[]> {
  if (typeof database.$queryRaw === "function") {
    try {
      const rawRows: any[] = await database.$queryRaw(Prisma.sql`
        SELECT
          ma.id,
          ma."applicationNumber",
          ma."userId",
          ma."carePlanSlug",
          ma."planNameSnapshot",
          ma."variantType",
          ma."durationMonths",
          ma."proposedTotal",
          ma."approvedTotal",
          ma.status,
          ma."modifiedAfterApproval",
          ma."submittedAt",
          ma."approvedAt",
          ma."paidAt",
          u.name AS "userName",
          u.email AS "userEmail",
          mp."memberId",
          mp.salutation,
          mp."firstName",
          mp."lastName",
          mp."mobileNumber",
          inv.id AS "invoiceId",
          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'id', a.id,
                  'name', a."addOnNameSnapshot",
                  'billingModel', a."billingModel",
                  'durationMonths', a."durationMonths",
                  'quantity', a.quantity,
                  'totalHoursPurchased', a."totalHoursPurchased",
                  'totalAmount', a."totalAmount"
                )
              )
              FROM "MembershipApplicationAddOn" a
              WHERE a."applicationId" = ma.id
            ),
            '[]'::json
          ) AS "addOns"
        FROM "MembershipApplication" ma
        LEFT JOIN "User" u ON ma."userId" = u.id
        LEFT JOIN "MemberProfile" mp ON mp."userId" = u.id
        LEFT JOIN "Invoice" inv ON inv."applicationId" = ma.id
        ORDER BY ma."createdAt" DESC
        LIMIT ${limit}
      `);

      return rawRows.map((app: any) => {
        const userObj = {
          name: app.userName,
          email: app.userEmail,
          memberProfile: app.firstName
            ? { salutation: app.salutation, firstName: app.firstName, lastName: app.lastName }
            : null,
        };
        return {
          id: app.id,
          applicationNumber: app.applicationNumber,
          userId: app.userId,
          applicantName: resolveMemberName(userObj),
          applicantEmail: app.userEmail || "",
          applicantPhone: app.mobileNumber || null,
          memberId: app.memberId || null,
          carePlanSlug: app.carePlanSlug,
          planName: app.planNameSnapshot,
          variantType: app.variantType,
          durationMonths: Number(app.durationMonths || 1),
          proposedTotal: Number(app.proposedTotal || 0),
          approvedTotal: app.approvedTotal !== null && app.approvedTotal !== undefined ? Number(app.approvedTotal) : null,
          status: app.status,
          modifiedAfterApproval: Boolean(app.modifiedAfterApproval),
          submittedAt: app.submittedAt ? new Date(app.submittedAt).toISOString() : null,
          approvedAt: app.approvedAt ? new Date(app.approvedAt).toISOString() : null,
          paidAt: app.paidAt ? new Date(app.paidAt).toISOString() : null,
          invoiceId: app.invoiceId || null,
          addOns: (Array.isArray(app.addOns) ? app.addOns : []).map((a: any) => ({
            id: a.id,
            name: a.name,
            billingModel: a.billingModel,
            durationMonths: a.durationMonths ?? null,
            quantity: a.quantity ?? 1,
            totalHoursPurchased: a.totalHoursPurchased ?? null,
            totalAmount: Number(a.totalAmount || 0),
          })),
        };
      });
    } catch (err: any) {
      logger.warn("[getAdminApplicationsListCore] $queryRaw failed, falling back to Prisma query:", { error: err?.message || String(err) });
    }
  }

  if (typeof database.membershipApplication?.findMany !== "function") return [];

  const rows = await database.membershipApplication.findMany({
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          memberProfile: {
            select: {
              memberId: true,
              salutation: true,
              firstName: true,
              lastName: true,
              mobileNumber: true,
            },
          },
        },
      },
      addOns: true,
      invoice: { select: { id: true } },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return rows.map((app: any) => ({
    id: app.id,
    applicationNumber: app.applicationNumber,
    userId: app.userId,
    applicantName: resolveMemberName(app.user),
    applicantEmail: app.user?.email || "",
    applicantPhone: app.user?.memberProfile?.mobileNumber || null,
    memberId: app.user?.memberProfile?.memberId || null,
    carePlanSlug: app.carePlanSlug,
    planName: app.planNameSnapshot,
    variantType: app.variantType,
    durationMonths: app.durationMonths,
    proposedTotal: Number(app.proposedTotal || 0),
    approvedTotal: app.approvedTotal !== null ? Number(app.approvedTotal) : null,
    status: app.status,
    modifiedAfterApproval: Boolean(app.modifiedAfterApproval),
    submittedAt: app.submittedAt ? new Date(app.submittedAt).toISOString() : null,
    approvedAt: app.approvedAt ? new Date(app.approvedAt).toISOString() : null,
    paidAt: app.paidAt ? new Date(app.paidAt).toISOString() : null,
    invoiceId: app.invoice?.id || null,
    addOns: (app.addOns || []).map((a: any) => ({
      id: a.id,
      name: a.addOnNameSnapshot,
      billingModel: a.billingModel,
      durationMonths: a.durationMonths ?? null,
      quantity: a.quantity ?? 1,
      totalHoursPurchased: a.totalHoursPurchased ?? null,
      totalAmount: Number(a.totalAmount || 0),
    })),
  }));
}

export async function getAdminUnifiedOrdersCore(
  database: any = defaultDb,
  limit: number = 100
): Promise<UnifiedAdminOrderRow[]> {
  let invoices: any[];

  if (typeof database.$queryRaw === "function") {
    try {
      invoices = await database.$queryRaw(Prisma.sql`
        SELECT
          i.id,
          i."invoiceNumber",
          i."referenceNumber",
          i.source,
          i."userId",
          i."planId",
          i."variantType",
          i."durationMonths",
          i.total,
          i."paymentStatus",
          i.status,
          i."createdAt",
          i."paidDate",
          i."customerEmail",
          i."customerPhone",
          COALESCE(
            (
              SELECT json_agg(
                json_build_object(
                  'taxClassification', li."taxClassification",
                  'description', li.description,
                  'planName', li."planName",
                  'variantType', li."variantType",
                  'durationMonths', li."durationMonths"
                )
              )
              FROM "InvoiceLineItem" li
              WHERE li."invoiceId" = i.id
            ),
            '[]'::json
          ) AS "lineItems",
          json_build_object(
            'id', u.id,
            'name', u.name,
            'email', u.email,
            'memberProfile', CASE
              WHEN mp.id IS NOT NULL THEN json_build_object(
                'memberId', mp."memberId",
                'salutation', mp.salutation,
                'firstName', mp."firstName",
                'lastName', mp."lastName",
                'mobileNumber', mp."mobileNumber"
              )
              ELSE NULL
            END,
            'subscriptions', COALESCE(
              (
                SELECT json_agg(sub_row) FROM (
                  SELECT
                    s.id,
                    s."checkoutOrderRef",
                    s."planId",
                    s."carePlanId",
                    s.status,
                    s."approvalStatus",
                    s."variantType",
                    s."durationMonths",
                    CASE
                      WHEN cp.id IS NOT NULL THEN json_build_object('name', cp.name, 'slug', cp.slug)
                      ELSE NULL
                    END AS "carePlan"
                  FROM "Subscription" s
                  LEFT JOIN "CarePlan" cp ON s."carePlanId" = cp.id
                  WHERE s."userId" = u.id
                  ORDER BY s."createdAt" DESC
                  LIMIT 10
                ) sub_row
              ),
              '[]'::json
            )
          ) AS "user",
          COALESCE(
            (
              SELECT json_agg(aop_row) FROM (
                SELECT
                  aop.id,
                  aop."purchaseNumber",
                  aop."addOnNameSnapshot",
                  aop."billingModel",
                  aop."durationMonths",
                  aop.quantity,
                  aop."totalHoursPurchased",
                  aop."hoursRemaining",
                  aop."totalAmount",
                  aop.status,
                  aop."paymentStatus",
                  aop."approvalStatus",
                  aop."fulfillmentStatus",
                  aop."approvedAt",
                  COALESCE(
                    (
                      SELECT json_agg(
                        json_build_object(
                          'status', cv.status,
                          'assignedEmp', CASE
                            WHEN emp.id IS NOT NULL THEN json_build_object('firstName', emp."firstName", 'lastName', emp."lastName")
                            ELSE NULL
                          END
                        )
                      )
                      FROM "CareVisit" cv
                      LEFT JOIN "Employee" emp ON cv."assignedEmpId" = emp.id
                      WHERE cv."addOnPurchaseId" = aop.id
                    ),
                    '[]'::json
                  ) AS "careVisits"
                FROM "AddOnPurchase" aop
                WHERE aop."invoiceId" = i.id
                ORDER BY aop."createdAt" ASC
              ) aop_row
            ),
            '[]'::json
          ) AS "addOnPurchases",
          COALESCE(
            (
              SELECT json_agg(pay_row) FROM (
                SELECT p.status, p."paymentMethod", p.reference
                FROM "Payment" p
                WHERE p."invoiceId" = i.id
                ORDER BY p."createdAt" DESC
                LIMIT 1
              ) pay_row
            ),
            '[]'::json
          ) AS "payments"
        FROM "Invoice" i
        LEFT JOIN "User" u ON i."userId" = u.id
        LEFT JOIN "MemberProfile" mp ON mp."userId" = u.id
        WHERE i.source = 'PUBLIC_CHECKOUT'
          OR i."planId" IS NOT NULL
          OR EXISTS (SELECT 1 FROM "AddOnPurchase" aop2 WHERE aop2."invoiceId" = i.id)
        ORDER BY i."createdAt" DESC
        LIMIT ${limit}
      `);
    } catch (err: any) {
      logger.warn("[getAdminUnifiedOrdersCore] $queryRaw failed, falling back to Prisma query:", { error: err?.message || String(err) });
      invoices = [];
    }
  } else {
    invoices = await database.invoice.findMany({
      where: {
        OR: [
          { source: "PUBLIC_CHECKOUT" },
          { planId: { not: null } },
          { addOnPurchases: { some: {} } },
        ],
      },
      include: {
        lineItems: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            memberProfile: {
              select: {
                memberId: true,
                salutation: true,
                firstName: true,
                lastName: true,
                mobileNumber: true,
              },
            },
            subscriptions: {
              orderBy: { createdAt: "desc" },
              take: 10,
              include: { carePlan: { select: { name: true, slug: true } } },
            },
          },
        },
        addOnPurchases: {
          orderBy: { createdAt: "asc" },
          include: {
            careVisits: {
              select: {
                status: true,
                assignedEmp: { select: { firstName: true, lastName: true } },
              },
            },
          },
        },
        payments: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { status: true, paymentMethod: true, reference: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  const rows: UnifiedAdminOrderRow[] = [];

  for (const inv of invoices) {
    const orderRef = inv.invoiceNumber || inv.referenceNumber;
    const latestPay = inv.payments?.[0];
    const paymentStatus =
      inv.paymentStatus === "PAID" || inv.status === "PAID" || latestPay?.status === "VERIFIED"
        ? "PAID"
        : latestPay?.status === "VERIFICATION_PENDING"
        ? "VERIFICATION_PENDING"
        : inv.paymentStatus || "UNPAID";

    const careLine = inv.lineItems?.find(
      (li: any) =>
        li.taxClassification === "CARE_PLAN_GST" ||
        (inv.planId && !String(li.description || "").startsWith("Add-on Service:"))
    );

    const matchingSub =
      (inv.user?.subscriptions || []).find(
        (s: any) =>
          s.checkoutOrderRef === orderRef ||
          (inv.planId &&
            (s.carePlan?.slug === inv.planId || s.planId === inv.planId || s.carePlanId === inv.planId))
      ) || null;

    let membershipApprovalStatus = "N/A";
    let serviceActivationStatus = "INACTIVE";

    if (careLine || inv.planId) {
      if (matchingSub) {
        membershipApprovalStatus = matchingSub.approvalStatus || (matchingSub.status === "ACTIVE" ? "APPROVED" : "PENDING_APPROVAL");
        serviceActivationStatus = matchingSub.status;
      } else {
        membershipApprovalStatus = paymentStatus === "PAID" ? "PENDING_APPROVAL" : "AWAITING_PAYMENT";
        serviceActivationStatus = "INACTIVE";
      }
    }

    const addOns = (inv.addOnPurchases || []).map((a: any) => ({
      id: a.id,
      purchaseNumber: a.purchaseNumber,
      name: a.addOnNameSnapshot,
      billingModel: a.billingModel,
      durationMonths: a.durationMonths ?? null,
      quantity: a.quantity ?? 1,
      totalHoursPurchased: a.totalHoursPurchased ?? null,
      hoursRemaining: a.hoursRemaining ?? null,
      totalAmount: Number(a.totalAmount || 0),
      status: a.status,
      paymentStatus: a.paymentStatus,
      approvalStatus: a.approvalStatus || "APPROVED",
      fulfillmentStatus: a.fulfillmentStatus || "NOT_SCHEDULED",
      approvedAt: a.approvedAt ? new Date(a.approvedAt).toISOString() : null,
    }));

    let addOnApprovalStatus = "N/A";
    if (addOns.length > 0) {
      const pendingCount = addOns.filter((a: any) => a.approvalStatus === "PENDING_APPROVAL").length;
      const approvedCount = addOns.filter((a: any) => a.approvalStatus === "APPROVED").length;
      const rejectedCount = addOns.filter((a: any) => a.approvalStatus === "REJECTED").length;
      if (pendingCount === addOns.length) addOnApprovalStatus = "PENDING_APPROVAL";
      else if (approvedCount === addOns.length) addOnApprovalStatus = "APPROVED";
      else if (rejectedCount === addOns.length) addOnApprovalStatus = "REJECTED";
      else addOnApprovalStatus = pendingCount > 0 ? "PARTIAL_PENDING" : "MIXED";
    }

    if (!careLine && !inv.planId && addOns.length > 0) {
      const activeAddOn = addOns.some((a: any) => a.status === "ACTIVE");
      serviceActivationStatus = activeAddOn
        ? "ACTIVE"
        : addOns.some((a: any) => a.status === "PENDING_APPROVAL")
        ? "PENDING_APPROVAL"
        : "INACTIVE";
    }

    const assignedSet = new Set<string>();
    let fulfillment = "NOT_SCHEDULED";
    for (const a of inv.addOnPurchases || []) {
      for (const v of a.careVisits || []) {
        if (v.assignedEmp) {
          assignedSet.add(`${v.assignedEmp.firstName} ${v.assignedEmp.lastName}`.trim());
        }
        if (v.status === "COMPLETED") fulfillment = "COMPLETED";
        else if (v.status === "IN_PROGRESS" && fulfillment !== "COMPLETED") fulfillment = "IN_PROGRESS";
        else if (fulfillment === "NOT_SCHEDULED") fulfillment = "SCHEDULED";
      }
      if (a.fulfillmentStatus && a.fulfillmentStatus !== "NOT_SCHEDULED" && fulfillment === "NOT_SCHEDULED") {
        fulfillment = a.fulfillmentStatus;
      }
    }

    rows.push({
      invoiceId: inv.id,
      orderRef,
      source: inv.source || "STANDARD",
      userId: inv.userId,
      memberId: inv.user?.memberProfile?.memberId || null,
      memberName: resolveMemberName(inv.user),
      memberEmail: inv.user?.email || inv.customerEmail || "",
      memberPhone: inv.user?.memberProfile?.mobileNumber || inv.customerPhone || null,
      membershipPackage: careLine?.planName || matchingSub?.carePlan?.name || inv.planId || null,
      membershipVariant: careLine?.variantType || matchingSub?.variantType || inv.variantType || null,
      membershipDurationMonths:
        careLine?.durationMonths || matchingSub?.durationMonths || inv.durationMonths || null,
      subscriptionId: matchingSub?.id || null,
      totalAmount: Number(inv.total || 0),
      paymentStatus,
      membershipApprovalStatus,
      addOnApprovalStatus,
      serviceActivationStatus,
      assignedEmployees: Array.from(assignedSet),
      serviceFulfillmentStatus: fulfillment,
      submittedAt: new Date(inv.createdAt).toISOString(),
      paidAt: inv.paidDate ? new Date(inv.paidDate).toISOString() : null,
      addOns,
    });
  }

  return rows;
}

/**
 * Approves and activates a paid membership Subscription that was held in PENDING_APPROVAL.
 * Strictly requires verified payment when linked to a checkoutOrderRef invoice.
 */
export async function adminApproveSubscriptionOrderCore(
  subscriptionId: string,
  adminUserId: string,
  notes?: string | null,
  database: any = defaultDb
) {
  const now = new Date();
  const sub = await database.subscription.findUnique({
    where: { id: subscriptionId },
    include: {
      carePlan: { select: { name: true } },
      user: { select: { id: true, email: true, name: true } },
    },
  });

  if (!sub) {
    return { success: false, error: "Membership subscription record not found." };
  }

  if (sub.approvalStatus === "APPROVED" && sub.status === "ACTIVE") {
    return { success: true, alreadyApproved: true, subscription: sub };
  }

  if (sub.checkoutOrderRef) {
    const inv = await database.invoice.findFirst({
      where: {
        OR: [{ invoiceNumber: sub.checkoutOrderRef }, { referenceNumber: sub.checkoutOrderRef }],
      },
      select: { id: true, paymentStatus: true },
    });
    if (inv && inv.paymentStatus !== "PAID") {
      return {
        success: false,
        error: "Cannot approve membership before payment verification completes.",
      };
    }
  }

  const startDate = sub.startDate || now;
  const endDate =
    sub.endDate || calculateEndDate(startDate, Number(sub.durationMonths || 1));

  const updated = await database.$transaction(async (tx: any) => {
    // Expire any older ACTIVE membership for this member only upon explicit approval
    await tx.subscription.updateMany({
      where: {
        userId: sub.userId,
        id: { not: sub.id },
        status: "ACTIVE",
      },
      data: { status: "EXPIRED", endDate: now },
    });

    const nextSub = await tx.subscription.update({
      where: { id: sub.id },
      data: {
        status: startDate > now ? "SCHEDULED" : "ACTIVE",
        approvalStatus: "APPROVED",
        requiresAdminReview: false,
        approvedById: adminUserId,
        approvedAt: now,
        approvalNotes: notes?.trim() || null,
        startDate,
        endDate,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: "MEMBERSHIP_ORDER_APPROVED",
        entityType: "Subscription",
        entityId: sub.id,
        metadata: {
          userId: sub.userId,
          checkoutOrderRef: sub.checkoutOrderRef,
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          notes: notes?.trim() || null,
        },
      },
    });

    return nextSub;
  });

  logger.info("MEMBERSHIP_ORDER_APPROVED", {
    subscriptionId: sub.id,
    userId: sub.userId,
    adminUserId,
  });

  return { success: true, alreadyApproved: false, subscription: updated };
}

export async function adminRejectSubscriptionOrderCore(
  subscriptionId: string,
  adminUserId: string,
  reason: string,
  database: any = defaultDb
) {
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) {
    return { success: false, error: "A rejection reason is mandatory." };
  }

  const sub = await database.subscription.findUnique({ where: { id: subscriptionId } });
  if (!sub) {
    return { success: false, error: "Membership subscription record not found." };
  }

  const now = new Date();
  const updated = await database.$transaction(async (tx: any) => {
    const nextSub = await tx.subscription.update({
      where: { id: sub.id },
      data: {
        status: "CANCELLED",
        approvalStatus: "REJECTED",
        approvedById: adminUserId,
        approvedAt: now,
        rejectedReason: cleanReason,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: "MEMBERSHIP_ORDER_REJECTED",
        entityType: "Subscription",
        entityId: sub.id,
        metadata: {
          userId: sub.userId,
          reason: cleanReason,
        },
      },
    });

    return nextSub;
  });

  return { success: true, subscription: updated };
}

export async function adminApproveAddOnPurchaseCore(
  purchaseId: string,
  adminUserId: string,
  notes?: string | null,
  database: any = defaultDb
) {
  const now = new Date();
  const purchase = await database.addOnPurchase.findUnique({
    where: { id: purchaseId },
    include: { addOn: true },
  });

  if (!purchase) {
    return { success: false, error: "Add-on purchase record not found." };
  }

  if (purchase.paymentStatus !== "PAID") {
    return {
      success: false,
      error: "Cannot approve add-on service before payment is verified as PAID.",
    };
  }

  if (purchase.approvalStatus === "APPROVED" && purchase.status === "ACTIVE") {
    return { success: true, alreadyApproved: true, purchase };
  }

  const expiresAt =
    purchase.billingModel === "RECURRING_DURATION" && purchase.durationMonths
      ? calculateEndDate(now, purchase.durationMonths)
      : purchase.expiresAt;

  const updated = await database.$transaction(async (tx: any) => {
    const activeSub =
      !purchase.subscriptionId
        ? await tx.subscription.findFirst({
            where: { userId: purchase.userId, status: { in: ["ACTIVE", "SCHEDULED", "PENDING"] } },
            orderBy: { createdAt: "desc" },
            select: { id: true },
          })
        : null;

    const resolvedSubId = purchase.subscriptionId || activeSub?.id || null;

    const nextPurchase = await tx.addOnPurchase.update({
      where: { id: purchase.id },
      data: {
        status: "ACTIVE",
        approvalStatus: "APPROVED",
        requiresAdminReview: false,
        approvedById: adminUserId,
        approvedAt: now,
        activatedAt: purchase.activatedAt || now,
        expiresAt,
        ...(resolvedSubId && !purchase.subscriptionId ? { subscriptionId: resolvedSubId } : {}),
        ...(notes?.trim() ? { notes: notes.trim() } : {}),
      },
    });

    if (resolvedSubId && typeof tx.subscriptionAddOn?.findFirst === "function") {
      const existingLink = await tx.subscriptionAddOn.findFirst({
        where: { subscriptionId: resolvedSubId, addOnId: purchase.addOnId },
      });
      if (!existingLink) {
        await tx.subscriptionAddOn
          .create({ data: { subscriptionId: resolvedSubId, addOnId: purchase.addOnId } })
          .catch(() => {});
      }
    }

    await tx.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: "ADDON_ORDER_APPROVED",
        entityType: "AddOnPurchase",
        entityId: purchase.id,
        metadata: {
          purchaseNumber: purchase.purchaseNumber,
          userId: purchase.userId,
          expiresAt: expiresAt ? expiresAt.toISOString() : null,
          notes: notes?.trim() || null,
        },
      },
    });

    return nextPurchase;
  });

  logger.info("ADDON_ORDER_APPROVED", {
    purchaseId: purchase.id,
    purchaseNumber: purchase.purchaseNumber,
    adminUserId,
  });

  return { success: true, alreadyApproved: false, purchase: updated };
}

export async function adminRejectAddOnPurchaseCore(
  purchaseId: string,
  adminUserId: string,
  reason: string,
  database: any = defaultDb
) {
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) {
    return { success: false, error: "A rejection reason is mandatory." };
  }

  const purchase = await database.addOnPurchase.findUnique({ where: { id: purchaseId } });
  if (!purchase) {
    return { success: false, error: "Add-on purchase record not found." };
  }

  const now = new Date();
  const updated = await database.$transaction(async (tx: any) => {
    const nextPurchase = await tx.addOnPurchase.update({
      where: { id: purchase.id },
      data: {
        status: "REJECTED",
        approvalStatus: "REJECTED",
        approvedById: adminUserId,
        approvedAt: now,
        rejectionReason: cleanReason,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: "ADDON_ORDER_REJECTED",
        entityType: "AddOnPurchase",
        entityId: purchase.id,
        metadata: {
          purchaseNumber: purchase.purchaseNumber,
          userId: purchase.userId,
          reason: cleanReason,
        },
      },
    });

    return nextPurchase;
  });

  return { success: true, purchase: updated };
}
