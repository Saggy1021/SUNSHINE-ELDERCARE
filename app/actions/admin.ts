"use server"

import { cache } from "react"
import { auth } from "@/auth"
import { db } from "@/lib/db"
import { Prisma } from "@prisma/client"
import { revalidatePath, revalidateTag } from "next/cache"
import { redirect } from "next/navigation"
import { notificationService } from "@/lib/services/notification"
import { AuthorizationService } from "@/lib/services/authorization"
import { RateLimitService } from "@/lib/services/rate-limit"
import { calculateMembershipEndDate } from "@/lib/services/dates"
import { formatFullMembershipName } from "@/lib/utils/format-membership"
import { formatPreferredSchedule, normalize12HourTime } from "@/lib/services/preferred-schedule"
import { RecurringSchedulerService, getSchedulerDb } from "@/lib/services/recurring-scheduler"
import { parseCalendarDateToUTC } from "@/lib/utils/calendar-date"
import { selectAuthoritativeSubscription } from "@/lib/services/renewal-management"
import { MemberIdentityService } from "@/lib/services/member-identity"
import { formatCustodianSummary } from "@/lib/services/member-custodian"
import {
  EXCLUDED_MEMBER_EMAILS,
  ADMIN_DISPLAY_EMAILS,
  DASHBOARD_EXCLUDED_EMAILS,
  PINNED_BOTTOM_MEMBER_EMAILS,
  PINNED_BOTTOM_MEMBER_NAMES,
  getPinnedBottomMemberRank,
} from "@/lib/constants/members"

// --- Read-Only Authorization Helper (Skips external Redis rate-limit roundtrip for SSR navigation/reads) ---
async function requireReadPermission(permission: string) {
  const session = await auth()
  if (!session?.user?.id) {
    redirect('/login')
  }
  const isOwner = session.user.email === 'info.sunshineeldercare@gmail.com';
  if (!isOwner) {
    await AuthorizationService.require(session.user.id, permission, session.user.email);
  }
  return { userId: session.user.id, email: session.user.email || undefined };
}

// --- Authorization Helper (Includes RateLimit for write/mutation actions) ---
async function requirePermission(permission: string) {
  const session = await auth()
  if (!session?.user?.id) {
    redirect('/login')
  }
  const isOwner = session.user.email === 'info.sunshineeldercare@gmail.com';
  
  try {
    await RateLimitService.checkLimit('ADMINISTRATIVE', `user:${session.user.id}`);
  } catch (err: any) {
    if (err?.name === 'RateLimitError') {
      throw new Error('Too many administrative requests. Please wait a moment and try again.');
    }
    // Non-fatal store warning in serverless environment
    console.warn('[requirePermission] RateLimit store warning:', err?.message || err);
  }

  if (!isOwner) {
    await AuthorizationService.require(session.user.id, permission, session.user.email);
  }
  return session.user.id
}

// --- Audit Logger ---
async function logAudit(actorId: string, action: string, entityType: string, entityId: string, metadata?: any) {
  await db.auditLog.create({
    data: {
      actorUserId: actorId,
      action,
      entityType,
      entityId,
      metadata: metadata || {}
    }
  })
}

// --- Dashboard & Metrics Core Functions ---
export async function getAdminDashboardMetricsCore(database: any = db, now: Date = new Date()) {
  if (typeof database.$queryRaw === 'function') {
    try {
      const excluded = DASHBOARD_EXCLUDED_EMAILS;
      const rawRows: any[] = await database.$queryRaw(Prisma.sql`
        SELECT
          (
            SELECT COUNT(DISTINCT u.id)::int
            FROM "User" u
            LEFT JOIN "MemberProfile" mp ON mp."userId" = u.id
            LEFT JOIN "Subscription" s ON s."userId" = u.id
            WHERE u.email NOT IN (${Prisma.join(excluded)})
              AND u.status NOT IN ('ARCHIVED', 'DELETED')
              AND u.role != 'ADMIN'
              AND NOT EXISTS (
                SELECT 1 FROM "UserRole" ur JOIN "Role" r ON ur."roleId" = r.id WHERE ur."userId" = u.id AND r.name IN ('Owner', 'Admin')
              )
              AND (u.role = 'MEMBER' OR mp.id IS NOT NULL OR s.id IS NOT NULL)
          ) AS "totalMembers",
          (
            SELECT COUNT(DISTINCT u.id)::int
            FROM "User" u
            JOIN "MemberProfile" mp ON mp."userId" = u.id
            JOIN "Subscription" s ON s."userId" = u.id
            WHERE u.email NOT IN (${Prisma.join(excluded)})
              AND u.email NOT LIKE '%@example.com'
              AND u.status NOT IN ('ARCHIVED', 'DELETED')
              AND u.role != 'ADMIN'
              AND NOT EXISTS (
                SELECT 1 FROM "UserRole" ur JOIN "Role" r ON ur."roleId" = r.id WHERE ur."userId" = u.id AND r.name IN ('Owner', 'Admin')
              )
              AND s.status = 'ACTIVE'
              AND s."startDate" <= ${now}
              AND s."endDate" >= ${now}
          ) AS "activeMembers",
          (
            SELECT COUNT(*)::int 
            FROM "RenewalRequest" rr
            JOIN "User" u ON rr."userId" = u.id
            WHERE rr.status = 'SUBMITTED' AND u.email NOT IN (${Prisma.join(excluded)})
          ) AS "pendingRenewals",
          (
            SELECT COUNT(*)::int 
            FROM "Payment" p
            JOIN "User" u ON p."userId" = u.id
            WHERE p.status = 'VERIFICATION_PENDING' AND u.email NOT IN (${Prisma.join(excluded)})
          ) AS "pendingPayments",
          (
            SELECT COUNT(*)::int FROM "Inquiry" WHERE status = 'NEW'
          ) AS "newInquiries",
          (
            SELECT COUNT(*)::int FROM "Feedback" WHERE status IN ('SUBMITTED', 'UNDER_REVIEW')
          ) AS "unresolvedFeedback",
          (
            SELECT COUNT(*)::int
            FROM "Subscription" s
            JOIN "User" u ON s."userId" = u.id
            WHERE s.status = 'SCHEDULED' AND u.email NOT IN (${Prisma.join(excluded)}) AND u.role != 'ADMIN'
          ) AS "scheduledMemberships",
          (
            SELECT COUNT(*)::int
            FROM "Subscription" s
            JOIN "User" u ON s."userId" = u.id
            WHERE s.status = 'EXPIRING' AND u.email NOT IN (${Prisma.join(excluded)}) AND u.role != 'ADMIN'
          ) AS "expiringMemberships",
          (
            SELECT COUNT(*)::int
            FROM "Subscription" s
            JOIN "User" u ON s."userId" = u.id
            WHERE s.status = 'EXPIRED' AND u.email NOT IN (${Prisma.join(excluded)}) AND u.role != 'ADMIN'
          ) AS "expiredMemberships"
      `);

      if (rawRows && rawRows.length > 0) {
        const r = rawRows[0];
        return {
          totalMembers: Number(r.totalMembers || 0),
          activeMembers: Number(r.activeMembers || 0),
          pendingRenewals: Number(r.pendingRenewals || 0),
          scheduledMemberships: Number(r.scheduledMemberships || 0),
          expiringMemberships: Number(r.expiringMemberships || 0),
          expiredMemberships: Number(r.expiredMemberships || 0),
          newInquiries: Number(r.newInquiries || 0),
          unresolvedFeedback: Number(r.unresolvedFeedback || 0),
          pendingPayments: Number(r.pendingPayments || 0),
        };
      }
    } catch (err) {
      console.warn("[getAdminDashboardMetricsCore] $queryRaw failed, falling back to Prisma query:", err);
    }
  }

  const canUseGroupBy = typeof database.subscription?.groupBy === 'function';

  if (canUseGroupBy) {
    const [
      totalMembers,
      activeMembers,
      pendingRenewals,
      subGroups,
      newInquiries,
      unresolvedFeedback,
      pendingPayments
    ] = await Promise.all([
      // Total Members: Count eligible members (role MEMBER, has memberProfile, or has subscriptions)
      // excluding administrative accounts (Owner, Tanish, Sagnik, and care coordinator accounts) and archived accounts.
      database.user.count({
        where: {
          email: { notIn: DASHBOARD_EXCLUDED_EMAILS },
          status: { notIn: ["ARCHIVED", "DELETED"] },
          role: { not: "ADMIN" },
          userRoles: { none: { role: { name: { in: ["Owner", "Admin"] } } } },
          OR: [
            { role: "MEMBER" },
            { memberProfile: { isNot: null } },
            { subscriptions: { some: {} } },
          ],
        },
      }),
      // Active Memberships: Count only currently active memberships belonging to eligible members
      // where subscription status is ACTIVE and within validity dates (startDate <= now <= endDate).
      // Exclude demo/test accounts without genuine active membership and archived members.
      // Avoid counting multiple subscriptions for one member more than once (counts distinct users).
      database.user.count({
        where: {
          email: {
            notIn: DASHBOARD_EXCLUDED_EMAILS,
            not: { endsWith: "@example.com" },
          },
          status: { notIn: ["ARCHIVED", "DELETED"] },
          role: { not: "ADMIN" },
          userRoles: { none: { role: { name: { in: ["Owner", "Admin"] } } } },
          memberProfile: { isNot: null },
          subscriptions: {
            some: {
              status: "ACTIVE",
              startDate: { lte: now },
              endDate: { gte: now },
            },
          },
        },
      }),
      database.renewalRequest.count({
        where: {
          status: "SUBMITTED",
          user: { email: { notIn: DASHBOARD_EXCLUDED_EMAILS } },
        },
      }),
      database.subscription.groupBy({
        by: ['status'],
        where: {
          status: { in: ['SCHEDULED', 'EXPIRING', 'EXPIRED'] },
          user: {
            email: { notIn: DASHBOARD_EXCLUDED_EMAILS },
            role: { not: "ADMIN" },
          },
        },
        _count: { status: true },
      }),
      database.inquiry.count({ where: { status: "NEW" } }),
      database.feedback.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }),
      database.payment.count({
        where: {
          status: "VERIFICATION_PENDING",
          user: { email: { notIn: DASHBOARD_EXCLUDED_EMAILS } },
        },
      }),
    ]);

    const statusMap = new Map(subGroups.map((g: any) => [g.status, g._count?.status || 0]));

    return {
      totalMembers,
      activeMembers,
      pendingRenewals,
      scheduledMemberships: statusMap.get("SCHEDULED") || 0,
      expiringMemberships: statusMap.get("EXPIRING") || 0,
      expiredMemberships: statusMap.get("EXPIRED") || 0,
      newInquiries,
      unresolvedFeedback,
      pendingPayments
    };
  }

  // Fallback for mock testing database
  const [
    totalMembers,
    activeMembers,
    pendingRenewals,
    scheduledMemberships,
    expiringMemberships,
    expiredMemberships,
    newInquiries,
    unresolvedFeedback,
    pendingPayments
  ] = await Promise.all([
    database.user.count({
      where: {
        email: { notIn: DASHBOARD_EXCLUDED_EMAILS },
        status: { notIn: ["ARCHIVED", "DELETED"] },
        role: { not: "ADMIN" },
        userRoles: { none: { role: { name: { in: ["Owner", "Admin"] } } } },
        OR: [
          { role: "MEMBER" },
          { memberProfile: { isNot: null } },
          { subscriptions: { some: {} } },
        ],
      },
    }),
    database.user.count({
      where: {
        email: {
          notIn: DASHBOARD_EXCLUDED_EMAILS,
          not: { endsWith: "@example.com" },
        },
        status: { notIn: ["ARCHIVED", "DELETED"] },
        role: { not: "ADMIN" },
        userRoles: { none: { role: { name: { in: ["Owner", "Admin"] } } } },
        memberProfile: { isNot: null },
        subscriptions: {
          some: {
            status: "ACTIVE",
            startDate: { lte: now },
            endDate: { gte: now },
          },
        },
      },
    }),
    database.renewalRequest.count({
      where: {
        status: "SUBMITTED",
        user: { email: { notIn: DASHBOARD_EXCLUDED_EMAILS } },
      },
    }),
    database.subscription.count({
      where: {
        status: "SCHEDULED",
        user: {
          email: { notIn: DASHBOARD_EXCLUDED_EMAILS },
          role: { not: "ADMIN" },
        },
      },
    }),
    database.subscription.count({
      where: {
        status: "EXPIRING",
        user: {
          email: { notIn: DASHBOARD_EXCLUDED_EMAILS },
          role: { not: "ADMIN" },
        },
      },
    }),
    database.subscription.count({
      where: {
        status: "EXPIRED",
        user: {
          email: { notIn: DASHBOARD_EXCLUDED_EMAILS },
          role: { not: "ADMIN" },
        },
      },
    }),
    database.inquiry.count({ where: { status: "NEW" } }),
    database.feedback.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } } }),
    database.payment.count({
      where: {
        status: "VERIFICATION_PENDING",
        user: { email: { notIn: DASHBOARD_EXCLUDED_EMAILS } },
      },
    }),
  ]);

  return {
    totalMembers,
    activeMembers,
    pendingRenewals,
    scheduledMemberships,
    expiringMemberships,
    expiredMemberships,
    newInquiries,
    unresolvedFeedback,
    pendingPayments
  };
}

