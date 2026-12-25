import { db as defaultDb } from "@/lib/db";

export interface SubmitVisitAccountabilityInput {
  visitId: string;
  memberUserId: string;
  memberWorkSummary: string;
  cashGivenToStaff: number;
  cashReturnedByStaff: number;
  memberCashNote?: string | null;
  staffRating: number;
  staffReviewText?: string | null;
}

export interface StaffReviewLedgerRow {
  visitId: string;
  scheduledStart: string;
  visitStatus: string;
  memberUserId: string | null;
  memberId: string | null;
  memberName: string;
  staffEmployeeId: string | null;
  staffName: string;
  memberWorkSummary: string;
  cashGivenToStaff: number;
  cashReturnedByStaff: number;
  netCashBalance: number;
  memberCashNote: string | null;
  staffRating: number;
  staffReviewText: string | null;
  memberReviewedAt: string;
}

export interface AdminStaffReviewsLedgerData {
  summary: {
    totalReviews: number;
    averageRating: number;
    totalCashGiven: number;
    totalCashReturned: number;
    totalNetBalance: number;
  };
  rows: StaffReviewLedgerRow[];
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function resolveVisitAssignedEmployee(v: any) {
  return (
    v?.assignedEmp ||
    v?.assignments?.[0]?.employee ||
    v?.addOnScheduleSlot?.assignedEmp ||
    null
  );
}

/**
 * Fetches upcoming scheduled/in-progress visits first (never crowded out by past visits),
 * followed by recent completed/cancelled visits for member accountability & history.
 */
export async function fetchMemberDashboardVisitsCore(
  memberUserId: string,
  database: any = defaultDb
) {
  const visitWhere = {
    OR: [
      { careCase: { subscription: { userId: memberUserId } } },
      { careCase: { elder: { userId: memberUserId } } },
      { addOnPurchase: { userId: memberUserId } },
    ],
  };

  const visitInclude = {
    assignedEmp: {
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        designation: true,
        contactNumber: true,
      },
    },
    assignments: {
      orderBy: { id: "asc" as const },
      take: 1,
      include: {
        employee: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            designation: true,
            contactNumber: true,
          },
        },
      },
    },
    addOnScheduleSlot: {
      include: {
        assignedEmp: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            designation: true,
            contactNumber: true,
          },
        },
      },
    },
  };

  const [upcomingVisits, recentCompletedVisits] = await Promise.all([
    database.careVisit.findMany({
      where: {
        ...visitWhere,
        status: { in: ["SCHEDULED", "IN_PROGRESS"] },
      },
      include: visitInclude,
      orderBy: { scheduledStart: "asc" },
      take: 15,
    }),
    database.careVisit.findMany({
      where: {
        ...visitWhere,
        status: { in: ["COMPLETED", "CANCELLED"] },
      },
      include: visitInclude,
      orderBy: { scheduledStart: "desc" },
      take: 10,
    }),
  ]);

  const seenIds = new Set<string>();
  const combined: any[] = [];
  for (const v of [...(upcomingVisits || []), ...(recentCompletedVisits || [])]) {
    if (!v?.id || seenIds.has(v.id)) continue;
    seenIds.add(v.id);
    combined.push(v);
  }
  return combined;
}

/**
 * Formats a CareVisit into the Member Dashboard JSON DTO.
 */
export function serializeMemberCareVisit(v: any) {
  const emp = resolveVisitAssignedEmployee(v);
  const employee =
    v.status !== "CANCELLED" && emp
      ? {
          id: emp.id,
          employeeId: emp.employeeId,
          name: `${emp.firstName} ${emp.lastName}`.trim(),
          designation: emp.designation || "Care Professional",
          contactNumber: emp.contactNumber || null,
        }
      : null;

  const startDate = new Date(v.scheduledStart);
  const endDate = new Date(v.scheduledEnd);

  const displayDate = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(startDate);

  const startTimeStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(startDate);

  const endTimeStr = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(endDate);

  return {
    id: v.id,
    status: v.status,
    scheduledStart: startDate.toISOString(),
    scheduledEnd: endDate.toISOString(),
    displayDate,
    displayTime: `${startTimeStr} - ${endTimeStr}`,
    category: v.workDescription || "Scheduled Care Visit",
    operationalNotes: v.operationalNotes || null,
    employee,
    memberWorkSummary: v.memberWorkSummary || null,
    cashGivenToStaff:
      v.cashGivenToStaff !== null && v.cashGivenToStaff !== undefined
        ? Number(v.cashGivenToStaff)
        : null,
    cashReturnedByStaff:
      v.cashReturnedByStaff !== null && v.cashReturnedByStaff !== undefined
        ? Number(v.cashReturnedByStaff)
        : null,
    memberCashNote: v.memberCashNote || null,
    staffRating: v.staffRating ?? null,
    staffReviewText: v.staffReviewText || null,
    memberReviewedAt: v.memberReviewedAt
      ? new Date(v.memberReviewedAt).toISOString()
      : null,
  };
}

