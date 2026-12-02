const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function isValidGregorianYMD(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) {
    return false;
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

function formatYMD(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Normalizes a calendar date (e.g. Date of Joining or DOB) into a canonical `YYYY-MM-DD` string
 * without shifting across timezones.
 *
 * Heals legacy IST-midnight UTC timestamps (`T18:30:00(.000)?Z`) back to their Asia/Kolkata
 * calendar day automatically, while preserving canonical `T00:00:00.000Z` calendar dates verbatim.
 */
export function parseCalendarDateKey(input: string | Date | null | undefined): string | null {
  if (input === null || input === undefined) return null;

  if (typeof input === "string") {
    const raw = input.trim();
    if (!raw) return null;

    // 1. Canonical YYYY-MM-DD date-only string
    const ymdMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymdMatch) {
      const year = Number(ymdMatch[1]);
      const month = Number(ymdMatch[2]);
      const day = Number(ymdMatch[3]);
      return isValidGregorianYMD(year, month, day) ? formatYMD(year, month, day) : null;
    }

    // 2. DD/MM/YYYY format (commonly entered in Indian admin workflows)
    const dmyMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (dmyMatch) {
      const day = Number(dmyMatch[1]);
      const month = Number(dmyMatch[2]);
      const year = Number(dmyMatch[3]);
      return isValidGregorianYMD(year, month, day) ? formatYMD(year, month, day) : null;
    }

    // 3. Full ISO / timestamp string
    const parsed = new Date(raw);
    if (isNaN(parsed.getTime())) return null;
    return parseCalendarDateKey(parsed);
  }

  if (!(input instanceof Date) || isNaN(input.getTime())) {
    return null;
  }

  // If the timestamp is exact IST midnight in UTC (18:30:00.000Z -> 00:00:00+05:30 next day),
  // convert to Asia/Kolkata calendar date so legacy writes never display one day earlier.
  const isIstMidnightArtifact =
    input.getUTCHours() === 18 &&
    input.getUTCMinutes() === 30 &&
    input.getUTCSeconds() === 0 &&
    input.getUTCMilliseconds() === 0;

  const adjusted = isIstMidnightArtifact
    ? new Date(input.getTime() + (5 * 60 + 30) * 60 * 1000)
    : input;

  const year = adjusted.getUTCFullYear();
  const month = adjusted.getUTCMonth() + 1;
  const day = adjusted.getUTCDate();
  return isValidGregorianYMD(year, month, day) ? formatYMD(year, month, day) : null;
}

/**
 * Parses a calendar date into canonical UTC midnight (`YYYY-MM-DDT00:00:00.000Z`) for PostgreSQL storage.
 */
export function parseCalendarDateToUTC(input: string | Date | null | undefined): Date | null {
  const key = parseCalendarDateKey(input);
  if (!key) return null;
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
}

/**
 * Returns `YYYY-MM-DD` for `<input type="date">` without timezone shifting.
 */
export function toCalendarDateInputValue(input: string | Date | null | undefined): string {
  return parseCalendarDateKey(input) || "";
}

/**
 * Formats a calendar date purely from its year/month/day components without browser timezone shifts.
 */
export function formatCalendarDate(
  input: string | Date | null | undefined,
  style: "short" | "slash" | "iso" = "short"
): string {
  const key = parseCalendarDateKey(input);
  if (!key) return "-";
  if (style === "iso") return key;

  const [yStr, mStr, dStr] = key.split("-");
  const monthIdx = Number(mStr) - 1;
  if (style === "slash") {
    return `${dStr}/${mStr}/${yStr}`;
  }
  const monthName = SHORT_MONTHS[monthIdx] || mStr;
  return `${dStr} ${monthName} ${yStr}`;
}