export async function getAdminDashboardMetrics() {
  await requireReadPermission("MEMBER_VIEW");
  return getAdminDashboardMetricsCore(db);
}

export async function getNeedsAttentionQueueCore(database: any = db) {
  // Single consolidated SQL roundtrip returning all 4 queues and 2 pending counts at once (eliminates 5-way contention)
  if (typeof database.$queryRaw === "function") {
    try {
      const excluded = DASHBOARD_EXCLUDED_EMAILS;
      const rows: any[] = await database.$queryRaw(Prisma.sql`
        SELECT
          COALESCE(
            (
              SELECT json_agg(t) FROM (
                SELECT
                  rr.id,
                  rr."planName",
                  rr."durationMonths",
                  json_build_object('name', u.name, 'email', u.email) AS "user"
                FROM "RenewalRequest" rr
                JOIN "User" u ON rr."userId" = u.id
                WHERE rr.status = 'SUBMITTED'
                  AND u.email NOT IN (${Prisma.join(excluded)})
                ORDER BY rr."createdAt" ASC
                LIMIT 5
              ) t
            ),
            '[]'::json
          ) AS "pendingRenewals",
          COALESCE(
            (
              SELECT json_agg(t) FROM (
                SELECT i.id, i."fullName", i.message
                FROM "Inquiry" i
                WHERE i.status = 'NEW'
                ORDER BY i."createdAt" DESC
                LIMIT 5
              ) t
            ),
            '[]'::json
          ) AS "newInquiries",
          COALESCE(
            (
              SELECT json_agg(t) FROM (
                SELECT
                  f.id,
                  f.message,
                  json_build_object('name', u.name, 'email', u.email) AS "user"
                FROM "Feedback" f
                JOIN "User" u ON f."userId" = u.id
                WHERE f.status IN ('SUBMITTED', 'UNDER_REVIEW')
                ORDER BY f."createdAt" DESC
                LIMIT 5
              ) t
            ),
            '[]'::json
          ) AS "unresolvedFeedback",
          COALESCE(
            (
              SELECT json_agg(t) FROM (
                SELECT
                  p.id,
                  p.amount,
                  p."paymentMethod",
                  json_build_object('name', u.name, 'email', u.email) AS "user",
                  CASE
                    WHEN inv.id IS NOT NULL THEN json_build_object('id', inv.id, 'invoiceNumber', inv."invoiceNumber")
                    ELSE NULL
                  END AS "invoice"
                FROM "Payment" p
                JOIN "User" u ON p."userId" = u.id
                LEFT JOIN "Invoice" inv ON p."invoiceId" = inv.id
                WHERE p.status = 'VERIFICATION_PENDING'
                  AND u.email NOT IN (${Prisma.join(excluded)})
                ORDER BY p."createdAt" DESC
                LIMIT 5
              ) t
            ),
            '[]'::json
          ) AS "pendingPayments",
          (
            SELECT COUNT(*)::int
            FROM "AddOnPurchase" aop
            JOIN "User" u ON aop."userId" = u.id
            WHERE aop."paymentStatus" = 'PAID'
              AND aop."approvalStatus" = 'PENDING_APPROVAL'
              AND u.email NOT IN (${Prisma.join(excluded)})
          ) AS "pendingOrderApprovals",
          (
            SELECT COUNT(*)::int
            FROM "MembershipApplication" ma
            JOIN "User" u ON ma."userId" = u.id
            WHERE ma.status IN ('SUBMITTED', 'UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED', 'MODIFIED_PENDING_ACKNOWLEDGEMENT')
              AND u.email NOT IN (${Prisma.join(excluded)})
          ) AS "pendingApplications"
      `);

      if (rows && rows.length > 0) {
        const r = rows[0];
        return {
          pendingRenewals: Array.isArray(r.pendingRenewals) ? r.pendingRenewals : [],
          newInquiries: Array.isArray(r.newInquiries) ? r.newInquiries : [],
          unresolvedFeedback: Array.isArray(r.unresolvedFeedback) ? r.unresolvedFeedback : [],
          pendingPayments: Array.isArray(r.pendingPayments) ? r.pendingPayments : [],
          pendingOrderApprovals: Number(r.pendingOrderApprovals || 0),
          pendingApplications: Number(r.pendingApplications || 0),
        };
      }
    } catch (err) {
      console.warn("[getNeedsAttentionQueueCore] $queryRaw failed, falling back to Prisma queries:", err);
    }
  }

  // Fallback for test mock DBs without $queryRaw
  const combinedCountsPromise: Promise<{ pendingOrderApprovals: number; pendingApplications: number }> = Promise.all([
    typeof database.addOnPurchase?.count === "function"
      ? database.addOnPurchase.count({
          where: {
            paymentStatus: "PAID",
            approvalStatus: "PENDING_APPROVAL",
            user: { email: { notIn: DASHBOARD_EXCLUDED_EMAILS } },
          },
        })
      : Promise.resolve(0),
    typeof database.membershipApplication?.count === "function"
      ? database.membershipApplication.count({
          where: {
            status: {
              in: [
                "SUBMITTED",
                "UNDER_REVIEW",
                "ADDITIONAL_INFO_REQUIRED",
                "MODIFIED_PENDING_ACKNOWLEDGEMENT",
              ],
            },
            user: { email: { notIn: DASHBOARD_EXCLUDED_EMAILS } },
          },
        })
      : Promise.resolve(0),
  ]).then(([a, b]) => ({
    pendingOrderApprovals: Number(a || 0),
    pendingApplications: Number(b || 0),
  }));

  const [pendingRenewals, newInquiries, unresolvedFeedback, pendingPayments, combinedCounts] = await Promise.all([
    database.renewalRequest.findMany({
      where: {
        status: "SUBMITTED",
        user: { email: { notIn: DASHBOARD_EXCLUDED_EMAILS } },
      },
      select: {
        id: true,
        planName: true,
        durationMonths: true,
        user: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 5
    }),
    database.inquiry.findMany({
      where: { status: "NEW" },
      select: { id: true, fullName: true, message: true },
      orderBy: { createdAt: 'desc' },
      take: 5
    }),
    database.feedback.findMany({
      where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] } },
      select: {
        id: true,
        message: true,
        user: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 5
    }),
    database.payment.findMany({
      where: {
        status: "VERIFICATION_PENDING",
        user: { email: { notIn: DASHBOARD_EXCLUDED_EMAILS } },
      },
      select: {
        id: true,
        amount: true,
        paymentMethod: true,
        user: { select: { name: true, email: true } },
        invoice: { select: { id: true, invoiceNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 5
    }),
    combinedCountsPromise,
  ]);

  return {
    pendingRenewals,
    newInquiries,
    unresolvedFeedback,
    pendingPayments,
    pendingOrderApprovals: combinedCounts.pendingOrderApprovals,
    pendingApplications: combinedCounts.pendingApplications,
  }
}

export const getNeedsAttentionQueue = cache(async () => {
  await requireReadPermission("MEMBER_VIEW")
  return getNeedsAttentionQueueCore(db)
})

// --- Members Core Query ---
function compareMembersForSort(
  a: any,
  b: any,
  sortField?: string,
  sortDirection: "asc" | "desc" = "asc"
): number {
  const rankA = getPinnedBottomMemberRank(a);
  const rankB = getPinnedBottomMemberRank(b);
  if (rankA !== rankB) {
    return rankA - rankB;
  }

  // Keep pinned-bottom entries in their exact fixed order regardless of column sort
  if (rankA > 0) {
    return 0;
  }

  if (!sortField) {
    return 0;
  }

  const dir = sortDirection === "desc" ? -1 : 1;
  switch (sortField) {
    case "serNo": {
      if (a.serialNumber == null && b.serialNumber == null) return 0;
      if (a.serialNumber == null) return 1;
      if (b.serialNumber == null) return -1;
      return (a.serialNumber - b.serialNumber) * dir;
    }
    case "mid": {
      const valA = a.memberProfile?.memberId || "ZZZ";
      const valB = b.memberProfile?.memberId || "ZZZ";
      return valA.localeCompare(valB) * dir;
    }
    case "primaryMember": {
      const valA = a.name || "";
      const valB = b.name || "";
      return valA.localeCompare(valB) * dir;
    }
    case "from": {
      const valA = a.subscriptions?.[0]?.startDate ? new Date(a.subscriptions[0].startDate).getTime() : 0;
      const valB = b.subscriptions?.[0]?.startDate ? new Date(b.subscriptions[0].startDate).getTime() : 0;
      return (valA - valB) * dir;
    }
    case "to": {
      const valA = a.subscriptions?.[0]?.endDate ? new Date(a.subscriptions[0].endDate).getTime() : 0;
      const valB = b.subscriptions?.[0]?.endDate ? new Date(b.subscriptions[0].endDate).getTime() : 0;
      return (valA - valB) * dir;
    }
    default:
      return 0;
  }
}

export async function getMembersCore(
  query?: string,
  page: number = 1,
  limit: number = 50,
  database: any = db,
  hasSensitiveView: boolean = true,
  sortField?: string,
  sortDirection?: "asc" | "desc",
  onlyArchived: boolean = false,
  custodianFilter?: string
) {
  const normalizedCustodianFilter = custodianFilter?.trim() || undefined;
  const custodianWhereClause =
    normalizedCustodianFilter === "UNASSIGNED"
      ? [{ memberProfile: { custodianId: null } }]
      : normalizedCustodianFilter && normalizedCustodianFilter !== "ALL"
      ? [{ memberProfile: { custodianId: normalizedCustodianFilter } }]
      : [];

  const baseWhere = {
    email: {
      notIn: EXCLUDED_MEMBER_EMAILS,
    },
    status: onlyArchived ? "ARCHIVED" : { notIn: ["ARCHIVED", "DELETED"] },
    ...(custodianWhereClause.length > 0 ? { AND: custodianWhereClause } : {}),
  };

  let where: any = baseWhere;
  if (query && query.trim()) {
    const rawQuery = query.trim();
    const unslashedQuery = rawQuery.replace(/[\/\s-]/g, "");

    const memberIdConditions: any[] = [
      { memberProfile: { memberId: { contains: rawQuery, mode: 'insensitive' as const } } }
    ];

    if (unslashedQuery && unslashedQuery !== rawQuery) {
      memberIdConditions.push(
        { memberProfile: { memberId: { contains: unslashedQuery, mode: 'insensitive' as const } } }
      );
    }

    const slashMatch = unslashedQuery.match(/^SEC([SD])?(\d{1,4})?([A-Z]{1,4})?$/i);
    if (slashMatch && !rawQuery.includes('/')) {
      const type = slashMatch[1] ? `/${slashMatch[1].toUpperCase()}` : '';
      const seq = slashMatch[2] ? `/${slashMatch[2]}` : '';
      const inits = slashMatch[3] ? `/${slashMatch[3].toUpperCase()}` : '';
      const slashedVariant = `SEC${type}${seq}${inits}`;
      if (slashedVariant !== rawQuery) {
        memberIdConditions.push(
          { memberProfile: { memberId: { contains: slashedVariant, mode: 'insensitive' as const } } }
        );
      }
    }

    where = {
      AND: [
        baseWhere,
        {
          OR: [
            { name: { contains: rawQuery, mode: 'insensitive' as const } },
            { email: { contains: rawQuery, mode: 'insensitive' as const } },
            { memberProfile: { mobileNumber: { contains: rawQuery, mode: 'insensitive' as const } } },
            { memberProfile: { spouseMobileNumber: { contains: rawQuery, mode: 'insensitive' as const } } },
            { memberProfile: { custodian: { firstName: { contains: rawQuery, mode: 'insensitive' as const } } } },
            { memberProfile: { custodian: { lastName: { contains: rawQuery, mode: 'insensitive' as const } } } },
            { memberProfile: { custodian: { employeeId: { contains: rawQuery, mode: 'insensitive' as const } } } },
            ...memberIdConditions,
          ]
        }
      ]
    };
  }

  // Fast optimized SQL path
  if (typeof database.$queryRaw === "function") {
    try {
      const offset = (page - 1) * limit;
      const statusCondition = onlyArchived
        ? Prisma.sql`AND u.status = 'ARCHIVED'`
        : Prisma.sql`AND u.status NOT IN ('ARCHIVED', 'DELETED')`;

      const custodianCondition =
        normalizedCustodianFilter === "UNASSIGNED"
          ? Prisma.sql`AND mp."custodianId" IS NULL`
          : normalizedCustodianFilter && normalizedCustodianFilter !== "ALL"
          ? Prisma.sql`AND mp."custodianId" = ${normalizedCustodianFilter}`
          : Prisma.empty;

      const pinnedRankSql = Prisma.sql`
        CASE
          WHEN LOWER(COALESCE(u.email, '')) = 'godgoku1021@gmail.com'
            OR LOWER(TRIM(REGEXP_REPLACE(COALESCE(u.name, ''), '^(mr|mrs|ms|miss|dr|prof|col|lt|brig|capt|grp\s*cpt|wg\s*cdr|major|gen)\.?\s+', '', 'i'))) = 'sagnik kar' THEN 1
          WHEN LOWER(COALESCE(u.email, '')) IN ('tanishalam61@gmail.com', 'tanishalam1@gmail.com')
            OR LOWER(TRIM(REGEXP_REPLACE(COALESCE(u.name, ''), '^(mr|mrs|ms|miss|dr|prof|col|lt|brig|capt|grp\s*cpt|wg\s*cdr|major|gen)\.?\s+', '', 'i'))) = 'tanish alam' THEN 2
          WHEN LOWER(COALESCE(u.email, '')) = 'docs.sunshineeldercare@gmail.com'
            OR LOWER(TRIM(REGEXP_REPLACE(COALESCE(u.name, ''), '^(mr|mrs|ms|miss|dr|prof|col|lt|brig|capt|grp\s*cpt|wg\s*cdr|major|gen)\.?\s+', '', 'i'))) = 'emergency operations team' THEN 3
          ELSE 0
        END
      `;

      const orderByClause = (() => {
        const isDesc = sortDirection === "desc";
        switch (sortField) {
          case "serNo":
            return isDesc
              ? Prisma.sql`(${pinnedRankSql}) ASC, (mp."serialNumber" IS NULL) ASC, mp."serialNumber" DESC, u."createdAt" DESC`
              : Prisma.sql`(${pinnedRankSql}) ASC, (mp."serialNumber" IS NULL) ASC, mp."serialNumber" ASC, u."createdAt" ASC`;
          case "mid":
            return isDesc
              ? Prisma.sql`(${pinnedRankSql}) ASC, COALESCE(mp."memberId", 'ZZZ') DESC, u."createdAt" DESC`
              : Prisma.sql`(${pinnedRankSql}) ASC, COALESCE(mp."memberId", 'ZZZ') ASC, u."createdAt" DESC`;
          case "primaryMember":
            return isDesc
              ? Prisma.sql`(${pinnedRankSql}) ASC, COALESCE(u.name, '') DESC, u."createdAt" DESC`
              : Prisma.sql`(${pinnedRankSql}) ASC, COALESCE(u.name, '') ASC, u."createdAt" DESC`;
          case "from":
            return isDesc
              ? Prisma.sql`(${pinnedRankSql}) ASC, COALESCE(EXTRACT(EPOCH FROM sub."startDate"), 0) DESC, u."createdAt" DESC`
              : Prisma.sql`(${pinnedRankSql}) ASC, COALESCE(EXTRACT(EPOCH FROM sub."startDate"), 0) ASC, u."createdAt" DESC`;
          case "to":
            return isDesc
              ? Prisma.sql`(${pinnedRankSql}) ASC, COALESCE(EXTRACT(EPOCH FROM sub."endDate"), 0) DESC, u."createdAt" DESC`
              : Prisma.sql`(${pinnedRankSql}) ASC, COALESCE(EXTRACT(EPOCH FROM sub."endDate"), 0) ASC, u."createdAt" DESC`;
          default:
            return Prisma.sql`(${pinnedRankSql}) ASC, (mp."serialNumber" IS NULL) ASC, mp."serialNumber" ASC, u."createdAt" DESC`;
        }
      })();

      let searchCondition = Prisma.empty;
      if (query && query.trim()) {
        const qTrim = query.trim();
        const unslashed = qTrim.replace(/[\/\s-]/g, "");
        const pattern = `%${qTrim}%`;
        const unslashedPattern = `%${unslashed}%`;

        searchCondition = Prisma.sql`
          AND (
            u.name ILIKE ${pattern} OR
            u.email ILIKE ${pattern} OR
            mp."memberId" ILIKE ${pattern} OR
            mp."memberId" ILIKE ${unslashedPattern} OR
            mp."mobileNumber" ILIKE ${pattern} OR
            mp."spouseMobileNumber" ILIKE ${pattern} OR
            custEmp."firstName" ILIKE ${pattern} OR
            custEmp."lastName" ILIKE ${pattern} OR
            (COALESCE(custEmp."firstName", '') || ' ' || COALESCE(custEmp."lastName", '')) ILIKE ${pattern} OR
            custEmp."employeeId" ILIKE ${pattern}
          )
        `;
      }

      const [rawRows, total, archivedCount] = await Promise.all([
        database.$queryRaw(Prisma.sql`
          SELECT 
            u.id,
            u.name,
            u.email,
            u.role,
            u.status,
            u."createdAt",
            CASE
              WHEN (${pinnedRankSql}) > 0 THEN NULL
              ELSE mp."serialNumber"
            END AS "serialNumber",
            mp.id AS "profileId",
            mp."memberId",
            mp."custodianId" AS "custodianId",
            mp.salutation,
            mp."firstName",
            mp."lastName",
            mp."spouseSalutation",
            mp."spouseFirstName",
            mp."spouseLastName",
            mp."spouseMobileNumber",
            mp."dateOfEnrollment",
            mp."enrollmentDate",
            mp."serviceAddress",
            mp."mobileNumber",
            mp."bloodGroup",
            mp."medicalConditions",
            mp."preferredVisitDay",
            mp."preferredVisitTime",
            custEmp.id AS "custodianEmpId",
            custEmp."employeeId" AS "custodianEmployeeId",
            custEmp."firstName" AS "custodianFirstName",
            custEmp."lastName" AS "custodianLastName",
            custEmp.designation AS "custodianDesignation",
            sub.id AS "subId",
            sub.status AS "subStatus",
            sub."startDate" AS "subStartDate",
            sub."endDate" AS "subEndDate",
            sub."durationMonths" AS "subDurationMonths",
            sub."variantType" AS "subVariantType",
            cp.name AS "carePlanName",
            cust.name AS "customPlanName",
            p.name AS "legacyPlanName",
            ins."providerName" AS "insuranceProvider",
            v."scheduledStart" AS "scheduledVisitDate"
          FROM "User" u
          LEFT JOIN "MemberProfile" mp ON mp."userId" = u.id
          LEFT JOIN "Employee" custEmp ON mp."custodianId" = custEmp.id
          LEFT JOIN LATERAL (
            SELECT s.id, s.status, s."startDate", s."endDate", s."durationMonths", s."variantType", s."carePlanId", s."planId", s."customPlanId"
            FROM "Subscription" s
            WHERE s."userId" = u.id
            ORDER BY
              CASE s.status
                WHEN 'ACTIVE' THEN 1
                WHEN 'EXPIRING' THEN 2
                WHEN 'SCHEDULED' THEN 3
                WHEN 'EXPIRED' THEN 4
                WHEN 'PENDING' THEN 5
                WHEN 'SUSPENDED' THEN 6
                WHEN 'CANCELLED' THEN 7
                ELSE 8
              END ASC,
              s."endDate" DESC NULLS LAST,
              s."createdAt" DESC
            LIMIT 1
          ) sub ON true
          LEFT JOIN "CarePlan" cp ON sub."carePlanId" = cp.id
          LEFT JOIN "Plan" p ON sub."planId" = p.id
          LEFT JOIN "CustomPlanAgreement" cust ON sub."customPlanId" = cust.id
          LEFT JOIN "InsuranceDetails" ins ON ins."memberProfileId" = mp.id
          LEFT JOIN LATERAL (
            SELECT cv."scheduledStart"
            FROM "CareVisit" cv
            JOIN "CareCase" cc ON cv."careCaseId" = cc.id
            WHERE cc."subscriptionId" = sub.id
              AND cv.status IN ('SCHEDULED', 'IN_PROGRESS')
            ORDER BY cv."scheduledStart" ASC
            LIMIT 1
          ) v ON true
          WHERE u.email NOT IN (${Prisma.join(EXCLUDED_MEMBER_EMAILS)})
            ${statusCondition}
            ${custodianCondition}
            ${searchCondition}
          ORDER BY ${orderByClause}
          LIMIT ${limit} OFFSET ${offset};
        `),
        database.user.count({ where }),
        database.user.count({
          where: {
            email: { notIn: EXCLUDED_MEMBER_EMAILS },
            status: "ARCHIVED",
          },
        }),
      ]);

      const enrichedMembers = (rawRows as any[]).map((r) => {
        const planName = r.carePlanName || r.customPlanName || r.legacyPlanName;
        const service = formatFullMembershipName(planName, r.subVariantType, r.subDurationMonths);

        const hasSpouse = Boolean(
          r.spouseFirstName?.trim() || r.spouseLastName?.trim()
        );

        const spouseParts = hasSpouse
          ? [
              r.spouseSalutation?.trim(),
              r.spouseFirstName?.trim(),
              r.spouseLastName?.trim(),
            ].filter(Boolean).join(" ").trim()
          : null;
        const secondaryName = spouseParts || null;

        const scheduledDate = r.scheduledVisitDate ? new Date(r.scheduledVisitDate) : null;
        const medical = hasSensitiveView ? (r.medicalConditions || null) : null;
        const custodian = r.custodianEmpId
          ? formatCustodianSummary({
              id: r.custodianEmpId,
              employeeId: r.custodianEmployeeId,
              firstName: r.custodianFirstName,
              lastName: r.custodianLastName,
              designation: r.custodianDesignation,
            })
          : null;

        return {
          id: r.id,
          name: r.name,
          email: r.email,
          role: r.role,
          status: r.status,
          createdAt: r.createdAt,
          serialNumber: r.serialNumber ?? null,
          custodian,
          service,
          secondaryName: secondaryName || null,
          primaryMobile: r.mobileNumber || null,
          secondaryMobile: r.spouseMobileNumber || null,
          scheduledVisitDate: scheduledDate,
          preferredVisitDay: r.preferredVisitDay || null,
          preferredVisitTime: r.preferredVisitTime || null,
          preferredScheduleDisplay: formatPreferredSchedule(
            r.preferredVisitDay,
            r.preferredVisitTime
          ),
          maskedMedicalConditions: medical,
          insuranceProvider: r.insuranceProvider || null,
          memberProfile: r.profileId
            ? {
                memberId: r.memberId,
                custodianId: r.custodianId ?? null,
                custodian,
                serialNumber: r.serialNumber ?? null,
                salutation: r.salutation,
                firstName: r.firstName,
                lastName: r.lastName,
                spouseSalutation: r.spouseSalutation,
                spouseFirstName: r.spouseFirstName,
                spouseLastName: r.spouseLastName,
                spouseMobileNumber: r.spouseMobileNumber,
                dateOfEnrollment: r.enrollmentDate || r.dateOfEnrollment,
                enrollmentDate: r.enrollmentDate || r.dateOfEnrollment,
                serviceAddress: r.serviceAddress,
                mobileNumber: r.mobileNumber,
                bloodGroup: r.bloodGroup,
                medicalConditions: r.medicalConditions,
                preferredVisitDay: r.preferredVisitDay,
                preferredVisitTime: r.preferredVisitTime,
                insuranceDetails: r.insuranceProvider ? { providerName: r.insuranceProvider } : null,
              }
            : null,
          subscriptions: r.subId
            ? [
                {
                  id: r.subId,
                  status: r.subStatus,
                  startDate: r.subStartDate,
                  endDate: r.subEndDate,
                  durationMonths: r.subDurationMonths,
                  variantType: r.subVariantType,
                  carePlan: r.carePlanName ? { name: r.carePlanName } : null,
                  plan: null,
                  customPlan: null,
                },
              ]
            : [],
        };
      });

      return { members: enrichedMembers, total, pages: Math.ceil(total / limit), archivedCount };
    } catch (sqlErr) {
      console.warn("[getMembersCore] Fast SQL query fallback to Prisma:", sqlErr);
    }
  }

  const [members, total, archivedCount] = await Promise.all([
    database.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        memberProfile: {
          select: {
            memberId: true,
            serialNumber: true,
            salutation: true,
            firstName: true,
            lastName: true,
            spouseSalutation: true,
            spouseFirstName: true,
            spouseLastName: true,
            spouseMobileNumber: true,
            dateOfEnrollment: true,
            enrollmentDate: true,
            serviceAddress: true,
            mobileNumber: true,
            bloodGroup: true,
            medicalConditions: true,
            preferredVisitDay: true,
            preferredVisitTime: true,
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
            insuranceDetails: {
              select: {
                providerName: true,
                policyNumber: true,
              }
            }
          }
        },
        subscriptions: {
          select: {
            id: true,
            status: true,
            startDate: true,
            endDate: true,
            durationMonths: true,
            variantType: true,
            plan: { select: { name: true } },
            carePlan: { select: { name: true } },
            customPlan: { select: { name: true } },
            careCases: {
              select: {
                visits: {
                  where: {
                    status: { in: ['SCHEDULED', 'IN_PROGRESS'] }
                  },
                  select: {
                    scheduledStart: true,
                    status: true,
                  },
                  orderBy: { scheduledStart: 'asc' },
                  take: 1
                }
              },
              take: 1
            }
          },
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        elders: {
          select: {
            cases: {
              select: {
                visits: {
                  where: {
                    status: { in: ['SCHEDULED', 'IN_PROGRESS'] }
                  },
                  select: {
                    scheduledStart: true,
                    status: true,
                  },
                  orderBy: { scheduledStart: 'asc' },
                  take: 1
                }
              },
              take: 1
            }
          },
          take: 1
        }
      },
      orderBy: { createdAt: 'desc' },
      skip: 0,
      take: 10000
    }),
    database.user.count({ where }),
    database.user.count({
      where: {
        email: { notIn: EXCLUDED_MEMBER_EMAILS },
        status: "ARCHIVED",
      },
    }),
  ]);

  let enrichedMembers = members.map((m: any) => {
    const sub = m.subscriptions?.[0];
    const planName = sub?.carePlan?.name || sub?.plan?.name || sub?.customPlan?.name;
    const service = formatFullMembershipName(planName, sub?.variantType, sub?.durationMonths);

    const hasSpouse = Boolean(
      m.memberProfile?.spouseFirstName?.trim() ||
      m.memberProfile?.spouseLastName?.trim()
    );

    const spouseParts = hasSpouse
      ? [
          m.memberProfile?.spouseSalutation?.trim(),
          m.memberProfile?.spouseFirstName?.trim(),
          m.memberProfile?.spouseLastName?.trim(),
        ].filter(Boolean).join(" ").trim()
      : null;
    const secondaryName = spouseParts || null;

    // Sourced scheduled visit date
    const visitFromSub = sub?.careCases?.[0]?.visits?.[0]?.scheduledStart;
    const visitFromElder = m.elders?.[0]?.cases?.[0]?.visits?.[0]?.scheduledStart;
    const scheduledDate = visitFromSub || visitFromElder || null;

    // Restrict medical information to authorized administrators
    const medical = hasSensitiveView ? (m.memberProfile?.medicalConditions || null) : null;

    // Health Insurance
    const insuranceProvider = m.memberProfile?.insuranceDetails?.providerName || null;

    // Authoritative Serial No.: stored DB serialNumber (or extracted from canonical MID when mock omits serialNumber).
    // Excluded/pinned accounts strictly receive null. Never use row-index or createdAt.
    const isPinnedOrExcluded = getPinnedBottomMemberRank(m) > 0;
    const resolvedSerial = isPinnedOrExcluded
      ? null
      : typeof m.memberProfile?.serialNumber === "number"
        ? m.memberProfile.serialNumber
        : MemberIdentityService.extractSerialFromMemberId(m.memberProfile?.memberId);

    const custodian = formatCustodianSummary(m.memberProfile?.custodian);

    return {
      ...m,
      name: m.name,
      serialNumber: resolvedSerial,
      custodian,
      service,
      secondaryName: secondaryName || null,
      primaryMobile: m.memberProfile?.mobileNumber || null,
      secondaryMobile: m.memberProfile?.spouseMobileNumber || null,
      scheduledVisitDate: scheduledDate,
      preferredVisitDay: m.memberProfile?.preferredVisitDay || null,
      preferredVisitTime: m.memberProfile?.preferredVisitTime || null,
      preferredScheduleDisplay: formatPreferredSchedule(
        m.memberProfile?.preferredVisitDay,
        m.memberProfile?.preferredVisitTime
      ),
      maskedMedicalConditions: medical,
      insuranceProvider: insuranceProvider,
    };
  });

  // Always place pinned-bottom entries at the bottom in fixed order and apply optional column sort
  enrichedMembers.sort((a: any, b: any) =>
    compareMembersForSort(a, b, sortField, sortDirection)
  );

  const offset = (page - 1) * limit;
  const paginatedMembers = enrichedMembers.slice(offset, offset + limit);

  return { members: paginatedMembers, total, pages: Math.ceil(total / limit), archivedCount };
}

