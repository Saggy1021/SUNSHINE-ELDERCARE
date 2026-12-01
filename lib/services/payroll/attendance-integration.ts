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

export interface EmployeeMonthlyAttendanceDetail extends AttendanceSummaryInput {
  employeeId: string;
  preTrackingDays: number;
  holidayDateKeys: string[];
  weeklyOffDateKeys: string[];
  presentDateKeys: string[];
  preTrackingDateKeys: string[];
  paidLeaveDateKeys: string[];
  unpaidLeaveDateKeys: string[];
  pendingLeaveDateKeys: string[];
  unapprovedAbsenceDateKeys: string[];
  leaveRequestsInPeriod: Array<{
    id: string;
    startDate: string;
    endDate: string;
    totalDays: number;
    leaveCategory: string;
    status: string;
    reason: string;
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
  attendanceTrackingStartDateKey?: string | null;
  todayISTOverride?: string;
  prismaClient?: any;
}): Promise<Map<string, EmployeeMonthlyAttendanceDetail>> {
  const client = params.prismaClient || db;
  const bounds = getMonthBoundsIST(params.year, params.month);
  const monthKeySet = new Set(bounds.dateKeys);
  const todayKeyIST = params.todayISTOverride || toISTDateKey(new Date());
  const trackingStartKey = params.attendanceTrackingStartDateKey?.trim() || "2026-11-23";

  if (params.employeeIds.length === 0) {
    return new Map();
  }

  const [dutySessions, leaveRequests, holidays] = await Promise.all([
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
  ]);

  const holidayKeySet = new Set<string>(holidays.map((h: any) => h.dateKey));

  // Group sessions & leaves per employee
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

  const result = new Map<string, EmployeeMonthlyAttendanceDetail>();

  for (const employeeId of params.employeeIds) {
    const empWeeklyOffs =
      params.employeeWeeklyOffOverrides?.get(employeeId) || params.companyWeeklyOffDays;
    const weeklyOffSet = new Set(empWeeklyOffs);

    const empSessions = sessionsByEmp.get(employeeId) || [];
    const empLeaves = leavesByEmp.get(employeeId) || [];

    const presentKeySet = new Set<string>();
    let totalDutyMinutes = 0;

    for (const s of empSessions) {
      if (s.status === "CANCELLED") continue;
      const startKey = toISTDateKey(new Date(s.startTime));
      if (monthKeySet.has(startKey)) {
        presentKeySet.add(startKey);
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

    const approvedPaidLeaveKeys = new Set<string>();
    const approvedLwpKeys = new Set<string>();
    const pendingLeaveKeys = new Set<string>();

    for (const l of empLeaves) {
      const covered = expandIntervalToDateKeys(new Date(l.startDate), new Date(l.endDate), monthKeySet);
      for (const key of covered) {
        if (l.status === "APPROVED") {
          if ((l.leaveCategory || "CASUAL").toUpperCase() === "LWP") {
            approvedLwpKeys.add(key);
          } else {
            approvedPaidLeaveKeys.add(key);
          }
        } else if (l.status === "PENDING") {
          pendingLeaveKeys.add(key);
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
    const unapprovedAbsenceDateKeys: string[] = [];

    for (const dateKey of bounds.dateKeys) {
      const weekday = getWeekdayIST(dateKey);

      if (holidayKeySet.has(dateKey)) {
        holidayDateKeys.push(dateKey);
      } else if (weeklyOffSet.has(weekday)) {
        weeklyOffDateKeys.push(dateKey);
      } else if (presentKeySet.has(dateKey)) {
        presentDateKeys.push(dateKey);
      } else if (approvedPaidLeaveKeys.has(dateKey)) {
        paidLeaveDateKeys.push(dateKey);
      } else if (approvedLwpKeys.has(dateKey)) {
        unpaidLeaveDateKeys.push(dateKey);
      } else if (pendingLeaveKeys.has(dateKey)) {
        pendingLeaveDateKeys.push(dateKey);
      } else if (dateKey < trackingStartKey) {
        // Historical Attendance Policy: dates BEFORE digital attendance tracking started
        // must NEVER be flagged as unapproved absence or trigger LWP deductions.
        preTrackingDateKeys.push(dateKey);
      } else if (dateKey <= todayKeyIST) {
        // Post-tracking calendar day with no attendance, leave, weekly off, or holiday
        unapprovedAbsenceDateKeys.push(dateKey);
      }
    }

    const reviewedUnapprovedDeductDays = Math.max(
      0,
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
      unapprovedAbsenceDateKeys,
      leaveRequestsInPeriod: empLeaves.map((l: any) => ({
        id: l.id,
        startDate: toISTDateKey(new Date(l.startDate)),
        endDate: toISTDateKey(new Date(l.endDate)),
        totalDays: l.totalDays,
        leaveCategory: l.leaveCategory || "CASUAL",
        status: l.status,
        reason: l.reason,
      })),
    });
  }

  return result;
}