/**
 * Records member-submitted work summary, cash given/returned accountability, and staff rating/review
 * strictly onto `CareVisit` (never polluting `db.feedback`).
 */
export async function submitVisitAccountabilityCore(
  input: SubmitVisitAccountabilityInput,
  database: any = defaultDb
): Promise<{
  success: boolean;
  error?: string;
  statusCode?: number;
  visit?: any;
}> {
  const workSummary = String(input.memberWorkSummary || "").trim();
  if (workSummary.length < 2) {
    return {
      success: false,
      statusCode: 400,
      error: "Please enter what work was completed during the visit.",
    };
  }

  const given = Number(input.cashGivenToStaff);
  const returned = Number(input.cashReturnedByStaff);
  if (!Number.isFinite(given) || given < 0 || !Number.isFinite(returned) || returned < 0) {
    return {
      success: false,
      statusCode: 400,
      error: "Cash given and cash returned must be valid non-negative numbers.",
    };
  }

  const rating = Math.round(Number(input.staffRating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return {
      success: false,
      statusCode: 400,
      error: "Please select a staff rating between 1 and 5 stars.",
    };
  }

  const ownedVisit = await database.careVisit.findFirst({
    where: {
      id: input.visitId,
      OR: [
        { careCase: { subscription: { userId: input.memberUserId } } },
        { careCase: { elder: { userId: input.memberUserId } } },
        { addOnPurchase: { userId: input.memberUserId } },
      ],
    },
    include: {
      assignedEmp: {
        select: {
          id: true,
          employeeId: true,
          firstName: true,
          lastName: true,
          designation: true,
          contactNumber: true,
        },
      },
      assignments: {
        orderBy: { id: "asc" },
        take: 1,
        include: {
          employee: {
            select: {
              id: true,
              employeeId: true,
              firstName: true,
              lastName: true,
              designation: true,
              contactNumber: true,
            },
          },
        },
      },
      addOnScheduleSlot: {
        include: {
          assignedEmp: {
            select: {
              id: true,
              employeeId: true,
              firstName: true,
              lastName: true,
              designation: true,
              contactNumber: true,
            },
          },
        },
      },
    },
  });

  if (!ownedVisit) {
    return {
      success: false,
      statusCode: 404,
      error: "Care visit not found or you are not authorized to review it.",
    };
  }

  const cleanGiven = roundMoney(given);
  const cleanReturned = roundMoney(returned);
  const cleanNote = input.memberCashNote?.trim() || null;
  const cleanReview = input.staffReviewText?.trim() || null;
  const now = new Date();

  const updated = await database.careVisit.update({
    where: { id: ownedVisit.id },
    data: {
      memberWorkSummary: workSummary,
      cashGivenToStaff: cleanGiven,
      cashReturnedByStaff: cleanReturned,
      memberCashNote: cleanNote,
      staffRating: rating,
      staffReviewText: cleanReview,
      memberReviewedAt: now,
    },
    include: {
      assignedEmp: {
        select: {
          id: true,
          employeeId: true,
          firstName: true,
          lastName: true,
          designation: true,
          contactNumber: true,
        },
      },
      assignments: {
        orderBy: { id: "asc" },
        take: 1,
        include: {
          employee: {
            select: {
              id: true,
              employeeId: true,
              firstName: true,
              lastName: true,
              designation: true,
              contactNumber: true,
            },
          },
        },
      },
      addOnScheduleSlot: {
        include: {
          assignedEmp: {
            select: {
              id: true,
              employeeId: true,
              firstName: true,
              lastName: true,
              designation: true,
              contactNumber: true,
            },
          },
        },
      },
    },
  });

  if (typeof database.auditLog?.create === "function") {
    await database.auditLog
      .create({
        data: {
          actorUserId: input.memberUserId,
          action: "MEMBER_VISIT_ACCOUNTABILITY_SUBMITTED",
          entityType: "CareVisit",
          entityId: updated.id,
          metadata: {
            visitId: updated.id,
            staffRating: rating,
            cashGivenToStaff: cleanGiven,
            cashReturnedByStaff: cleanReturned,
            netCashBalance: roundMoney(cleanGiven - cleanReturned),
          },
        },
      })
      .catch(() => {});
  }

  return {
    success: true,
    visit: serializeMemberCareVisit(updated),
  };
}

/**
 * Loads the dedicated Admin Staff Reviews & Visit Cashflow ledger strictly from CareVisit records.
 */
export async function getAdminStaffReviewsLedgerCore(
  database: any = defaultDb
): Promise<AdminStaffReviewsLedgerData> {
  const visits = await database.careVisit.findMany({
    where: {
      OR: [
        { memberReviewedAt: { not: null } },
        { staffRating: { not: null } },
        { memberWorkSummary: { not: null } },
        { cashGivenToStaff: { not: null } },
        { cashReturnedByStaff: { not: null } },
      ],
    },
    include: {
      careCase: {
        include: {
          subscription: {
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  memberProfile: {
                    select: {
                      memberId: true,
                      salutation: true,
                      firstName: true,
                      lastName: true,
                    },
                  },
                },
              },
            },
          },
          elder: {
            include: {
              user: {
                select: {
                  id: true,
                  name: true,
                  memberProfile: {
                    select: {
                      memberId: true,
                      salutation: true,
                      firstName: true,
                      lastName: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      addOnPurchase: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              memberProfile: {
                select: {
                  memberId: true,
                  salutation: true,
                  firstName: true,
                  lastName: true,
                },
              },
            },
          },
        },
      },
      assignedEmp: {
        select: { id: true, employeeId: true, firstName: true, lastName: true },
      },
      assignments: {
        orderBy: { id: "asc" },
        take: 1,
        include: {
          employee: {
            select: { id: true, employeeId: true, firstName: true, lastName: true },
          },
        },
      },
      addOnScheduleSlot: {
        include: {
          assignedEmp: {
            select: { id: true, employeeId: true, firstName: true, lastName: true },
          },
        },
      },
    },
    orderBy: [{ memberReviewedAt: "desc" }, { scheduledStart: "desc" }],
    take: 500,
  });

  const rows: StaffReviewLedgerRow[] = (visits || []).map((v: any) => {
    const user =
      v.careCase?.subscription?.user ||
      v.careCase?.elder?.user ||
      v.addOnPurchase?.user ||
      null;
    const mp = user?.memberProfile;
    const memberName = mp?.firstName
      ? [mp.salutation, mp.firstName, mp.lastName].filter(Boolean).join(" ").trim()
      : user?.name || "Member";

    const emp = resolveVisitAssignedEmployee(v);
    const staffName = emp
      ? `${emp.firstName || ""} ${emp.lastName || ""}`.trim() || "Assigned Staff"
      : "Unassigned";

    const cashGiven = roundMoney(Number(v.cashGivenToStaff || 0));
    const cashReturned = roundMoney(Number(v.cashReturnedByStaff || 0));
    const netBalance = roundMoney(cashGiven - cashReturned);

    return {
      visitId: v.id,
      scheduledStart: new Date(v.scheduledStart).toISOString(),
      visitStatus: v.status,
      memberUserId: user?.id || null,
      memberId: mp?.memberId || null,
      memberName,
      staffEmployeeId: emp?.employeeId || null,
      staffName,
      memberWorkSummary: v.memberWorkSummary || "—",
      cashGivenToStaff: cashGiven,
      cashReturnedByStaff: cashReturned,
      netCashBalance: netBalance,
      memberCashNote: v.memberCashNote || null,
      staffRating: Number(v.staffRating || 0),
      staffReviewText: v.staffReviewText || null,
      memberReviewedAt: (v.memberReviewedAt
        ? new Date(v.memberReviewedAt)
        : new Date(v.updatedAt || v.scheduledStart)
      ).toISOString(),
    };
  });

  const ratedRows = rows.filter((r) => r.staffRating > 0);
  const totalReviews = rows.length;
  const averageRating =
    ratedRows.length > 0
      ? Math.round(
          (ratedRows.reduce((acc, r) => acc + r.staffRating, 0) / ratedRows.length) * 10
        ) / 10
      : 0;
  const totalCashGiven = roundMoney(
    rows.reduce((acc, r) => acc + r.cashGivenToStaff, 0)
  );
  const totalCashReturned = roundMoney(
    rows.reduce((acc, r) => acc + r.cashReturnedByStaff, 0)
  );
  const totalNetBalance = roundMoney(totalCashGiven - totalCashReturned);

  return {
    summary: {
      totalReviews,
      averageRating,
      totalCashGiven,
      totalCashReturned,
      totalNetBalance,
    },
    rows,
  };
}