// --- Members Server Action ---
export async function getMembers(
  query?: string,
  page: number = 1,
  limit: number = 50,
  sortField?: string,
  sortDirection?: "asc" | "desc",
  onlyArchived: boolean = false,
  custodianFilter?: string
) {
  const { userId, email } = await requireReadPermission("MEMBER_VIEW");
  const hasSensitiveView = await AuthorizationService.can(userId, "MEMBER_SENSITIVE_VIEW", email);
  return getMembersCore(query, page, limit, db, hasSensitiveView, sortField, sortDirection, onlyArchived, custodianFilter);
}

// --- Membership Date Modification Core Logic ---
export async function updateMembershipDatesCore(
  subscriptionId: string,
  newStartDateStr: string,
  newEndDateStr?: string | null,
  sessionUserId: string = "system",
  database: any = db
) {
  if (!newStartDateStr) {
    return { success: false, error: "A valid start date is required." };
  }

  const newStartDate = new Date(newStartDateStr);
  if (isNaN(newStartDate.getTime())) {
    return { success: false, error: "Invalid start date format." };
  }

  const subscription = await database.subscription.findUnique({
    where: { id: subscriptionId },
  });

  if (!subscription) {
    return { success: false, error: "Subscription record not found." };
  }

  if (subscription.status === "EXPIRED" || subscription.status === "CANCELLED" || subscription.status === "MIGRATED") {
    return {
      success: false,
      error: "Cannot modify historical expired, cancelled, or migrated membership periods.",
    };
  }

  const durationMonths = subscription.durationMonths || 1;
  const calculatedEndDate = calculateMembershipEndDate(newStartDate, durationMonths);

  let finalEndDate = calculatedEndDate;
  let isManualEndDate = false;

  if (newEndDateStr) {
    const parsedEndDate = new Date(newEndDateStr);
    if (isNaN(parsedEndDate.getTime())) {
      return { success: false, error: "Invalid end date format." };
    }
    if (parsedEndDate <= newStartDate) {
      return { success: false, error: "Membership end date must be later than start date." };
    }
    finalEndDate = parsedEndDate;
    isManualEndDate = finalEndDate.getTime() !== calculatedEndDate.getTime();
  }

  await database.$transaction(async (tx: any) => {
    await tx.subscription.update({
      where: { id: subscription.id },
      data: {
        startDate: newStartDate,
        endDate: finalEndDate,
      },
    });

    await tx.auditLog.create({
      data: {
        action: "MEMBERSHIP_DATES_UPDATED",
        entityType: "SUBSCRIPTION",
        entityId: subscription.id,
        actorUserId: sessionUserId,
        metadata: {
          userId: subscription.userId,
          previousStartDate: subscription.startDate,
          previousEndDate: subscription.endDate,
          newStartDate,
          newEndDate: finalEndDate,
          calculatedEndDate,
          isManualEndDate,
          durationMonths,
        },
      },
    });
  });

  return {
    success: true,
    startDate: newStartDate,
    endDate: finalEndDate,
    isManualEndDate,
  };
}

