import {
  formatCalendarDate,
  parseCalendarDateKey,
  parseCalendarDateToUTC,
} from "@/lib/utils/calendar-date";

export { parseCalendarDateKey, parseCalendarDateToUTC, formatCalendarDate };

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (business timezone).
 */
export function getBusinessTodayKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Converts a YYYY-MM-DD key to integer UTC epoch day for exact calendar arithmetic.
 */
export function toEpochDay(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

/**
 * Converts an integer UTC epoch day back into YYYY-MM-DD.
 */
export function fromEpochDay(epochDay: number): string {
  return new Date(epochDay * MS_PER_DAY).toISOString().split("T")[0];
}

/**
 * Computes inclusive calendar pause days:
 * Example: Departure 2027-01-10, Return 2027-01-15 -> 6 calendar days.
 */
export function calculateInclusivePauseDays(
  departureInput: string | Date,
  returnInput: string | Date
): { valid: true; departureKey: string; returnKey: string; days: number } | { valid: false; error: string } {
  const departureKey = parseCalendarDateKey(departureInput);
  const returnKey = parseCalendarDateKey(returnInput);

  if (!departureKey || !returnKey) {
    return { valid: false, error: "Valid departure and return dates are required." };
  }

  const depDay = toEpochDay(departureKey);
  const retDay = toEpochDay(returnKey);

  if (retDay < depDay) {
    return { valid: false, error: "Expected return date cannot be earlier than departure date." };
  }

  return {
    valid: true,
    departureKey,
    returnKey,
    days: retDay - depDay + 1,
  };
}

/**
 * Adds exact calendar days to a baseline date in canonical UTC midnight without timezone drift.
 * Example: 2027-03-31 + 20 days -> 2027-04-20T00:00:00.000Z.
 */
export function addCalendarDaysToUTC(
  baseDate: string | Date,
  daysToAdd: number
): Date {
  const baseKey = parseCalendarDateKey(baseDate);
  if (!baseKey) {
    throw new Error("Invalid baseline expiry date for calendar extension.");
  }
  const targetKey = fromEpochDay(toEpochDay(baseKey) + daysToAdd);
  const utcDate = parseCalendarDateToUTC(targetKey);
  if (!utcDate) {
    throw new Error("Failed to construct extended UTC calendar date.");
  }
  return utcDate;
}

export interface PauseIntervalInput {
  approvedDepartureDate?: string | Date | null;
  approvedReturnDate?: string | Date | null;
  status?: string | null;
}

const VALIDITY_ELIGIBLE_STATUSES = new Set([
  "APPROVED_OUT_OF_STATION",
  "RETURN_NOTIFIED",
  "SERVICES_RESUMED",
]);

/**
 * Merges overlapping or contiguous approved suspension intervals so that
 * multiple approved pauses never double-count shared calendar days.
 */
export function mergeApprovedPauseIntervals(
  requests: PauseIntervalInput[]
): Array<{ startDay: number; endDay: number; days: number }> {
  const intervals: Array<{ startDay: number; endDay: number }> = [];

  for (const req of requests) {
    if (req.status && !VALIDITY_ELIGIBLE_STATUSES.has(req.status)) {
      continue;
    }
    const startKey = parseCalendarDateKey(req.approvedDepartureDate);
    const endKey = parseCalendarDateKey(req.approvedReturnDate);
    if (!startKey || !endKey) continue;

    const startDay = toEpochDay(startKey);
    const endDay = toEpochDay(endKey);
    if (endDay < startDay) continue;

    intervals.push({ startDay, endDay });
  }

  if (intervals.length === 0) return [];

  intervals.sort((a, b) => a.startDay - b.startDay || a.endDay - b.endDay);

  const merged: Array<{ startDay: number; endDay: number }> = [intervals[0]];
  for (let i = 1; i < intervals.length; i++) {
    const curr = intervals[i];
    const last = merged[merged.length - 1];
    // Coalesce overlapping intervals (note adjacent non-overlapping pauses like Jan 1-5 and Jan 6-10 sum cleanly: 5+5 = 10)
    if (curr.startDay <= last.endDay) {
      last.endDay = Math.max(last.endDay, curr.endDay);
    } else {
      merged.push({ ...curr });
    }
  }

  return merged.map((m) => ({
    startDay: m.startDay,
    endDay: m.endDay,
    days: m.endDay - m.startDay + 1,
  }));
}

/**
 * Calculates exact unique approved pause days across all valid suspension records
 * for a subscription (idempotent and immune to double-counting overlaps).
 */
export function calculateUniqueApprovedPauseDays(
  requests: PauseIntervalInput[]
): number {
  const merged = mergeApprovedPauseIntervals(requests);
  return merged.reduce((sum, item) => sum + item.days, 0);
}

/**
 * Determines whether two calendar intervals `[aStart..aEnd]` and `[bStart..bEnd]` overlap.
 */
export function doDateIntervalsOverlap(
  aStart: string | Date,
  aEnd: string | Date,
  bStart: string | Date,
  bEnd: string | Date
): boolean {
  const aS = parseCalendarDateKey(aStart);
  const aE = parseCalendarDateKey(aEnd);
  const bS = parseCalendarDateKey(bStart);
  const bE = parseCalendarDateKey(bEnd);
  if (!aS || !aE || !bS || !bE) return false;
  return toEpochDay(aS) <= toEpochDay(bE) && toEpochDay(bS) <= toEpochDay(aE);
}

export interface ActiveSuspensionWindow {
  requestNumber?: string | null;
  status: string;
  approvedDepartureDate?: string | Date | null;
  approvedReturnDate?: string | Date | null;
  actualReturnDate?: string | Date | null;
  resumedAt?: string | Date | null;
}

/**
 * Checks whether a prospective service visit `dateKey` (YYYY-MM-DD) is suspended
 * due to an approved Out of Station request.
 *
 * Critical rule:
 * - While status is APPROVED_OUT_OF_STATION or RETURN_NOTIFIED (NOT yet resumed by Admin),
 *   all dates >= approvedDepartureDate stay suspended even if approvedReturnDate has passed.
 * - Once SERVICES_RESUMED, only the actual paused span [departure .. effectivePauseEnd] is paused;
 *   dates on/after resumption allow regular visits.
 */
export function findSuspendingOutOfStationRequest(
  dateKey: string,
  windows: ActiveSuspensionWindow[]
): ActiveSuspensionWindow | null {
  const targetKey = parseCalendarDateKey(dateKey);
  if (!targetKey || !windows || windows.length === 0) return null;
  const targetDay = toEpochDay(targetKey);

  for (const w of windows) {
    const depKey = parseCalendarDateKey(w.approvedDepartureDate);
    if (!depKey) continue;
    const depDay = toEpochDay(depKey);

    if (w.status === "APPROVED_OUT_OF_STATION" || w.status === "RETURN_NOTIFIED") {
      if (targetDay >= depDay) {
        return w;
      }
    } else if (w.status === "SERVICES_RESUMED") {
      const retKey = parseCalendarDateKey(w.approvedReturnDate);
      if (retKey) {
        const retDay = toEpochDay(retKey);
        if (targetDay >= depDay && targetDay <= retDay) {
          return w;
        }
      }
    }
  }
  return null;
}

/**
 * True if expected return date is within `withinDays` (default 3) or already arrived/passed
 * while request is still in APPROVED_OUT_OF_STATION.
 */
export function isReturnApproachingOrDue(
  approvedReturnDate: string | Date | null | undefined,
  status: string,
  todayKey: string = getBusinessTodayKey(),
  withinDays: number = 3
): boolean {
  if (status !== "APPROVED_OUT_OF_STATION") return false;
  const retKey = parseCalendarDateKey(approvedReturnDate);
  if (!retKey) return false;
  const diff = toEpochDay(retKey) - toEpochDay(todayKey);
  return diff <= withinDays;
}

export function formatDisplayDate(input: string | Date | null | undefined): string {
  return formatCalendarDate(input, "short");
}
