import { db } from "../db";

/**
 * Permanently reserved 3-digit employee numbers excluded from normal 101+ sequence allocation.
 */
export const RESERVED_EMPLOYEE_NUMBERS = new Map<string, number>([
  ["tanish.1301me@gmail.com", 98],
  ["tanishalam61@gmail.com", 98],
  ["sagnikspy2006@gmail.com", 99],
  ["godgoku1021@gmail.com", 99],
  ["tanishalam1@gmail.com", 100],
]);

export const RESERVED_EMPLOYEE_NUMBER_SET = new Set<number>([98, 99, 100]);
export const FIRST_ALLOCATABLE_EMPLOYEE_NUMBER = 101;

export class EmployeeIdentityService {
  /**
   * Generates the 4-letter uppercase name code:
   * First 3 ASCII letters of First Name + First 1 ASCII letter of Surname.
   * Salutations and ranks are stripped and never influence generation.
   * Short names are safely padded with 'X'.
   */
  static extractNameCode(firstName: string, lastName: string): string {
    const titleRegex =
      /^(mr|mrs|ms|miss|dr|prof|col|lt|brig|capt|grp\s*cpt|wg\s*cdr|major|gen)\.?\s+/i;
    const strippedFirst = (firstName || "").trim().replace(titleRegex, "").trim();
    const strippedLast = (lastName || "").trim();

    const cleanFirst = (strippedFirst || firstName || "")
      .replace(/[^A-Za-z]/g, "")
      .toUpperCase();
    const cleanLast = (strippedLast || lastName || "")
      .replace(/[^A-Za-z]/g, "")
      .toUpperCase();

    const firstPart = (cleanFirst + "XXX").substring(0, 3);
    const lastPart = (cleanLast + "X").substring(0, 1);

    return `${firstPart}${lastPart}`;
  }

  /**
   * Backward-compatible alias for extractNameCode.
   */
  static extractSuffix(firstName: string, lastName: string): string {
    return this.extractNameCode(firstName, lastName);
  }

  /**
   * Extracts the 2-digit day of birth from a Date or date string without timezone shifts.
   * Throws if Date of Birth is missing or invalid (never falls back to joining date).
   */
  static extractDobDay(dateOfBirth: Date | string): string {
    if (!dateOfBirth) {
      throw new Error("Date of Birth is required to generate an Employee ID.");
    }

    if (typeof dateOfBirth === "string") {
      const trimmed = dateOfBirth.trim();
      const isoDateMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (isoDateMatch) {
        const year = Number(isoDateMatch[1]);
        const month = Number(isoDateMatch[2]);
        const day = Number(isoDateMatch[3]);
        const check = new Date(Date.UTC(year, month - 1, day));
        if (
          check.getUTCFullYear() === year &&
          check.getUTCMonth() === month - 1 &&
          check.getUTCDate() === day
        ) {
          return isoDateMatch[3];
        }
      }
      const parsed = new Date(trimmed);
      if (isNaN(parsed.getTime())) {
        throw new Error("Invalid Date of Birth for Employee ID generation.");
      }
      return String(parsed.getUTCDate()).padStart(2, "0");
    }

    if (!(dateOfBirth instanceof Date) || isNaN(dateOfBirth.getTime())) {
      throw new Error("Invalid Date of Birth for Employee ID generation.");
    }

    return String(dateOfBirth.getUTCDate()).padStart(2, "0");
  }

  /**
   * Formats an employee sequence number as at least 3 digits (e.g. 98 -> "098", 101 -> "101").
   */
  static formatEmployeeNumber(employeeNumber: number): string {
    if (!Number.isInteger(employeeNumber) || employeeNumber < 1) {
      throw new Error(`Invalid employee number: ${employeeNumber}`);
    }
    return String(employeeNumber).padStart(3, "0");
  }