export async function updateMembershipDates(
  subscriptionId: string,
  newStartDateStr: string,
  newEndDateStr?: string | null
) {
  const sessionUserId = await requirePermission("MEMBER_MANAGE");
  const result = await updateMembershipDatesCore(subscriptionId, newStartDateStr, newEndDateStr, sessionUserId, db);
  if (result.success) {
    revalidatePath("/admin/members");
    const sub = await db.subscription.findUnique({ where: { id: subscriptionId }, select: { userId: true } });
    if (sub?.userId) {
      revalidatePath(`/admin/members/${sub.userId}`);
    }
  }
  return result;
}

export async function updateMembershipStartDateCore(
  subscriptionId: string,
  newStartDateStr: string,
  sessionUserId: string,
  database: any = db
) {
  return updateMembershipDatesCore(subscriptionId, newStartDateStr, null, sessionUserId, database);
}

export async function updateMembershipStartDate(
  subscriptionId: string,
  newStartDateStr: string
) {
  return updateMembershipDates(subscriptionId, newStartDateStr, null);
}

// --- Comprehensive Member Profile Editing ---
export interface AdminUpdateMemberInput {
  userId: string;
  salutation?: string | null;
  firstName: string;
  lastName: string;
  email: string;
  mobileNumber: string;
  alternateNumber?: string | null;
  serviceAddress?: string | null;
  nearestLandmark?: string | null;
  dateOfBirth?: string | Date | null;
  gender?: string | null;
  bloodGroup?: string | null;
  idProofType?: string | null;
  idProofNumber?: string | null;

  // Spouse / Secondary Member
  hasSpouse?: boolean;
  spouseSalutation?: string | null;
  spouseFirstName?: string | null;
  spouseLastName?: string | null;
  spouseMobileNumber?: string | null;
  spouseDateOfBirth?: string | Date | null;
  spouseGender?: string | null;
  spouseIdProofType?: string | null;
  spouseIdProofNumber?: string | null;

  // Membership & Dates
  dateOfEnrollment?: string | Date | null;
  enrollmentDate?: string | Date | null;
  carePlanId?: string | null;
  startDate?: string | Date | null;
  endDate?: string | Date | null;
  durationMonths?: number | null;

  // Medical & Health Profile
  medicalConditions?: string | null;
  hospitalForSos?: string | null;
  shiftAuthorization?: boolean;

  // Insurance
  insuranceProvider?: string | null;
  policyNumber?: string | null;
  coverageAmount?: string | null;

  // Contacts
  emergencyContactName?: string | null;
  emergencyContactRelationship?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactAlternatePhone?: string | null;
  emergencyContactEmail?: string | null;

  sponsorSalutation?: string | null;
  sponsorFirstName?: string | null;
  sponsorLastName?: string | null;
  sponsorName?: string | null;
  sponsorRelationship?: string | null;
  sponsorMobile?: string | null;
  sponsorAlternateNumber?: string | null;
  sponsorEmail?: string | null;

  // Preferred Care Visit Schedule
  preferredVisitDay?: string | null;
  preferredVisitTime?: string | null;
  preferredVisitFrequency?: string | null;
  preferredVisitFortnightlyPattern?: string | null;
}

const MEMBER_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseOptionalMemberCalendarDate(
  value: string | Date | null | undefined,
  fieldLabel: string
): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === "string" && value.trim() === "") return null;

  const parsed = parseCalendarDateToUTC(value);
  if (parsed) return parsed;

  if (value instanceof Date && !isNaN(value.getTime())) {
    return value;
  }

  throw new Error(`Invalid date value for ${fieldLabel}.`);
}

