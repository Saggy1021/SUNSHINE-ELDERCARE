import { EXCLUDED_MEMBER_EMAILS, ADMIN_DISPLAY_EMAILS } from "@/lib/constants/members";
import {
  BirthdayCalendarHelpers,
  type BirthdayPersonType,
  type BirthdayEntry,
  type BirthdayStats,
  type BirthdayCalendarPayload,
  type YearCalendarMonth,
} from "./birthday-calendar-helpers";

export type {
  BirthdayPersonType,
  BirthdayEntry,
  BirthdayStats,
  BirthdayCalendarPayload,
  YearCalendarMonth,
};

export class BirthdayCalendarService extends BirthdayCalendarHelpers {

  /**
   * Authoritative query and dynamic processing for all confirmed member & spouse birthdays.
   *
   * Eligibility Criteria:
   * 1. Confirmed Member: Canonical Member ID is generated (`memberProfile.memberId IS NOT NULL`).
   * 2. Excluded: Incomplete registrations, unconfirmed payment records, archived users,
   *    and internal admin test accounts.
   * 3. Authoritative Source: Existing MemberProfile and spouse records.
   * 4. Independence: Does NOT depend on CareVisit, CareCase, employee assignment or booking status.
   */
  static async getBirthdayCalendarData(
    referenceDateInput?: Date | string,
    database?: any
  ): Promise<BirthdayCalendarPayload> {
    const dbClient = database || (await import("@/lib/db")).db;
    const referenceDate = referenceDateInput
      ? typeof referenceDateInput === "string"
        ? new Date(referenceDateInput)
        : referenceDateInput
      : new Date();

    const refParts = this.getKolkataDateParts(referenceDate);
    const refDateString = `${refParts.year}-${String(refParts.month).padStart(
      2,
      "0"
    )}-${String(refParts.day).padStart(2, "0")}`;

    // Query confirmed members from database
    const users = await dbClient.user.findMany({
      where: {
        status: { not: "ARCHIVED" },
        email: { notIn: [...EXCLUDED_MEMBER_EMAILS, ...ADMIN_DISPLAY_EMAILS] },
        memberProfile: {
          memberId: { not: null },
          OR: [
            { dateOfBirth: { not: null } },
            { spouseDateOfBirth: { not: null } },
          ],
        },
      },
      select: {
        id: true,
        email: true,
        status: true,
        memberProfile: {
          select: {
            id: true,
            memberId: true,
            salutation: true,
            firstName: true,
            lastName: true,
            dateOfBirth: true,
            mobileNumber: true,
            spouseSalutation: true,
            spouseFirstName: true,
            spouseLastName: true,
            spouseDateOfBirth: true,
            spouseMobileNumber: true,
          },
        },
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    const allBirthdays: BirthdayEntry[] = [];

    for (const u of users) {
      const p = u.memberProfile;
      if (!p || !p.memberId) continue;

      const primaryMemberId = p.memberId.trim().toUpperCase();
      const primaryFullName = [p.salutation, p.firstName, p.lastName]
        .filter(Boolean)
        .join(" ")
        .trim();

      // 1. Primary Member Birthday
      if (p.dateOfBirth) {
        const occ = this.calculateBirthdayOccurrence(
          p.dateOfBirth,
          referenceDate
        );
        allBirthdays.push({
          id: `${primaryMemberId}-PRIMARY`,
          userId: u.id,
          memberProfileId: p.id,
          memberId: primaryMemberId,
          personType: "PRIMARY",
          salutation: p.salutation || null,
          firstName: p.firstName,
          lastName: p.lastName,
          fullName: primaryFullName,
          primaryMobile: p.mobileNumber || null,
          personMobile: p.mobileNumber || null,
          originalDob: p.dateOfBirth.toISOString(),
          birthMonth: occ.birthMonth,
          birthDay: occ.birthDay,
          birthYear: occ.birthYear,
          formattedBirthday: occ.formattedBirthday,
          isLeapDay: occ.isLeapDay,
          nextOccurrenceDate: occ.nextOccurrenceDate,
          nextOccurrenceFormatted: occ.nextOccurrenceFormatted,
          nextOccurrenceYear: occ.nextOccurrenceYear,
          daysUntil: occ.daysUntil,
          isToday: occ.isToday,
          turningAge: occ.turningAge,
          leapDayNote: occ.leapDayNote,
        });
      }

      // 2. Spouse Birthday (independent entry linked to Primary Member ID)
      if (p.spouseDateOfBirth && (p.spouseFirstName || p.spouseLastName)) {
        const occ = this.calculateBirthdayOccurrence(
          p.spouseDateOfBirth,
          referenceDate
        );
        const spouseFullName = [
          p.spouseSalutation,
          p.spouseFirstName,
          p.spouseLastName,
        ]
          .filter(Boolean)
          .join(" ")
          .trim();

        allBirthdays.push({
          id: `${primaryMemberId}-SPOUSE`,
          userId: u.id,
          memberProfileId: p.id,
          memberId: primaryMemberId,
          personType: "SPOUSE",
          salutation: p.spouseSalutation || null,
          firstName: p.spouseFirstName || "",
          lastName: p.spouseLastName || "",
          fullName: spouseFullName,
          primaryMemberName: primaryFullName,
          primaryMemberSalutation: p.salutation || null,
          primaryMobile: p.mobileNumber || null,
          personMobile: p.spouseMobileNumber || p.mobileNumber || null,
          originalDob: p.spouseDateOfBirth.toISOString(),
          birthMonth: occ.birthMonth,
          birthDay: occ.birthDay,
          birthYear: occ.birthYear,
          formattedBirthday: occ.formattedBirthday,
          isLeapDay: occ.isLeapDay,
          nextOccurrenceDate: occ.nextOccurrenceDate,
          nextOccurrenceFormatted: occ.nextOccurrenceFormatted,
          nextOccurrenceYear: occ.nextOccurrenceYear,
          daysUntil: occ.daysUntil,
          isToday: occ.isToday,
          turningAge: occ.turningAge,
          leapDayNote: occ.leapDayNote,
        });
      }
    }

    // Query active employees with valid DOB from database
    const employees = dbClient.employee?.findMany
      ? await dbClient.employee.findMany({
          where: {
            dateOfBirth: { not: null },
            status: "ACTIVE",
          },
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            dateOfBirth: true,
            designation: true,
          },
          orderBy: {
            createdAt: "asc",
          },
        })
      : [];

    for (const emp of employees) {
      if (!emp.dateOfBirth || !emp.employeeId) continue;

      const occ = this.calculateBirthdayOccurrence(
        emp.dateOfBirth,
        referenceDate
      );
      const employeeFullName = `${emp.firstName} ${emp.lastName}`.trim();

      allBirthdays.push({
        id: `${emp.employeeId.trim().toUpperCase()}-EMPLOYEE`,
        employeeId: emp.employeeId.trim().toUpperCase(),
        personType: "EMPLOYEE",
        salutation: null,
        firstName: emp.firstName,
        lastName: emp.lastName,
        fullName: employeeFullName,
        primaryMobile: null, // Strictly omitted for privacy: no phone or email in employee birthday card
        personMobile: null, // Strictly omitted for privacy: no phone or email in employee birthday card
        originalDob: emp.dateOfBirth.toISOString(),
        birthMonth: occ.birthMonth,
        birthDay: occ.birthDay,
        birthYear: occ.birthYear,
        formattedBirthday: occ.formattedBirthday,
        isLeapDay: occ.isLeapDay,
        nextOccurrenceDate: occ.nextOccurrenceDate,
        nextOccurrenceFormatted: occ.nextOccurrenceFormatted,
        nextOccurrenceYear: occ.nextOccurrenceYear,
        daysUntil: occ.daysUntil,
        isToday: occ.isToday,
        turningAge: occ.turningAge,
        leapDayNote: occ.leapDayNote,
      });
    }

    // Filter today's birthdays
    const todayBirthdays = allBirthdays.filter((b) => b.isToday);

    // Sort upcoming birthdays in chronological order by daysUntil ascending
    // (covers birthdays crossing into next calendar year)
    const upcomingBirthdays = [...allBirthdays].sort((a, b) => {
      if (a.daysUntil !== b.daysUntil) {
        return a.daysUntil - b.daysUntil;
      }
      return a.fullName.localeCompare(b.fullName);
    });

    // Calculate quick stats
    const thisMonthBirthdays = allBirthdays.filter(
      (b) => b.birthMonth === refParts.month
    );
    const upcoming30DaysBirthdays = allBirthdays.filter(
      (b) => b.daysUntil >= 0 && b.daysUntil <= 30
    );

    const stats: BirthdayStats = {
      totalConfirmedMembersWithDob: allBirthdays.length,
      todayCount: todayBirthdays.length,
      thisMonthCount: thisMonthBirthdays.length,
      upcoming30DaysCount: upcoming30DaysBirthdays.length,
    };

    return {
      referenceDate: refDateString,
      referenceYear: refParts.year,
      referenceMonth: refParts.month,
      referenceDay: refParts.day,
      stats,
      todayBirthdays,
      upcomingBirthdays,
      allBirthdays,
    };
  }
}