  /**
   * Constructs a canonical Employee ID from an allocated number, name, and DOB.
   * Format: SE + 3-digit number + 3-letter first name + 1-letter surname + 2-digit DOB day.
   */
  static buildEmployeeId(
    employeeNumber: number,
    firstName: string,
    lastName: string,
    dateOfBirth: Date | string
  ): string {
    const paddedNumber = this.formatEmployeeNumber(employeeNumber);
    const nameCode = this.extractNameCode(firstName, lastName);
    const dobDay = this.extractDobDay(dateOfBirth);
    return `SE${paddedNumber}${nameCode}${dobDay}`;
  }

  /**
   * Extracts the numeric sequence portion from a canonical Employee ID (e.g. SE098TANA13 -> 98).
   */
  static extractEmployeeNumber(id: string): number | null {
    const normalized = this.normalizeEmployeeId(id);
    const canonicalMatch = normalized.match(/^SE(\d{3,})[A-Z]{4}\d{2}$/);
    if (canonicalMatch) {
      return Number(canonicalMatch[1]);
    }
    const legacyMatch = normalized.match(/^SEC(\d+)[A-Z]{4}$/);
    if (legacyMatch) {
      return Number(legacyMatch[1]);
    }
    return null;
  }

  /**
   * Normalizes an Employee ID by stripping slashes, dashes, spaces, and converting to uppercase.
   */
  static normalizeEmployeeId(id: string): string {
    if (!id) return "";
    return id.trim().replace(/[\/\s-]/g, "").toUpperCase();
  }

  /**
   * Validates whether an Employee ID adheres to the canonical format:
   * SE + 3+ digit number + 4-letter uppercase name code + 2-digit DOB day.
   */
  static isValidEmployeeId(id: string): boolean {
    if (!id) return false;
    const normalized = this.normalizeEmployeeId(id);
    if (!/^SE\d{3,}[A-Z]{4}\d{2}$/.test(normalized)) {
      return false;
    }
    const day = Number(normalized.slice(-2));
    return day >= 1 && day <= 31;
  }

  /**
   * Generates a unique business Employee ID transactionally for new employees (101+ sequence).
   * Reserved numbers (098, 099, 100) are never allocated by this method.
   * Format: SE + 3-digit sequence + 4-letter name code + 2-digit DOB day (e.g. SE101RAJK01).
   */
  static async generateEmployeeId(
    firstName: string,
    lastName: string,
    dateOfBirth: Date | string,
    client: any = db
  ): Promise<string> {
    const nameCode = this.extractNameCode(firstName, lastName);
    const dobDay = this.extractDobDay(dateOfBirth);

    let candidateId = "";
    let collision = true;
    let attempts = 0;

    while (collision) {
      attempts += 1;
      if (attempts > 1000) {
        throw new Error("Exceeded maximum attempts allocating a unique Employee ID.");
      }

      const sequence = await client.employeeSequence.upsert({
        where: { id: "EMP_SEQ" },
        create: { id: "EMP_SEQ", current: FIRST_ALLOCATABLE_EMPLOYEE_NUMBER },
        update: {
          current: {
            increment: 1,
          },
        },
      });

      let serialNumber: number = sequence.current;
      if (
        serialNumber < FIRST_ALLOCATABLE_EMPLOYEE_NUMBER ||
        RESERVED_EMPLOYEE_NUMBER_SET.has(serialNumber)
      ) {
        if (typeof client.employeeSequence.update === "function") {
          const bumped = await client.employeeSequence.update({
            where: { id: "EMP_SEQ" },
            data: { current: FIRST_ALLOCATABLE_EMPLOYEE_NUMBER },
          });
          serialNumber = bumped.current;
        } else {
          continue;
        }
      }

      const paddedNumber = this.formatEmployeeNumber(serialNumber);
      candidateId = `SE${paddedNumber}${nameCode}${dobDay}`;

      const existing =
        typeof client.employee.findFirst === "function"
          ? await client.employee.findFirst({
              where: {
                OR: [
                  { employeeId: candidateId },
                  { employeeId: { startsWith: `SE${paddedNumber}` } },
                ],
              },
              select: { id: true },
            })
          : await client.employee.findUnique({
              where: { employeeId: candidateId },
              select: { id: true },
            });

      if (!existing) {
        collision = false;
      }
    }

    return candidateId;
  }
}