export async function adminUpdateMemberCore(
  input: AdminUpdateMemberInput,
  actorUserId: string,
  database: any = db,
  hasSensitiveView: boolean = true
): Promise<{ success: boolean; error?: string; userId?: string; scheduleSyncWarning?: string }> {
  if (!input.userId) {
    return { success: false, error: "Member ID is required." };
  }
  if (!input.firstName?.trim() || !input.lastName?.trim()) {
    return { success: false, error: "First and last name are required." };
  }
  if (!input.email?.trim()) {
    return { success: false, error: "Email address is required." };
  }

  const normalizedEmail = input.email.toLowerCase().trim();
  if (!MEMBER_EMAIL_REGEX.test(normalizedEmail)) {
    return { success: false, error: "Please enter a valid primary email address." };
  }

  if (input.emergencyContactEmail?.trim() && !MEMBER_EMAIL_REGEX.test(input.emergencyContactEmail.trim())) {
    return { success: false, error: "Please enter a valid emergency contact email address." };
  }

  if (input.sponsorEmail?.trim() && !MEMBER_EMAIL_REGEX.test(input.sponsorEmail.trim())) {
    return { success: false, error: "Please enter a valid sponsor email address." };
  }

  if (!input.mobileNumber?.trim()) {
    return { success: false, error: "Primary mobile number is required." };
  }

  const cleanMobile = input.mobileNumber.replace(/\D/g, "");
  if (cleanMobile.length < 10) {
    return { success: false, error: "Primary mobile number must be at least 10 digits." };
  }

  if (input.spouseMobileNumber?.trim()) {
    const cleanSpouseMobile = input.spouseMobileNumber.replace(/\D/g, "");
    if (cleanSpouseMobile.length < 10) {
      return { success: false, error: "Secondary mobile number must be at least 10 digits." };
    }
  }

  let parsedDob: Date | null | undefined;
  let parsedSpouseDob: Date | null | undefined;
  let parsedEnrollment: Date | null | undefined;
  let parsedSubStart: Date | null | undefined;
  let parsedSubEnd: Date | null | undefined;

  try {
    parsedDob = parseOptionalMemberCalendarDate(input.dateOfBirth, "Date of Birth");
    parsedSpouseDob = parseOptionalMemberCalendarDate(input.spouseDateOfBirth, "Spouse Date of Birth");
    const enrollmentInput = input.enrollmentDate !== undefined ? input.enrollmentDate : input.dateOfEnrollment;
    parsedEnrollment = parseOptionalMemberCalendarDate(enrollmentInput, "Date of Enrollment");
    parsedSubStart = parseOptionalMemberCalendarDate(input.startDate, "Membership Start Date");
    parsedSubEnd = parseOptionalMemberCalendarDate(input.endDate, "Membership End Date");
  } catch (dateErr: any) {
    return { success: false, error: dateErr?.message || "Invalid date format provided." };
  }

  if (parsedSubStart && parsedSubEnd && parsedSubEnd.getTime() <= parsedSubStart.getTime()) {
    return { success: false, error: "Membership end date must be later than start date." };
  }

  try {
    const txResult = await database.$transaction(async (tx: any) => {
      // 1. Fetch current user and profile for before snapshot
      const currentUser = await tx.user.findUnique({
        where: { id: input.userId },
        include: {
          memberProfile: {
            include: {
              sponsor: true,
              insuranceDetails: true,
              medicalAuth: true,
            }
          },
          subscriptions: {
            orderBy: { createdAt: "desc" },
            take: 10,
          },
          emergencyContact: true,
        }
      });

      if (!currentUser) {
        return { success: false as const, error: "Member not found." };
      }

      // 2. Canonical Email Replacement check (User.email is authoritative)
      const previousUserEmail = (currentUser.email || "").toLowerCase().trim();
      const previousProfileEmail = (currentUser.memberProfile?.email || "").toLowerCase().trim();
      const emailChanged = normalizedEmail !== previousUserEmail;

      if (emailChanged) {
        const existingByEmail = await tx.user.findUnique({
          where: { email: normalizedEmail },
          select: { id: true },
        });
        if (existingByEmail && existingByEmail.id !== currentUser.id) {
          return { success: false as const, error: "Email address is already in use by another account." };
        }
      }

      const existingProfile = currentUser.memberProfile;
      const beforeSnapshot = {
        name: currentUser.name,
        email: currentUser.email,
        profileEmail: existingProfile?.email || null,
        profile: existingProfile ? {
          firstName: existingProfile.firstName,
          lastName: existingProfile.lastName,
          mobileNumber: existingProfile.mobileNumber,
          serviceAddress: existingProfile.serviceAddress,
          spouseFirstName: existingProfile.spouseFirstName,
          spouseLastName: existingProfile.spouseLastName,
          spouseMobileNumber: existingProfile.spouseMobileNumber,
          bloodGroup: existingProfile.bloodGroup,
          dateOfEnrollment: existingProfile.dateOfEnrollment,
        } : null,
      };

      // 3. Build User update payload (reset verification & bump sessionVersion on email change)
      const salutation = input.salutation !== undefined
        ? ((input.salutation || "").trim() || existingProfile?.salutation || "Mr")
        : (existingProfile?.salutation || "Mr");
      const fullName = `${salutation} ${input.firstName.trim()} ${input.lastName.trim()}`.trim();

      const userUpdateData: any = {
        name: fullName,
        email: normalizedEmail,
      };
      if (emailChanged) {
        userUpdateData.emailVerified = null;
        if (typeof currentUser.sessionVersion === "number") {
          userUpdateData.sessionVersion = currentUser.sessionVersion + 1;
        }
      }

      // 4. Build MemberProfile update payload without clobbering unspecified optional fields.
      // CRITICAL: Member ID is strictly PRESERVED! Never modify or overwrite memberId.
      const profileData: any = {
        salutation,
        firstName: input.firstName.trim(),
        lastName: input.lastName.trim(),
        email: normalizedEmail,
        mobileNumber: input.mobileNumber.trim(),
      };

      if (input.alternateNumber !== undefined) {
        profileData.alternateNumber = input.alternateNumber?.trim() || null;
      }
      if (input.serviceAddress !== undefined) {
        profileData.serviceAddress = input.serviceAddress?.trim() || null;
      }
      if (input.nearestLandmark !== undefined) {
        profileData.nearestLandmark = input.nearestLandmark?.trim() || null;
      }
      if (input.gender !== undefined) {
        profileData.gender = input.gender?.trim() || null;
      }
      if (input.bloodGroup !== undefined) {
        profileData.bloodGroup = input.bloodGroup?.trim() || null;
      }
      if (input.idProofType !== undefined) {
        profileData.idProofType = input.idProofType?.trim() || null;
      }
      if (hasSensitiveView && input.idProofNumber !== undefined && input.idProofNumber !== null) {
        profileData.idProofNumber = input.idProofNumber.trim() || null;
      }
      if (parsedDob !== undefined) {
        profileData.dateOfBirth = parsedDob;
      }
      if (parsedEnrollment !== undefined) {
        profileData.enrollmentDate = parsedEnrollment;
        profileData.dateOfEnrollment = parsedEnrollment;
      }

      // Spouse handling:
      if (input.hasSpouse === false) {
        profileData.spouseSalutation = null;
        profileData.spouseFirstName = null;
        profileData.spouseLastName = null;
        profileData.spouseMobileNumber = null;
        profileData.spouseDateOfBirth = null;
        profileData.spouseGender = null;
        profileData.spouseIdProofType = null;
        if (hasSensitiveView) {
          profileData.spouseIdProofNumber = null;
        }
      } else if (
        input.hasSpouse === true ||
        input.spouseFirstName !== undefined ||
        input.spouseLastName !== undefined ||
        input.spouseMobileNumber !== undefined
      ) {
        if (input.spouseSalutation !== undefined) {
          profileData.spouseSalutation = (input.spouseSalutation || "").trim() || existingProfile?.spouseSalutation || "Mr";
        } else if (!existingProfile?.spouseSalutation) {
          profileData.spouseSalutation = "Mr";
        }
        if (input.spouseFirstName !== undefined) {
          profileData.spouseFirstName = input.spouseFirstName?.trim() || null;
        }
        if (input.spouseLastName !== undefined) {
          profileData.spouseLastName = input.spouseLastName?.trim() || null;
        }
        if (input.spouseMobileNumber !== undefined) {
          profileData.spouseMobileNumber = input.spouseMobileNumber?.trim() || null;
        }
        if (input.spouseGender !== undefined) {
          profileData.spouseGender = input.spouseGender?.trim() || null;
        }
        if (input.spouseIdProofType !== undefined) {
          profileData.spouseIdProofType = input.spouseIdProofType?.trim() || null;
        }
        if (hasSensitiveView && input.spouseIdProofNumber !== undefined && input.spouseIdProofNumber !== null) {
          profileData.spouseIdProofNumber = input.spouseIdProofNumber.trim() || null;
        }
        if (parsedSpouseDob !== undefined) {
          profileData.spouseDateOfBirth = parsedSpouseDob;
        }
      }

      if (hasSensitiveView && input.medicalConditions !== undefined) {
        profileData.medicalConditions = input.medicalConditions?.trim() || null;
      }

      if (input.preferredVisitDay !== undefined) {
        profileData.preferredVisitDay = input.preferredVisitDay?.trim() || null;
      }
      if (input.preferredVisitTime !== undefined) {
        profileData.preferredVisitTime = normalize12HourTime(input.preferredVisitTime);
      }
      if (input.preferredVisitFrequency !== undefined) {
        profileData.preferredVisitFrequency = input.preferredVisitFrequency?.trim() || "WEEKLY";
      }
      if (input.preferredVisitFortnightlyPattern !== undefined) {
        profileData.preferredVisitFortnightlyPattern = input.preferredVisitFortnightlyPattern?.trim() || null;
      }

      // 5. Subscription update preparation (authoritative subscription)
      const sub = selectAuthoritativeSubscription(currentUser.subscriptions || []) || currentUser.subscriptions?.[0];
      const subData: any = {};
      if (sub) {
        if (parsedSubStart) {
          subData.startDate = parsedSubStart;
        }
        if (parsedSubEnd) {
          subData.endDate = parsedSubEnd;
        }
        const effectiveStart = subData.startDate || sub.startDate;
        const effectiveEnd = subData.endDate || sub.endDate;
        if (
          (subData.startDate || subData.endDate) &&
          effectiveStart &&
          effectiveEnd &&
          new Date(effectiveEnd).getTime() <= new Date(effectiveStart).getTime()
        ) {
          return { success: false as const, error: "Membership end date must be later than start date." };
        }
        if (input.carePlanId) {
          subData.carePlanId = input.carePlanId;
        }
        if (input.durationMonths && input.durationMonths > 0) {
          subData.durationMonths = input.durationMonths;
        }
      }

      // Execute core user + profile (+ subscription if updating existing profile) in parallel
      let memberProfileId: string;
      const coreWrites: Promise<any>[] = [
        tx.user.update({
          where: { id: currentUser.id },
          data: userUpdateData,
        }),
      ];

      if (existingProfile) {
        memberProfileId = existingProfile.id;
        coreWrites.push(
          tx.memberProfile.update({
            where: { id: memberProfileId },
            data: profileData,
          })
        );
        if (sub && Object.keys(subData).length > 0) {
          coreWrites.push(
            tx.subscription.update({
              where: { id: sub.id },
              data: subData,
            })
          );
        }
        await Promise.all(coreWrites);
      } else {
        coreWrites.push(
          tx.memberProfile.create({
            data: {
              userId: currentUser.id,
              ...profileData,
            }
          })
        );
        if (sub && Object.keys(subData).length > 0) {
          coreWrites.push(
            tx.subscription.update({
              where: { id: sub.id },
              data: subData,
            })
          );
        }
        const results = await Promise.all(coreWrites);
        memberProfileId = results[1].id;
      }

      // 6-10. Batch all independent related-record upserts, token/session cleanup, and audit log in parallel
      const childOps: Promise<any>[] = [];

      // Emergency Contact
      const hasEmergencyFields =
        input.emergencyContactName !== undefined ||
        input.emergencyContactRelationship !== undefined ||
        input.emergencyContactPhone !== undefined ||
        input.emergencyContactAlternatePhone !== undefined ||
        input.emergencyContactEmail !== undefined;
      if (hasEmergencyFields) {
        const existingEmg = currentUser.emergencyContact;
        const resolvedEmgName = input.emergencyContactName !== undefined
          ? (input.emergencyContactName?.trim() || null)
          : (existingEmg?.fullName || null);
        const resolvedEmgPhone = !hasSensitiveView || input.emergencyContactPhone === "HIDDEN"
          ? (existingEmg?.phone || null)
          : (input.emergencyContactPhone !== undefined
              ? (input.emergencyContactPhone?.trim() || null)
              : (existingEmg?.phone || null));
        const resolvedEmgRel = input.emergencyContactRelationship !== undefined
          ? (input.emergencyContactRelationship?.trim() || null)
          : (existingEmg?.relationship || null);
        const resolvedEmgAlt = !hasSensitiveView || input.emergencyContactAlternatePhone === "HIDDEN"
          ? (existingEmg?.alternatePhone || null)
          : (input.emergencyContactAlternatePhone !== undefined
              ? (input.emergencyContactAlternatePhone?.trim() || null)
              : (existingEmg?.alternatePhone || null));
        const resolvedEmgEmail = input.emergencyContactEmail !== undefined
          ? (input.emergencyContactEmail?.trim()?.toLowerCase() || null)
          : (existingEmg?.email || null);

        if (existingEmg || resolvedEmgName || resolvedEmgPhone) {
          const payload = {
            fullName: resolvedEmgName || "Emergency Contact",
            relationship: resolvedEmgRel || "Contact",
            phone: resolvedEmgPhone || "",
            alternatePhone: resolvedEmgAlt,
            email: resolvedEmgEmail,
          };
          childOps.push(
            tx.emergencyContact.upsert({
              where: { userId: currentUser.id },
              update: payload,
              create: {
                userId: currentUser.id,
                ...payload,
              }
            })
          );
        }
      }

      // Sponsor Details (Sponsor email remains strictly independent of primary member email)
      const hasSponsorInput =
        input.sponsorSalutation !== undefined ||
        input.sponsorFirstName !== undefined ||
        input.sponsorLastName !== undefined ||
        input.sponsorName !== undefined ||
        input.sponsorRelationship !== undefined ||
        input.sponsorMobile !== undefined ||
        input.sponsorAlternateNumber !== undefined ||
        input.sponsorEmail !== undefined;
      if (hasSponsorInput) {
        const existingSponsor = existingProfile?.sponsor;
        const sponsorFirstName = input.sponsorFirstName !== undefined
          ? (input.sponsorFirstName?.trim() || "")
          : (input.sponsorName?.trim()
              ? input.sponsorName.trim().split(/\s+/)[0]
              : (existingSponsor?.firstName || ""));
        const sponsorLastName = input.sponsorLastName !== undefined
          ? (input.sponsorLastName?.trim() || "")
          : (input.sponsorName?.trim()
              ? input.sponsorName.trim().split(/\s+/).slice(1).join(" ")
              : (existingSponsor?.lastName || ""));
        const sponsorMobileVal = input.sponsorMobile !== undefined
          ? (input.sponsorMobile?.trim() || "")
          : (existingSponsor?.mobileNumber || "");
        const sponsorEmailVal = input.sponsorEmail !== undefined
          ? (input.sponsorEmail?.trim() || null)
          : (existingSponsor?.email || null);
        const sponsorRelVal = input.sponsorRelationship !== undefined
          ? (input.sponsorRelationship?.trim() || "Sponsor")
          : (existingSponsor?.relationship || "Sponsor");
        const sponsorAltVal = input.sponsorAlternateNumber !== undefined
          ? (input.sponsorAlternateNumber?.trim() || null)
          : (existingSponsor?.alternateNumber || null);
        const hasNonEmptySponsorData = Boolean(
          sponsorFirstName ||
          sponsorLastName ||
          input.sponsorName?.trim() ||
          sponsorMobileVal ||
          sponsorEmailVal
        );

        if (existingSponsor || hasNonEmptySponsorData) {
          const sponsorSalutation = input.sponsorSalutation !== undefined
            ? ((input.sponsorSalutation || "").trim() || existingSponsor?.salutation || "Mr")
            : (existingSponsor?.salutation || "Mr");
          const sponsorFullName =
            [sponsorSalutation, sponsorFirstName, sponsorLastName].filter(Boolean).join(" ") ||
            input.sponsorName?.trim() ||
            existingSponsor?.fullName ||
            "Sponsor";

          const sponsorPayload = {
            salutation: sponsorSalutation,
            firstName: sponsorFirstName || null,
            lastName: sponsorLastName || null,
            fullName: sponsorFullName,
            relationship: sponsorRelVal,
            mobileNumber: sponsorMobileVal,
            alternateNumber: sponsorAltVal,
            email: sponsorEmailVal,
          };
          childOps.push(
            tx.sponsor.upsert({
              where: { memberProfileId },
              update: sponsorPayload,
              create: {
                memberProfileId,
                ...sponsorPayload,
              }
            })
          );
        }
      }

      // Insurance Details (Policy number protected by MEMBER_SENSITIVE_VIEW)
      if (
        hasSensitiveView &&
        (input.insuranceProvider !== undefined || input.policyNumber !== undefined || input.coverageAmount !== undefined)
      ) {
        const existingIns = existingProfile?.insuranceDetails;
        const providerName = input.insuranceProvider !== undefined
          ? (input.insuranceProvider?.trim() || "")
          : (existingIns?.providerName || "");
        const policyNumber = input.policyNumber !== undefined
          ? (input.policyNumber?.trim() || "")
          : (existingIns?.policyNumber || "");
        const coverageAmount = input.coverageAmount !== undefined
          ? (input.coverageAmount?.trim() || null)
          : (existingIns?.coverageAmount || null);

        if (existingIns || providerName || policyNumber) {
          const insPayload = {
            providerName: providerName || "Insurance",
            policyNumber: policyNumber || "N/A",
            coverageAmount,
          };
          childOps.push(
            tx.insuranceDetails.upsert({
              where: { memberProfileId },
              update: insPayload,
              create: {
                memberProfileId,
                ...insPayload,
              }
            })
          );
        }
      }

      // Medical Authorization
      if (input.hospitalForSos !== undefined || input.shiftAuthorization !== undefined) {
        const existingMedAuth = existingProfile?.medicalAuth;
        const resolvedHospitalForSos = !hasSensitiveView || input.hospitalForSos === "HIDDEN"
          ? (existingMedAuth?.hospitalForSos || null)
          : (input.hospitalForSos !== undefined
              ? (input.hospitalForSos?.trim() || null)
              : (existingMedAuth?.hospitalForSos || null));
        const medPayload = {
          hospitalForSos: resolvedHospitalForSos,
          shiftAuthorization: input.shiftAuthorization !== undefined
            ? Boolean(input.shiftAuthorization)
            : Boolean(existingMedAuth?.shiftAuthorization),
        };
        childOps.push(
          tx.medicalAuthorization.upsert({
            where: { memberProfileId },
            update: medPayload,
            create: {
              memberProfileId,
              ...medPayload,
            }
          })
        );
      }

      // Clean up stale verification/OTP tokens & sessions for previous email on canonical email replacement
      if (emailChanged) {
        const oldEmailsToPurge = Array.from(
          new Set([previousUserEmail, previousProfileEmail].filter(Boolean))
        ).filter((oldEmail) => oldEmail !== normalizedEmail);

        if (oldEmailsToPurge.length > 0 && tx.verificationToken?.deleteMany) {
          const tokenIdentifiers = oldEmailsToPurge.flatMap((oldEmail) => [
            `verify_${oldEmail}`,
            `login_${oldEmail}`,
            `reset_${oldEmail}`,
            `login_attempts_${oldEmail}`,
            `verify_attempts_${oldEmail}`,
          ]);
          childOps.push(
            tx.verificationToken.deleteMany({
              where: { identifier: { in: tokenIdentifiers } },
            })
          );
        }

        if (tx.session?.deleteMany) {
          childOps.push(
            tx.session.deleteMany({
              where: { userId: currentUser.id },
            })
          );
        }
      }

      // Audit Log with explicit email-replacement audit trail & before/after snapshots
      childOps.push(
        tx.auditLog.create({
          data: {
            actorUserId,
            action: "MEMBER_UPDATED_BY_ADMIN",
            entityType: "USER",
            entityId: currentUser.id,
            metadata: {
              before: beforeSnapshot,
              after: {
                name: fullName,
                email: normalizedEmail,
                mobileNumber: input.mobileNumber.trim(),
                spouseName: profileData.spouseFirstName
                  ? `${profileData.spouseFirstName} ${profileData.spouseLastName || ""}`.trim()
                  : (input.spouseFirstName ? `${input.spouseFirstName} ${input.spouseLastName || ""}`.trim() : null),
                spouseMobileNumber: profileData.spouseMobileNumber ?? (input.spouseMobileNumber?.trim() || null),
                dateOfEnrollment: parsedEnrollment !== undefined
                  ? (parsedEnrollment ? parsedEnrollment.toISOString().split("T")[0] : null)
                  : (existingProfile?.dateOfEnrollment ? new Date(existingProfile.dateOfEnrollment).toISOString().split("T")[0] : null),
              },
              emailChanged,
              ...(emailChanged ? { previousEmail: previousUserEmail, newEmail: normalizedEmail } : {}),
              memberId: existingProfile?.memberId || "UNASSIGNED",
            }
          }
        })
      );

      await Promise.all(childOps);

      const shouldSyncSchedule = Boolean(
        input.preferredVisitDay !== undefined ||
        input.preferredVisitTime !== undefined ||
        input.preferredVisitFrequency !== undefined ||
        input.preferredVisitFortnightlyPattern !== undefined ||
        input.carePlanId !== undefined ||
        input.startDate !== undefined ||
        input.endDate !== undefined
      );

      return {
        success: true as const,
        userId: currentUser.id,
        memberProfileId,
        shouldSyncSchedule,
        scheduleParams: {
          newPreferredDay: profileData.preferredVisitDay,
          newPreferredTime: profileData.preferredVisitTime,
          newFrequency: profileData.preferredVisitFrequency,
          newFortnightlyPattern: profileData.preferredVisitFortnightlyPattern,
        },
      };
    }, { timeout: 10000 });

    if (!txResult.success) {
      return { success: false, error: txResult.error };
    }

    // Run recurring visit schedule sync strictly OUTSIDE the database transaction to prevent nested tx & 5000ms timeouts
    let scheduleSyncWarning: string | undefined;
    if (txResult.shouldSyncSchedule && (database === db || getSchedulerDb() !== db)) {
      try {
        await RecurringSchedulerService.syncRecurringVisitsOnPreferenceChange({
          memberProfileId: txResult.memberProfileId,
          ...txResult.scheduleParams,
          actorUserId,
        });
      } catch (scheduleErr: any) {
        console.warn("[adminUpdateMemberCore] Non-fatal recurring visit sync warning:", scheduleErr?.message || scheduleErr);
        scheduleSyncWarning = "Member details were saved, but recurring visit schedule sync will complete in the background.";
      }
    }

    return {
      success: true,
      userId: txResult.userId,
      ...(scheduleSyncWarning ? { scheduleSyncWarning } : {}),
    };
  } catch (error: any) {
    if (error?.code === "P2002") {
      return { success: false, error: "Email address or unique identifier is already in use by another account." };
    }
    if (error?.code === "P2028") {
      return { success: false, error: "The database took too long to save your changes. Please retry." };
    }
    return { success: false, error: error?.message || "Failed to update member." };
  }
}

