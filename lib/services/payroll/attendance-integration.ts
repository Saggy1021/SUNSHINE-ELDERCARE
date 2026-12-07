import { db } from "@/lib/db";
import { AttendanceSummaryInput } from "./types";

export interface MonthlyPeriodBounds {
  year: number;
  month: number; // 1..12
  monthKey: string; // YYYY-MM
  periodLabel: string;
  totalCalendarDays: number;
  periodStart: Date;
  periodEnd: Date;
  dateKeys: string[];
}

export type DailyAttendanceStatus =
  | "PRESENT"
  | "ABSENT"
  | "PAID_LEAVE"
  | "UNPAID_LEAVE"
  | "PENDING_LEAVE"
  | "WEEKLY_OFF"
  | "HOLIDAY"
  | "PRE_TRACKING"
  | "UNMARKED"
  | "UNTRACKED"
  | "UPCOMING";

export interface DailyAttendanceDayItem {
  dateKey: string;
  weekday: number;
  status: DailyAttendanceStatus;
  leaveCategory?: string | null;
  holidayName?: string | null;
  hasMissingCheckout?: boolean;
  checkInTimeISO?: string | null;
  checkOutTimeISO?: string | null;
  dutyMinutes?: number;
  isOverridden?: boolean;
  overrideReason?: string | null;
  leaveRequestId?: string | null;
  dutySessionId?: string | null;
}

