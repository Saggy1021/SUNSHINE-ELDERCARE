export type BirthdayPersonType = "PRIMARY" | "SPOUSE" | "EMPLOYEE";

export interface BirthdayEntry {
  id: string;
  userId?: string;
  memberProfileId?: string;
  memberId?: string;
  employeeId?: string;
  personType: BirthdayPersonType;
  salutation: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  primaryMemberName?: string;
  primaryMemberSalutation?: string | null;
  primaryMobile: string | null;
  personMobile: string | null;
  originalDob: string;
  birthMonth: number;
  birthDay: number;
  birthYear: number;
  formattedBirthday: string;
  isLeapDay: boolean;
  nextOccurrenceDate: string;
  nextOccurrenceFormatted: string;
  nextOccurrenceYear: number;
  daysUntil: number;
  isToday: boolean;
  turningAge: number | null;
  leapDayNote?: string;
}

export interface BirthdayStats {
  totalConfirmedMembersWithDob: number;
  todayCount: number;
  thisMonthCount: number;
  upcoming30DaysCount: number;
}

export interface BirthdayCalendarPayload {
  referenceDate: string;
  referenceYear: number;
  referenceMonth: number;
  referenceDay: number;
  stats: BirthdayStats;
  todayBirthdays: BirthdayEntry[];
  upcomingBirthdays: BirthdayEntry[];
  allBirthdays: BirthdayEntry[];
}

export interface YearCalendarMonth {
  month: number;
  monthName: string;
  birthdays: BirthdayEntry[];
  count: number;
}

export const BIRTHDAY_MONTH_NAMES = [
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

export const BIRTHDAY_WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export class BirthdayCalendarHelpers {
  static isLeapYear(year: number): boolean {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  }

  static getKolkataDateParts(dateInput: Date | string): {
    day: number;
    month: number;
    year: number;
  } {
    const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) {
      throw new Error(`Invalid date supplied to getKolkataDateParts: ${dateInput}`);
    }

    const formatter = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });

    const parts = formatter.formatToParts(d);
    const day = parseInt(parts.find((p) => p.type === "day")!.value, 10);
    const month = parseInt(parts.find((p) => p.type === "month")!.value, 10);
    const year = parseInt(parts.find((p) => p.type === "year")!.value, 10);

    return { day, month, year };
  }

  static calculateBirthdayOccurrence(
    dobInput: Date | string,
    refDateInput?: Date | string
  ) {
    const bParts = this.getKolkataDateParts(dobInput);
    const bDay = bParts.day;
    const bMonth = bParts.month;
    const bYear = bParts.year;

    const refParts = refDateInput
      ? this.getKolkataDateParts(refDateInput)
      : this.getKolkataDateParts(new Date());
    const refDay = refParts.day;
    const refMonth = refParts.month;
    const refYear = refParts.year;

    const isLeapDay = bMonth === 2 && bDay === 29;

    let targetYear = refYear;
    let targetDay = isLeapDay
      ? this.isLeapYear(targetYear)
        ? 29
        : 28
      : bDay;

    const hasPassedThisYear =
      bMonth < refMonth || (bMonth === refMonth && targetDay < refDay);

    if (hasPassedThisYear) {
      targetYear = refYear + 1;
      targetDay = isLeapDay
        ? this.isLeapYear(targetYear)
          ? 29
          : 28
        : bDay;
    }

    const refUtcZero = Date.UTC(refYear, refMonth - 1, refDay);
    const targetUtcZero = Date.UTC(targetYear, bMonth - 1, targetDay);
    const daysUntil = Math.round(
      (targetUtcZero - refUtcZero) / (1000 * 60 * 60 * 24)
    );

    const isToday = daysUntil === 0;
    const turningAge = bYear > 0 ? targetYear - bYear : null;

    const monthName = BIRTHDAY_MONTH_NAMES[bMonth - 1];
    const formattedBirthday = `${bDay} ${monthName}`;

    const nextOccurrenceDate = `${targetYear}-${String(bMonth).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
    const occDateObj = new Date(Date.UTC(targetYear, bMonth - 1, targetDay, 12, 0, 0));
    const weekdayName = BIRTHDAY_WEEKDAY_NAMES[occDateObj.getUTCDay()];
    const nextOccurrenceFormatted = `${weekdayName}, ${targetDay} ${monthName.slice(0, 3)} ${targetYear}`;

    let leapDayNote: string | undefined;
    if (isLeapDay) {
      leapDayNote = this.isLeapYear(targetYear)
        ? "Leap Day Birthday (29 February)"
        : "Leap Day Birthday (Observed 28 February in non-leap year)";
    }

    return {
      birthDay: bDay,
      birthMonth: bMonth,
      birthYear: bYear,
      formattedBirthday,
      isLeapDay,
      nextOccurrenceDate,
      nextOccurrenceFormatted,
      nextOccurrenceYear: targetYear,
      daysUntil,
      isToday,
      turningAge,
      leapDayNote,
    };
  }

  static filterBirthdayEntries(
    entries: BirthdayEntry[],
    rawQuery: string
  ): BirthdayEntry[] {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return entries;

    const unslashedQ = q.replace(/[\/\s-]/g, "");

    return entries.filter((entry) => {
      const matchName = entry.fullName.toLowerCase().includes(q);
      const matchPrimaryName = entry.primaryMemberName
        ? entry.primaryMemberName.toLowerCase().includes(q)
        : false;
      const matchMemberId = entry.memberId
        ? entry.memberId.toLowerCase().includes(q) ||
          entry.memberId.replace(/[\/\s-]/g, "").toLowerCase().includes(unslashedQ)
        : false;
      const matchEmployeeId = entry.employeeId
        ? entry.employeeId.toLowerCase().includes(q) ||
          entry.employeeId.replace(/[\/\s-]/g, "").toLowerCase().includes(unslashedQ)
        : false;
      const matchMobile =
        (entry.personMobile && entry.personMobile.includes(q)) ||
        (entry.primaryMobile && entry.primaryMobile.includes(q));

      return matchName || matchPrimaryName || matchMemberId || matchEmployeeId || matchMobile;
    });
  }

  static getBirthdaysForMonth(
    entries: BirthdayEntry[],
    month: number
  ): BirthdayEntry[] {
    return entries
      .filter((b) => b.birthMonth === month)
      .sort((a, b) => {
        if (a.birthDay !== b.birthDay) {
          return a.birthDay - b.birthDay;
        }
        return a.fullName.localeCompare(b.fullName);
      });
  }

  static getYearCalendarData(
    entries: BirthdayEntry[]
  ): YearCalendarMonth[] {
    return BIRTHDAY_MONTH_NAMES.map((name, idx) => {
      const monthNum = idx + 1;
      const birthdays = this.getBirthdaysForMonth(entries, monthNum);
      return {
        month: monthNum,
        monthName: name,
        birthdays,
        count: birthdays.length,
      };
    });
  }
}