export async function adminUpdateMember(formData: FormData) {
  const sessionUser = await requirePermission("MEMBER_MANAGE");
  try {
    await RateLimitService.checkLimit("ADMINISTRATIVE");
  } catch (error: any) {
    if (error?.name === "RateLimitError") {
      return { success: false, error: "Too many requests. Please try again later." };
    }
  }

  const hasSensitiveView = await AuthorizationService.can(sessionUser, "MEMBER_SENSITIVE_VIEW");

  const optStr = (key: string): string | null | undefined => {
    if (!formData.has(key)) return undefined;
    const raw = formData.get(key);
    if (typeof raw !== "string") return null;
    return raw || null;
  };

  const userId = formData.get("userId") as string;
  const salutation = optStr("salutation");
  const firstName = (formData.get("firstName") as string) || "";
  const lastName = (formData.get("lastName") as string) || "";
  const email = (formData.get("email") as string) || "";
  const mobileNumber = (formData.get("mobileNumber") as string) || "";

  const hasSpouseStr = formData.get("hasSpouse") as string | null;
  const hasSpouse = formData.has("hasSpouse")
    ? (hasSpouseStr === "true" || hasSpouseStr === "1" || hasSpouseStr === "on")
    : undefined;

  const dateOfEnrollment = optStr("dateOfEnrollment");
  const enrollmentDate = formData.has("enrollmentDate")
    ? optStr("enrollmentDate")
    : dateOfEnrollment;
  const durationMonthsStr = formData.get("durationMonths") as string | null;
  const durationMonths = formData.has("durationMonths")
    ? (durationMonthsStr ? parseInt(durationMonthsStr, 10) : null)
    : undefined;

  const medicalConditionsRaw = formData.has("medicalConditions")
    ? (formData.get("medicalConditions") as string)
    : undefined;
  const shiftAuthorization = formData.get("shiftAuthorization") === "true" || formData.get("shiftAuthorization") === "on";

  const input: AdminUpdateMemberInput = {
    userId,
    salutation,
    firstName,
    lastName,
    email,
    mobileNumber,
    alternateNumber: optStr("alternateNumber"),
    serviceAddress: optStr("serviceAddress"),
    nearestLandmark: optStr("nearestLandmark"),
    dateOfBirth: optStr("dateOfBirth"),
    gender: optStr("gender"),
    bloodGroup: optStr("bloodGroup"),
    idProofType: optStr("idProofType"),
    idProofNumber: optStr("idProofNumber"),

    hasSpouse,
    spouseSalutation: optStr("spouseSalutation"),
    spouseFirstName: optStr("spouseFirstName"),
    spouseLastName: optStr("spouseLastName"),
    spouseMobileNumber: optStr("spouseMobileNumber"),
    spouseDateOfBirth: optStr("spouseDateOfBirth"),
    spouseGender: optStr("spouseGender"),
    spouseIdProofType: optStr("spouseIdProofType"),
    spouseIdProofNumber: optStr("spouseIdProofNumber"),

    dateOfEnrollment,
    enrollmentDate,
    carePlanId: optStr("carePlanId"),
    startDate: optStr("startDate"),
    endDate: optStr("endDate"),
    durationMonths,

    medicalConditions: medicalConditionsRaw,
    hospitalForSos: optStr("hospitalForSos"),
    shiftAuthorization,

    insuranceProvider: optStr("insuranceProvider"),
    policyNumber: optStr("policyNumber"),
    coverageAmount: optStr("coverageAmount"),

    emergencyContactName: optStr("emergencyContactName"),
    emergencyContactRelationship: optStr("emergencyContactRelationship"),
    emergencyContactPhone: optStr("emergencyContactPhone"),
    emergencyContactAlternatePhone: optStr("emergencyContactAlternatePhone"),
    emergencyContactEmail: optStr("emergencyContactEmail"),

    sponsorSalutation: optStr("sponsorSalutation"),
    sponsorFirstName: optStr("sponsorFirstName"),
    sponsorLastName: optStr("sponsorLastName"),
    sponsorName: optStr("sponsorName"),
    sponsorRelationship: optStr("sponsorRelationship"),
    sponsorMobile: optStr("sponsorMobile"),
    sponsorAlternateNumber: optStr("sponsorAlternateNumber"),
    sponsorEmail: optStr("sponsorEmail"),

    preferredVisitDay: formData.has("preferredVisitDay")
      ? ((formData.get("preferredVisitDay") as string)?.trim() || null)
      : undefined,
    preferredVisitTime: formData.has("preferredVisitTime")
      ? ((formData.get("preferredVisitTime") as string)?.trim() || null)
      : undefined,
    preferredVisitFrequency: formData.has("preferredVisitFrequency")
      ? ((formData.get("preferredVisitFrequency") as string)?.trim() || null)
      : undefined,
    preferredVisitFortnightlyPattern: formData.has("preferredVisitFortnightlyPattern")
      ? ((formData.get("preferredVisitFortnightlyPattern") as string)?.trim() || null)
      : undefined,
  };

  const result = await adminUpdateMemberCore(input, sessionUser, db, hasSensitiveView);
  if (result.success && result.userId) {
    revalidatePath("/admin/members");
    revalidatePath(`/admin/members/${result.userId}`);
    revalidatePath(`/admin/members/${result.userId}/edit`);
    revalidatePath("/admin/renewals");
  }
  return result;
}