export interface EmployeeMonthlyAttendanceDetail extends AttendanceSummaryInput {
  employeeId: string;
  preTrackingDays: number;
  adminAbsentDays: number;
  unmarkedDays: number;
  holidayDateKeys: string[];
  weeklyOffDateKeys: string[];
  presentDateKeys: string[];
  preTrackingDateKeys: string[];
  paidLeaveDateKeys: string[];
  unpaidLeaveDateKeys: string[];
  pendingLeaveDateKeys: string[];
  adminAbsentDateKeys: string[];
  unapprovedAbsenceDateKeys: string[];
  dailyBreakdown: DailyAttendanceDayItem[];
  leaveRequestsInPeriod: Array<{
    id: string;
    startDate: string;
    endDate: string;
    totalDays: number;
    leaveCategory: string;
    status: string;
    reason: string;
    adminRemarks?: string | null;
  }>;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Returns exact IST (Asia/Kolkata) calendar bounds from the 1st to the last day of (year, month).
 */
export function getMonthBoundsIST(year: number, month: number): MonthlyPeriodBounds {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new Error(`Invalid payroll year: ${year}`);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Invalid payroll month: ${month}`);
  }

  const mm = String(month).padStart(2, "0");
  const totalCalendarDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const ddEnd = String(totalCalendarDays).padStart(2, "0");

  const periodStart = new Date(`${year}-${mm}-01T00:00:00.000+05:30`);
  const periodEnd = new Date(`${year}-${mm}-${ddEnd}T23:59:59.999+05:30`);

  const dateKeys: string[] = [];
  for (let d = 1; d <= totalCalendarDays; d++) {
    dateKeys.push(`${year}-${mm}-${String(d).padStart(2, "0")}`);
  }

  return {
    year,
    month,
    monthKey: `${year}-${mm}`,
    periodLabel: `${MONTH_NAMES[month - 1]} ${year}`,
    totalCalendarDays,
    periodStart,
    periodEnd,
    dateKeys,
  };
}

/**
 * Converts any Date into YYYY-MM-DD in Asia/Kolkata timezone.
 */
export function toISTDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Returns the current calendar year and month (1..12) in Asia/Kolkata timezone.
 */
export function getCurrentISTMonthYear(now: Date = new Date()): {
  year: number;
  month: number;
  monthKey: string;
  periodLabel: string;
} {
  const istKey = toISTDateKey(now);
  const [yStr, mStr] = istKey.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  return {
    year,
    month,
    monthKey: `${yStr}-${mStr}`,
    periodLabel: `${MONTH_NAMES[month - 1]} ${year}`,
  };
}

/**
 * Returns the IST day-of-week (0 = Sunday .. 6 = Saturday) for a YYYY-MM-DD key.
 */
export function getWeekdayIST(dateKey: string): number {
  const probe = new Date(`${dateKey}T12:00:00+05:30`);
  const weekdayStr = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
  }).format(probe);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[weekdayStr] ?? probe.getUTCDay();
}

/**
 * Enumerates YYYY-MM-DD IST date keys covered by an interval clamped to the given month's date keys.
 */
function expandIntervalToDateKeys(start: Date, end: Date, allowedKeys: Set<string>): Set<string> {
  const startKey = toISTDateKey(start);
  const endKey = toISTDateKey(end);
  const matched = new Set<string>();
  for (const key of allowedKeys) {
    if (key >= startKey && key <= endKey) {
      matched.add(key);
    }
  }
  return matched;
}

/**
 * Aggregates live Attendance (`DutySession`), Leave (`EmployeeLeaveRequest`),
 * Paid Weekly Offs, and Paid Public Holidays (`PayrollHoliday`) for all requested employees.
 *
 * Notice: Pure read-only aggregation against attendance & leave data. Never mutates DutySession or LeaveRequest.
 */
export async function aggregateMonthlyAttendanceForEmployees(params: {
  year: number;
  month: number;
  employeeIds: string[];
  companyWeeklyOffDays: number[];
  employeeWeeklyOffOverrides?: Map<string, number[]>;
  existingReviewedUnapprovedMap?: Map<string, number>;
  attendanceTrackingEnabled?: boolean;
  leaveTrackingEnabled?: boolean;
  attendanceTrackingStartDateKey?: string | null;
  todayISTOverride?: string;
  prismaClient?: any;
}): Promise<Map<string, EmployeeMonthlyAttendanceDetail>> {
  const client = params.prismaClient || db;
  const bounds = getMonthBoundsIST(params.year, params.month);
  const monthKeySet = new Set(bounds.dateKeys);
  const todayKeyIST = params.todayISTOverride || toISTDateKey(new Date());
  const trackingStartKey = params.attendanceTrackingStartDateKey?.trim() || "2026-11-23";
  const trackingEnabled = Boolean(params.attendanceTrackingEnabled);
  const leaveEnabled = Boolean(params.leaveTrackingEnabled);

  if (params.employeeIds.length === 0) {
    return new Map();
  }

  const [dutySessions, leaveRequests, holidays, attendanceOverrides] = await Promise.all([
    client.dutySession.findMany({
      where: {
        employeeId: { in: params.employeeIds },
        startTime: { lte: bounds.periodEnd },
        OR: [
          { endTime: { gte: bounds.periodStart } },
          { endTime: null, startTime: { gte: bounds.periodStart } },
        ],
      },
      select: {
        id: true,
        employeeId: true,
        startTime: true,
        endTime: true,
        durationMinutes: true,
        status: true,
      },
    }),
    client.employeeLeaveRequest.findMany({
      where: {
        employeeId: { in: params.employeeIds },
        status: { in: ["APPROVED", "PENDING"] },
        startDate: { lte: bounds.periodEnd },
        endDate: { gte: bounds.periodStart },
      },
      orderBy: { startDate: "asc" },
    }),
    client.payrollHoliday.findMany({
      where: {
        year: params.year,
        month: params.month,
        isPaid: true,
      },
    }),
    typeof client?.employeeAttendanceOverride?.findMany === "function"
      ? client.employeeAttendanceOverride.findMany({
          where: {
            employeeId: { in: params.employeeIds },
            dateKey: { in: bounds.dateKeys },
          },
        })
      : Promise.resolve([]),
  ]);

  const holidayKeyMap = new Map<string, string>(holidays.map((h: any) => [h.dateKey, h.name]));

  // Group sessions, leaves & admin overrides per employee
  const sessionsByEmp = new Map<string, any[]>();
  for (const s of dutySessions) {
    if (!sessionsByEmp.has(s.employeeId)) sessionsByEmp.set(s.employeeId, []);
    sessionsByEmp.get(s.employeeId)!.push(s);
  }

  const leavesByEmp = new Map<string, any[]>();
  for (const l of leaveRequests) {
    if (!leavesByEmp.has(l.employeeId)) leavesByEmp.set(l.employeeId, []);
    leavesByEmp.get(l.employeeId)!.push(l);
  }

  const overridesByEmp = new Map<string, Map<string, any>>();
  for (const ov of attendanceOverrides || []) {
    if (!overridesByEmp.has(ov.employeeId)) overridesByEmp.set(ov.employeeId, new Map());
    overridesByEmp.get(ov.employeeId)!.set(ov.dateKey, ov);
  }

  const result = new Map<string, EmployeeMonthlyAttendanceDetail>();

  for (const employeeId of params.employeeIds) {
    const hasExplicitWeeklyOff = Boolean(params.employeeWeeklyOffOverrides?.has(employeeId));
    const empWeeklyOffs = hasExplicitWeeklyOff
      ? params.employeeWeeklyOffOverrides!.get(employeeId)!
      : trackingEnabled
      ? params.companyWeeklyOffDays
      : [];
    const weeklyOffSet = new Set(empWeeklyOffs);

    const empSessions = sessionsByEmp.get(employeeId) || [];
    const empLeaves = leavesByEmp.get(employeeId) || [];
    const empOverrides = overridesByEmp.get(employeeId) || new Map<string, any>();

    const presentKeySet = new Set<string>();
    const sessionByDate = new Map<string, any>();
    let totalDutyMinutes = 0;

    if (trackingEnabled) {
      for (const s of empSessions) {
        if (s.status === "CANCELLED") continue;
        const startKey = toISTDateKey(new Date(s.startTime));
        if (monthKeySet.has(startKey)) {
          presentKeySet.add(startKey);
          if (!sessionByDate.has(startKey)) sessionByDate.set(startKey, s);
        }
        if (typeof s.durationMinutes === "number" && s.durationMinutes > 0) {
          totalDutyMinutes += s.durationMinutes;
        } else if (s.endTime) {
          totalDutyMinutes += Math.max(
            0,
            Math.round((new Date(s.endTime).getTime() - new Date(s.startTime).getTime()) / 60000)
          );
        }
      }
    }

    const approvedPaidLeaveMap = new Map<string, any>();
    const approvedLwpMap = new Map<string, any>();
    const pendingLeaveMap = new Map<string, any>();

    if (leaveEnabled) {
      for (const l of empLeaves) {
        const covered = expandIntervalToDateKeys(new Date(l.startDate), new Date(l.endDate), monthKeySet);
        for (const key of covered) {
          if (l.status === "APPROVED") {
            if ((l.leaveCategory || "CASUAL").toUpperCase() === "LWP") {
              approvedLwpMap.set(key, l);
            } else {
              approvedPaidLeaveMap.set(key, l);
            }
          } else if (l.status === "PENDING") {
            pendingLeaveMap.set(key, l);
          }
        }
      }
    }

    const holidayDateKeys: string[] = [];
    const weeklyOffDateKeys: string[] = [];
    const presentDateKeys: string[] = [];
    const preTrackingDateKeys: string[] = [];
    const paidLeaveDateKeys: string[] = [];
    const unpaidLeaveDateKeys: string[] = [];
    const pendingLeaveDateKeys: string[] = [];
    const adminAbsentDateKeys: string[] = [];
    const unapprovedAbsenceDateKeys: string[] = [];
    const dailyBreakdown: DailyAttendanceDayItem[] = [];

    for (const dateKey of bounds.dateKeys) {
      const weekday = getWeekdayIST(dateKey);
      const ov = empOverrides.get(dateKey);
      const daySession = sessionByDate.get(dateKey);

      if (ov) {
        if (ov.status === "PRESENT") {
          presentDateKeys.push(dateKey);
          if (!daySession && typeof ov.dutyMinutes === "number" && ov.dutyMinutes > 0) {
            totalDutyMinutes += ov.dutyMinutes;
          }
          dailyBreakdown.push({
            dateKey,
            weekday,
            status: "PRESENT",
            isOverridden: true,
            overrideReason: ov.reason,
            checkInTimeISO: ov.checkInTime ? new Date(ov.checkInTime).toISOString() : daySession ? new Date(daySession.startTime).toISOString() : null,
            checkOutTimeISO: ov.checkOutTime ? new Date(ov.checkOutTime).toISOString() : daySession?.endTime ? new Date(daySession.endTime).toISOString() : null,
            dutyMinutes: ov.dutyMinutes ?? daySession?.durationMinutes ?? 0,
            hasMissingCheckout: Boolean(daySession && !daySession.endTime && !ov.checkOutTime),
            dutySessionId: daySession?.id || null,
          });
        } else if (ov.status === "PAID_LEAVE") {
          paidLeaveDateKeys.push(dateKey);
          const lv = approvedPaidLeaveMap.get(dateKey);
          dailyBreakdown.push({
            dateKey,
            weekday,
            status: "PAID_LEAVE",
            leaveCategory: ov.leaveCategory || lv?.leaveCategory || "CASUAL",
            isOverridden: true,
            overrideReason: ov.reason,
            leaveRequestId: lv?.id || null,
          });
        } else if (ov.status === "UNPAID_LEAVE") {
          unpaidLeaveDateKeys.push(dateKey);
          const lv = approvedLwpMap.get(dateKey);
          dailyBreakdown.push({
            dateKey,
            weekday,
            status: "UNPAID_LEAVE",
            leaveCategory: "LWP",
            isOverridden: true,
            overrideReason: ov.reason,
            leaveRequestId: lv?.id || null,
          });
        } else if (ov.status === "WEEKLY_OFF") {
          weeklyOffDateKeys.push(dateKey);
          dailyBreakdown.push({
            dateKey,
            weekday,
            status: "WEEKLY_OFF",
            isOverridden: true,
            overrideReason: ov.reason,
          });
        } else if (ov.status === "HOLIDAY") {
          holidayDateKeys.push(dateKey);
          dailyBreakdown.push({
            dateKey,
            weekday,
            status: "HOLIDAY",
            holidayName: ov.reason || holidayKeyMap.get(dateKey) || "Holiday",
            isOverridden: true,
            overrideReason: ov.reason,
          });
        } else if (ov.status === "UNMARKED") {
          unapprovedAbsenceDateKeys.push(dateKey);
          dailyBreakdown.push({
            dateKey,
            weekday,
            status: "UNMARKED",
            isOverridden: true,
            overrideReason: ov.reason,
          });
        } else {
          adminAbsentDateKeys.push(dateKey);
          unapprovedAbsenceDateKeys.push(dateKey);
          dailyBreakdown.push({
            dateKey,
            weekday,
            status: "ABSENT",
            isOverridden: true,
            overrideReason: ov.reason,
          });
        }
      } else if (holidayKeyMap.has(dateKey)) {
        holidayDateKeys.push(dateKey);
        dailyBreakdown.push({
          dateKey,
          weekday,
          status: "HOLIDAY",
          holidayName: holidayKeyMap.get(dateKey) || "Holiday",
        });
      } else if (weeklyOffSet.has(weekday)) {
        weeklyOffDateKeys.push(dateKey);
        dailyBreakdown.push({
          dateKey,
          weekday,
          status: "WEEKLY_OFF",
        });
      } else if (!trackingEnabled) {
        // Formal attendance tracking has not started: start all untracked counters at 0
        // without assuming presence, absence, unmarked days, weekly offs, or leaves.
        dailyBreakdown.push({
          dateKey,
          weekday,
          status: "UNTRACKED",
        });
      } else if (presentKeySet.has(dateKey)) {
        presentDateKeys.push(dateKey);
        dailyBreakdown.push({
          dateKey,
          weekday,
          status: "PRESENT",
          checkInTimeISO: daySession ? new Date(daySession.startTime).toISOString() : null,
          checkOutTimeISO: daySession?.endTime ? new Date(daySession.endTime).toISOString() : null,
          dutyMinutes: daySession?.durationMinutes ?? 0,
          hasMissingCheckout: Boolean(daySession && !daySession.endTime),
          dutySessionId: daySession?.id || null,
        });
      } else if (approvedPaidLeaveMap.has(dateKey)) {
        const lv = approvedPaidLeaveMap.get(dateKey);
        paidLeaveDateKeys.push(dateKey);
        dailyBreakdown.push({
          dateKey,
          weekday,
          status: "PAID_LEAVE",
          leaveCategory: lv?.leaveCategory || "CASUAL",
          leaveRequestId: lv?.id || null,
        });
      } else if (approvedLwpMap.has(dateKey)) {
        const lv = approvedLwpMap.get(dateKey);
        unpaidLeaveDateKeys.push(dateKey);
        dailyBreakdown.push({
          dateKey,
          weekday,
          status: "UNPAID_LEAVE",
          leaveCategory: "LWP",
          leaveRequestId: lv?.id || null,
        });
      } else if (pendingLeaveMap.has(dateKey)) {
        const lv = pendingLeaveMap.get(dateKey);
        pendingLeaveDateKeys.push(dateKey);
        dailyBreakdown.push({
          dateKey,
          weekday,
          status: "PENDING_LEAVE",
          leaveCategory: lv?.leaveCategory || "CASUAL",
          leaveRequestId: lv?.id || null,
        });
      } else if (dateKey < trackingStartKey) {
        // Historical Attendance Policy: dates BEFORE digital attendance tracking started
        // must NEVER be flagged as unapproved absence or trigger LWP deductions.
        preTrackingDateKeys.push(dateKey);
        dailyBreakdown.push({
          dateKey,
          weekday,
          status: "PRE_TRACKING",
        });
      } else if (dateKey <= todayKeyIST) {
        // Post-tracking calendar day with no attendance, leave, weekly off, or holiday
        unapprovedAbsenceDateKeys.push(dateKey);
        dailyBreakdown.push({
          dateKey,
          weekday,
          status: "UNMARKED",
        });
      } else {
        dailyBreakdown.push({
          dateKey,
          weekday,
          status: "UPCOMING",
        });
      }
    }

    const unmarkedDays = Math.max(0, unapprovedAbsenceDateKeys.length - adminAbsentDateKeys.length);
    const reviewedUnapprovedDeductDays = Math.max(
      adminAbsentDateKeys.length,
      Math.min(
        unapprovedAbsenceDateKeys.length,
        params.existingReviewedUnapprovedMap?.get(employeeId) ?? 0
      )
    );

    result.set(employeeId, {
      employeeId,
      calendarDays: bounds.totalCalendarDays,
      presentDays: presentDateKeys.length,
      preTrackingDays: preTrackingDateKeys.length,
      weeklyOffDays: weeklyOffDateKeys.length,
      holidayDays: holidayDateKeys.length,
      paidLeaveDays: paidLeaveDateKeys.length,
      unpaidLeaveDays: unpaidLeaveDateKeys.length,
      pendingLeaveDays: pendingLeaveDateKeys.length,
      adminAbsentDays: adminAbsentDateKeys.length,
      unmarkedDays,
      unapprovedAbsenceDays: unapprovedAbsenceDateKeys.length,
      reviewedUnapprovedDeductDays,
      totalDutyMinutes,
      holidayDateKeys,
      weeklyOffDateKeys,
      presentDateKeys,
      preTrackingDateKeys,
      paidLeaveDateKeys,
      unpaidLeaveDateKeys,
      pendingLeaveDateKeys,
      adminAbsentDateKeys,
      unapprovedAbsenceDateKeys,
      dailyBreakdown,
      leaveRequestsInPeriod: empLeaves.map((l: any) => ({
        id: l.id,
        startDate: toISTDateKey(new Date(l.startDate)),
        endDate: toISTDateKey(new Date(l.endDate)),
        totalDays: l.totalDays,
        leaveCategory: l.leaveCategory || "CASUAL",
        status: l.status,
        reason: l.reason,
        adminRemarks: l.adminRemarks || null,
      })),
    });
  }

  return result;
}

export interface PayslipLeaveSummary {
  sickLeaveUsed: number | null;
  earnedLeaveUsed: number | null;
  casualLeaveUsed: number | null;
  balanceSl: number | null;
  balanceEl: number | null;
  balanceCl: number | null;
}

/**
 * Computes monthly leave usage (SL/EL/CL) and remaining annual leave balances
 * from approved EmployeeLeaveRequest records up to the end of the payroll month.
 */
export async function getEmployeeLeaveSummariesForPayrollPeriod(params: {
  employeeIds: string[];
  year: number;
  month: number;
  leaveTrackingEnabled?: boolean;
  defaultSlPerYear?: number;
  defaultElPerYear?: number;
  defaultClPerYear?: number;
  prismaClient?: any;
}): Promise<Map<string, PayslipLeaveSummary>> {
  const client = params.prismaClient || db;
  const output = new Map<string, PayslipLeaveSummary>();
  if (params.employeeIds.length === 0) return output;

  // Formal leave tracking is disabled until explicitly activated: all balances and taken counts start at 0.
  if (!params.leaveTrackingEnabled) {
    for (const empId of params.employeeIds) {
      output.set(empId, {
        sickLeaveUsed: 0,
        earnedLeaveUsed: 0,
        casualLeaveUsed: 0,
        balanceSl: 0,
        balanceEl: 0,
        balanceCl: 0,
      });
    }
    return output;
  }

  const bounds = getMonthBoundsIST(params.year, params.month);
  const yearStart = new Date(`${params.year}-01-01T00:00:00.000+05:30`);
  const slQuota = Math.max(0, Number(params.defaultSlPerYear ?? 0));
  const elQuota = Math.max(0, Number(params.defaultElPerYear ?? 0));
  const clQuota = Math.max(0, Number(params.defaultClPerYear ?? 0));

  const yearKeys: string[] = [];
  for (let m = 1; m <= params.month; m++) {
    const mBounds = getMonthBoundsIST(params.year, m);
    yearKeys.push(...mBounds.dateKeys);
  }
  const yearKeySet = new Set(yearKeys);
  const monthKeySet = new Set(bounds.dateKeys);

  let approvedLeaves: any[] = [];
  try {
    if (typeof client?.employeeLeaveRequest?.findMany === "function") {
      approvedLeaves = await client.employeeLeaveRequest.findMany({
        where: {
          employeeId: { in: params.employeeIds },
          status: "APPROVED",
          startDate: { lte: bounds.periodEnd },
          endDate: { gte: yearStart },
        },
        select: {
          employeeId: true,
          startDate: true,
          endDate: true,
          leaveCategory: true,
        },
      });
    }
  } catch {
    approvedLeaves = [];
  }

  for (const empId of params.employeeIds) {
    output.set(empId, {
      sickLeaveUsed: 0,
      earnedLeaveUsed: 0,
      casualLeaveUsed: 0,
      balanceSl: slQuota,
      balanceEl: elQuota,
      balanceCl: clQuota,
    });
  }

  const ytdByEmp = new Map<string, { sl: number; el: number; cl: number }>();
  for (const empId of params.employeeIds) {
    ytdByEmp.set(empId, { sl: 0, el: 0, cl: 0 });
  }

  for (const leave of approvedLeaves) {
    const summary = output.get(leave.employeeId);
    const ytd = ytdByEmp.get(leave.employeeId);
    if (!summary || !ytd) continue;

    const category = String(leave.leaveCategory || "CASUAL").toUpperCase();
    const ytdDays = expandIntervalToDateKeys(new Date(leave.startDate), new Date(leave.endDate), yearKeySet);
    let monthDaysCount = 0;
    for (const k of ytdDays) {
      if (monthKeySet.has(k)) monthDaysCount++;
    }

    if (category === "SICK") {
      summary.sickLeaveUsed = (summary.sickLeaveUsed ?? 0) + monthDaysCount;
      ytd.sl += ytdDays.size;
    } else if (category === "EARNED") {
      summary.earnedLeaveUsed = (summary.earnedLeaveUsed ?? 0) + monthDaysCount;
      ytd.el += ytdDays.size;
    } else if (category === "CASUAL") {
      summary.casualLeaveUsed = (summary.casualLeaveUsed ?? 0) + monthDaysCount;
      ytd.cl += ytdDays.size;
    }
  }

  for (const empId of params.employeeIds) {
    const summary = output.get(empId)!;
    const ytd = ytdByEmp.get(empId)!;
    summary.balanceSl = Math.max(0, slQuota - ytd.sl);
    summary.balanceEl = Math.max(0, elQuota - ytd.el);
    summary.balanceCl = Math.max(0, clQuota - ytd.cl);
  }

  return output;
}