export async function getMemberDetails(userId: string) {
  const { userId: sessionUser, email } = await requireReadPermission("MEMBER_VIEW")

  // Check if they have sensitive view
  const hasSensitiveView = await AuthorizationService.can(sessionUser, "MEMBER_SENSITIVE_VIEW", email);

  // Consolidate relational fetching to eliminate connection pool contention and round-trips
  const user = await db.user.findUnique({
    where: { id: userId },
    include: {
      memberProfile: {
        include: {
          sponsor: true,
          insuranceDetails: true,
          medicalAuth: true,
          idProofDocument: true,
          spouseIdProofDocument: true,
          custodian: {
            select: {
              id: true,
              employeeId: true,
              firstName: true,
              lastName: true,
              designation: true,
              status: true,
            },
          },
        }
      },
      subscriptions: {
        include: {
          plan: true,
          carePlan: true,
          application: { select: { planNameSnapshot: true, carePlanSlug: true } },
          addOns: { include: { addOn: true } },
          customPlan: true,
        },
        orderBy: { createdAt: 'desc' }
      },
      renewalRequests: {
        orderBy: { createdAt: 'desc' }
      },
      emergencyContact: true,
      feedback: {
        orderBy: { createdAt: 'desc' }
      },
      invoices: {
        where: { invoiceNumber: { not: null } },
        orderBy: { issueDate: 'desc' }
      },
      receipts: {
        orderBy: { createdAt: 'desc' }
      },
      payments: {
        orderBy: { createdAt: 'desc' }
      },
    }
  });

  if (!user) {
    return null;
  }

  const profileId = user.memberProfile?.id;
  const [ownedDocuments, auditLogs] = await Promise.all([
    db.memberDocument.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    }),
    db.auditLog.findMany({
      where: {
        OR: [
          { actorUserId: userId },
          { entityId: userId, entityType: 'USER' },
          ...(profileId ? [{ entityId: profileId, entityType: 'MEMBER_PROFILE' }] : []),
        ]
      },
      orderBy: { createdAt: 'desc' },
      take: 30
    })
  ]);

  const fullUser: any = {
    ...user,
    ownedDocuments,
    auditLogs
  };

  if (!hasSensitiveView) {
    if (fullUser.memberProfile) {
      fullUser.memberProfile.idProofNumber = null as any;
      fullUser.memberProfile.spouseIdProofNumber = null as any;
      fullUser.memberProfile.idProofDocument = null as any;
      fullUser.memberProfile.spouseIdProofDocument = null as any;
    }
    if (fullUser.ownedDocuments) {
      fullUser.ownedDocuments = fullUser.ownedDocuments.filter((d: any) => d.documentType !== 'ID_PROOF');
    }
    if (fullUser.memberProfile?.insuranceDetails) {
      fullUser.memberProfile.insuranceDetails.policyNumber = "HIDDEN";
      fullUser.memberProfile.insuranceDetails.coverageAmount = "HIDDEN";
    }
    if (fullUser.memberProfile?.medicalAuth) {
      fullUser.memberProfile.medicalAuth.hospitalForSos = "HIDDEN";
    }
    if (fullUser.emergencyContact) {
      fullUser.emergencyContact.phone = "HIDDEN";
      fullUser.emergencyContact.alternatePhone = "HIDDEN";
    }
  }

  return fullUser;
}

// --- Renewal Requests & Renewal Management ---
export async function getRenewalManagementDashboard() {
  await requireReadPermission("RENEWAL_VIEW");
  const { getRenewalManagementDashboardData } = await import("@/lib/services/renewal-management");
  return getRenewalManagementDashboardData();
}

const inFlightManualReminderTokens = new Map<string, number>();

export async function sendManualRenewalReminderAction(input: {
  subscriptionId: string;
  requestToken?: string;
}) {
  const adminId = await requirePermission("RENEWAL_APPROVE");

  const subscriptionId = (input.subscriptionId || "").trim();
  if (!subscriptionId) {
    throw new Error("Subscription ID is required.");
  }

  const tokenKey = input.requestToken
    ? `${subscriptionId}:${input.requestToken.trim()}`
    : null;

  // Guard against accidental rapid double-click on the same confirmation modal
  const nowMs = Date.now();
  for (const [k, ts] of inFlightManualReminderTokens.entries()) {
    if (nowMs - ts > 60_000) inFlightManualReminderTokens.delete(k);
  }
  if (tokenKey && inFlightManualReminderTokens.has(tokenKey)) {
    return {
      success: false,
      deduplicatedClick: true,
      message: "This reminder request was already submitted.",
    };
  }
  if (tokenKey) {
    inFlightManualReminderTokens.set(tokenKey, nowMs);
  }

  if (tokenKey) {
    const existingAudit = await db.auditLog.findFirst({
      where: {
        entityType: "Subscription",
        entityId: subscriptionId,
        action: "RENEWAL_REMINDER_MANUAL_SENT",
        createdAt: { gte: new Date(nowMs - 60_000) },
        metadata: { path: ["requestToken"], equals: input.requestToken },
      },
      select: { id: true },
    });
    if (existingAudit) {
      return {
        success: false,
        deduplicatedClick: true,
        message: "This reminder request was already processed.",
      };
    }
  }

  const { sendRenewalReminderForSubscription } = await import("@/lib/services/renewal-management");
  const result = await sendRenewalReminderForSubscription({
    subscriptionId,
    triggerType: "MANUAL",
    triggeredById: adminId,
  });

  await logAudit(adminId, "RENEWAL_REMINDER_MANUAL_SENT", "Subscription", subscriptionId, {
    requestToken: input.requestToken || null,
    cycleEndDate: result.cycleEndDate,
    memberResult: result.memberResult,
    sponsorResult: result.sponsorResult,
  });

  revalidatePath("/admin");
  revalidatePath("/admin/renewals");

  const statuses = [result.memberResult.status, result.sponsorResult.status];
  const anySent = statuses.includes("SENT");
  const anyFailed = statuses.includes("FAILED");

  let message: string;
  if (anySent && !anyFailed) {
    const sentTargets = [
      result.memberResult.status === "SENT" && result.memberResult.email
        ? `Member (${result.memberResult.email})`
        : null,
      result.sponsorResult.status === "SENT" && result.sponsorResult.email
        ? `Sponsor (${result.sponsorResult.email})`
        : null,
    ].filter(Boolean);
    message = `Renewal reminder sent for ${result.memberName} to ${sentTargets.join(" & ")}.`;
  } else if (anySent && anyFailed) {
    message = `Partial delivery for ${result.memberName}: Member [${result.memberResult.status}], Sponsor [${result.sponsorResult.status}].`;
  } else {
    const reasons = [
      result.memberResult.error ? `Member: ${result.memberResult.error}` : null,
      result.sponsorResult.error ? `Sponsor: ${result.sponsorResult.error}` : null,
    ].filter(Boolean);
    message = `Reminder could not be delivered for ${result.memberName}.${reasons.length ? " " + reasons.join(" | ") : ""}`;
  }

  return {
    success: anySent,
    partialFailure: anySent && anyFailed,
    deduplicatedClick: false,
    result,
    message,
  };
}

export async function getRenewalRequests() {
  await requireReadPermission("RENEWAL_VIEW")

  return db.renewalRequest.findMany({
    include: { user: { select: { name: true, email: true } } },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })
}

export async function approveRenewalRequest(formData: FormData) {
  const adminId = await requirePermission("RENEWAL_APPROVE")

  const requestId = formData.get("requestId") as string

  const request = await db.renewalRequest.findUnique({ where: { id: requestId } })
  if (!request) throw new Error("Renewal request not found")
  if (request.status !== "SUBMITTED") throw new Error("Can only approve SUBMITTED requests")

  let customPrice = undefined
  if (request.requestType === "UPGRADE") {
    if (!request.currentSubscriptionId) {
      throw new Error("Business rule missing: Mid-cycle upgrade calculation is not defined for subscriptions without history.")
    }
    
    const currentSub = await db.subscription.findUnique({
      where: { id: request.currentSubscriptionId },
      include: { carePlan: true }
    })
    
    if (!currentSub || !currentSub.carePlan) {
      throw new Error("Business rule missing: Cannot calculate upgrade without an active standard care plan.")
    }
    
    const { carePricingService } = await import('@/lib/services/care-plans')
    
    // Authoritative current pricing lookup
    const currentPricing = await carePricingService.lookupPrice({
      planSlug: currentSub.carePlan.slug,
      variantType: (currentSub.variantType as "SINGLE" | "COUPLE") || "SINGLE",
      months: currentSub.durationMonths || 1
    })
    
    // Authoritative target pricing lookup
    const targetPlan = await db.carePlan.findUnique({ where: { id: request.carePlanId } })
    if (!targetPlan) throw new Error("Target plan no longer exists")

    const targetPricing = await carePricingService.lookupPrice({
      planSlug: targetPlan.slug,
      variantType: (request.variantType as "SINGLE" | "COUPLE") || "SINGLE",
      months: request.durationMonths || 1
    })
    
    const targetTotal = targetPricing.documentedTotal
    const currentTotal = currentPricing.documentedTotal
    
    const diff = targetTotal - currentTotal
    if (diff < 0) {
      throw new Error("Mid-cycle downgrade is not allowed.")
    }
    
    customPrice = diff
  }

  let resolvedSubscriptionId = request.currentSubscriptionId;
  if (!resolvedSubscriptionId) {
    const userSubs = await db.subscription.findMany({
      where: { userId: request.userId },
      orderBy: { createdAt: "desc" },
    });
    const { selectAuthoritativeSubscription } = await import("@/lib/services/renewal-management");
    const canonicalSub = selectAuthoritativeSubscription(userSubs);
    resolvedSubscriptionId = canonicalSub?.id || null;
  }

  // Transition RenewalRequest to APPROVED and ensure canonical subscription linkage
  await db.renewalRequest.update({
    where: { id: requestId },
    data: { 
      status: "APPROVED",
      ...(resolvedSubscriptionId && !request.currentSubscriptionId && { currentSubscriptionId: resolvedSubscriptionId }),
      ...(customPrice !== undefined && { customPrice })
    }
  })

  await logAudit(adminId, "RENEWAL_APPROVED", "RenewalRequest", requestId, { 
    planName: request.planName, 
    variant: request.variantType 
  })
  
  revalidatePath('/admin')
  revalidatePath('/admin/renewals')
  notificationService.onRenewalApproved(request).catch(() => {})
}

export async function rejectRenewalRequest(requestId: string) {
  const adminId = await requirePermission("RENEWAL_APPROVE")

  const request = await db.renewalRequest.findUnique({ where: { id: requestId } })
  if (!request) throw new Error("Renewal request not found")
  if (request.status !== "SUBMITTED") throw new Error("Can only reject SUBMITTED requests")

  await db.renewalRequest.update({
    where: { id: requestId },
    data: { status: "REJECTED" }
  })

  await logAudit(adminId, "RENEWAL_REJECTED", "RenewalRequest", requestId)
  
  revalidatePath('/admin')
  revalidatePath('/admin/renewals')
  notificationService.onRenewalRejected(request).catch(() => {})
}

// --- Inquiries ---
export async function getInquiries() {
  await requireReadPermission("INQUIRY_VIEW")
  return db.inquiry.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })
}

export async function updateInquiryStatus(id: string, status: string) {
  const adminId = await requirePermission("INQUIRY_MANAGE")
  await db.inquiry.update({ where: { id }, data: { status } })
  await logAudit(adminId, "INQUIRY_STATUS_CHANGED", "Inquiry", id, { status })
  revalidatePath('/admin/inquiries')
}

// --- Feedback ---
export async function getFeedback() {
  await requireReadPermission("FEEDBACK_VIEW")
  return db.feedback.findMany({
    include: {
      user: {
        select: {
          name: true,
          email: true,
          memberProfile: {
            select: {
              salutation: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      },
    },
    orderBy: [
      { isPublishedOnWebsite: 'desc' },
      { displayOrder: { sort: 'asc', nulls: 'last' } },
      { createdAt: 'desc' },
    ],
    take: 500,
  })
}

export async function updateFeedbackStatus(id: string, status: string) {
  const adminId = await requirePermission("FEEDBACK_MANAGE")
  await db.feedback.update({ where: { id }, data: { status } })
  await logAudit(adminId, "FEEDBACK_STATUS_CHANGED", "Feedback", id, { status })
  revalidatePath('/admin/feedback')
}

export async function toggleFeedbackWebsitePublish(
  id: string,
  isPublishedOnWebsite: boolean,
  displayOrder?: number | null
) {
  const adminId = await requirePermission("FEEDBACK_MANAGE")
  const {
    toggleFeedbackWebsitePublishCore,
    PUBLIC_FEATURED_REVIEWS_TAG,
  } = await import("@/lib/services/reviews")
  const updated = await toggleFeedbackWebsitePublishCore({
    feedbackId: id,
    isPublishedOnWebsite,
    displayOrder,
    actorUserId: adminId,
  })
  try { (revalidateTag as any)(PUBLIC_FEATURED_REVIEWS_TAG, "default") } catch {}
  revalidatePath("/")
  revalidatePath("/admin/feedback")
  revalidatePath("/moments-of-care")
  return updated
}

export async function updateFeedbackDisplayOrder(
  id: string,
  displayOrder: number | null
) {
  const adminId = await requirePermission("FEEDBACK_MANAGE")
  const {
    updateFeedbackDisplayOrderCore,
    PUBLIC_FEATURED_REVIEWS_TAG,
  } = await import("@/lib/services/reviews")
  const updated = await updateFeedbackDisplayOrderCore({
    feedbackId: id,
    displayOrder,
    actorUserId: adminId,
  })
  try { (revalidateTag as any)(PUBLIC_FEATURED_REVIEWS_TAG, "default") } catch {}
  revalidatePath("/")
  revalidatePath("/admin/feedback")
  revalidatePath("/moments-of-care")
  return updated
}

// --- Add-Ons ---
export async function getAddOns() {
  await requireReadPermission("PLAN_VIEW")
  return db.addOn.findMany({ orderBy: { createdAt: 'desc' } })
}

export async function toggleAddOnStatus(id: string, active: boolean) {
  const adminId = await requirePermission("PLAN_MANAGE")
  await db.addOn.update({ where: { id }, data: { active } })
  await logAudit(adminId, "ADDON_STATUS_CHANGED", "AddOn", id, { active })
  try { (revalidateTag as any)("addon-catalog", "default") } catch {}
  revalidatePath('/admin/add-ons')
  revalidatePath('/membership', 'layout')
}

// --- Care Plan Catalog Governance ---
export async function getAdminCarePlans() {
  await requireReadPermission("PLAN_VIEW")
  return db.carePlan.findMany({
    orderBy: { sortOrder: 'asc' },
    include: {
      variants: {
        include: {
          durations: true,
          services: true
        }
      }
    }
  })
}

export async function toggleCarePlanStatus(id: string, active: boolean) {
  const adminId = await requirePermission("PLAN_MANAGE")
  const updated = await db.carePlan.update({ where: { id }, data: { active } })
  await logAudit(adminId, "CARE_PLAN_STATUS_CHANGED", "CarePlan", id, { active })
  const { carePricingService } = await import('@/lib/services/care-plans')
  carePricingService.invalidateCatalogCache()
  revalidatePath('/admin/add-ons')
  revalidatePath('/membership', 'layout')
  revalidatePath('/')
  return { success: true, active: updated.active }
}


export async function getAuditLogs(params?: { page?: number; pageSize?: number; action?: string; entityType?: string }) {
  await requireReadPermission("AUDIT_VIEW")
  const page = params?.page || 1
  const pageSize = params?.pageSize || 50
  
  const where = {
    ...(params?.action ? { action: { contains: params.action, mode: 'insensitive' as const } } : {}),
    ...(params?.entityType ? { entityType: { contains: params.entityType, mode: 'insensitive' as const } } : {})
  }

  const [logs, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      include: { actor: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize
    }),
    db.auditLog.count({ where })
  ])

  return { logs, total, pages: Math.ceil(total / pageSize) }
}

import { adminVerifyPayment, adminRejectPayment } from "@/lib/services/payment"

export async function verifyPayment(paymentId: string) {
  const adminId = await requirePermission("PAYMENT_VERIFY")
  await adminVerifyPayment(paymentId, adminId)
  revalidatePath('/admin/payments')
  revalidatePath('/admin')
}

export async function rejectPayment(paymentId: string, reason: string) {
  const adminId = await requirePermission("PAYMENT_VERIFY")
  await adminRejectPayment(paymentId, adminId, reason)
  revalidatePath('/admin/payments')
  revalidatePath('/admin')
}

import { memberRegistrationSchema } from '@/lib/validations/member'
import bcrypt from 'bcryptjs'
import { ROLES } from '@/lib/auth/roles'

export async function adminCreateMember(formData: FormData) {
  const adminId = await requirePermission('MEMBER_MANAGE')

  const data = Object.fromEntries(formData.entries());
  if (data.shiftAuthorization === 'on' || data.shiftAuthorization === 'true') {
    data.shiftAuthorization = true as any;
  } else {
    data.shiftAuthorization = false as any;
  }
  
  if (data.idProofType === '') delete data.idProofType;
  if (data.idProofNumber === '') delete data.idProofNumber;
  if (data.gender === '') delete data.gender;

  const validationResult = memberRegistrationSchema.safeParse(data)
  if (!validationResult.success) {
    return { success: false, error: validationResult.error.issues[0].message }
  }
  const validatedData = validationResult.data
  const normalizedEmail = validatedData.email.toLowerCase()

  const existingUser = await db.user.findUnique({ where: { email: normalizedEmail } })
  if (existingUser) return { success: false, error: 'Email already exists' }

  const passwordHash = await bcrypt.hash(validatedData.password, 10)

  const salutation = (validatedData.salutation || "").trim() || "Mr";
  const firstName = validatedData.firstName.trim();
  const lastName = validatedData.lastName.trim();
  const fullName = `${salutation} ${firstName} ${lastName}`.trim();

  const user = await db.$transaction(async (tx) => {
    const newUser = await tx.user.create({
      data: {
        name: fullName,
        email: normalizedEmail,
        passwordHash,
        role: ROLES.MEMBER,
        emailVerified: new Date(),
      }
    })

    const hasSpouseData = Boolean(validatedData.spouseFirstName?.trim() || validatedData.spouseLastName?.trim());
    const spouseSalutation = hasSpouseData
      ? ((validatedData.spouseSalutation || "").trim() || "Mr")
      : null;

    const profile = await tx.memberProfile.create({
      data: {
        userId: newUser.id,
        salutation,
        firstName,
        lastName,
        idProofType: validatedData.idProofType || null,
        idProofNumber: validatedData.idProofNumber || null,
        dateOfBirth: new Date(validatedData.dateOfBirth),
        gender: validatedData.gender,
        serviceAddress: validatedData.serviceAddress,
        nearestLandmark: validatedData.nearestLandmark || null,
        mobileNumber: validatedData.mobileNumber,
        alternateNumber: validatedData.alternateNumber || null,
        email: normalizedEmail,
        spouseSalutation,
        spouseFirstName: validatedData.spouseFirstName?.trim() || null,
        spouseLastName: validatedData.spouseLastName?.trim() || null,
      }
    })
    await tx.emergencyContact.create({
      data: { userId: newUser.id, fullName: validatedData.emergencyContactName, relationship: validatedData.emergencyContactRelationship, phone: validatedData.emergencyContactMobile, alternatePhone: validatedData.emergencyContactOther || null, email: validatedData.emergencyContactEmail || null }
    })

    const sponsorFirstName = validatedData.sponsorFirstName?.trim() || (validatedData.sponsorName ? validatedData.sponsorName.trim().split(/\s+/)[0] : "");
    const sponsorLastName = validatedData.sponsorLastName?.trim() || (validatedData.sponsorName ? validatedData.sponsorName.trim().split(/\s+/).slice(1).join(" ") : "");
    const hasSponsorData = Boolean(sponsorFirstName || sponsorLastName || validatedData.sponsorName?.trim() || validatedData.sponsorMobile?.trim());
    const sponsorSalutation = hasSponsorData
      ? ((validatedData.sponsorSalutation || "").trim() || "Mr")
      : "Mr";
    const sponsorFullName = [sponsorSalutation, sponsorFirstName, sponsorLastName].filter(Boolean).join(" ") || validatedData.sponsorName?.trim() || "Sponsor";

    await tx.sponsor.create({
      data: {
        memberProfileId: profile.id,
        salutation: sponsorSalutation,
        firstName: sponsorFirstName || null,
        lastName: sponsorLastName || null,
        fullName: sponsorFullName,
        relationship: validatedData.sponsorRelationship || "Sponsor",
        mobileNumber: validatedData.sponsorMobile || "",
        alternateNumber: validatedData.sponsorOther || null,
        email: validatedData.sponsorEmail || null,
      }
    })
    if (validatedData.insuranceProvider || validatedData.policyNumber) {
      await tx.insuranceDetails.create({ data: { memberProfileId: profile.id, providerName: validatedData.insuranceProvider || '', policyNumber: validatedData.policyNumber || '', coverageAmount: validatedData.coverageAmount || null } })
    }
    await tx.medicalAuthorization.create({
      data: { memberProfileId: profile.id, hospitalForSos: validatedData.hospitalForSos || null, nomineeLocalContact: validatedData.nomineeLocalContact || null, shiftAuthorization: validatedData.shiftAuthorization }
    })
    return newUser
  })

  await logAudit(adminId, 'MEMBER_REGISTERED_BY_ADMIN', 'USER', user.id)
  revalidatePath('/admin/members')
  return { success: true, userId: user.id }
}

