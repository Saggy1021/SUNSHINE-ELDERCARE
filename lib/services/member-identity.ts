import { db } from "../db";
import { isSerialExcludedMember } from "../constants/members";

export class MemberIdentityService {
  /**
   * Normalizes any Member ID by removing separators (slashes, hyphens, spaces).
   * Ensures legacy slash format (e.g. SEC/D/1001/PRTY) is resolved to canonical format (SECD1001PRTY).
   */
  static normalizeMemberId(id?: string | null): string {
    if (!id) return "";
    return id.replace(/[\/\s-]/g, "").toUpperCase();
  }

  /**
   * Validates whether a Member ID matches either the canonical slash-free format
   * (e.g. SECD1001PRTY, SECS1002SAKR) or legacy slash format (SEC/D/1001/PRTY).
   */
  static isValidMemberId(id?: string | null): boolean {
    if (!id) return false;
    const clean = id.trim().toUpperCase();
    const canonicalRegex = /^SEC[SD]\d{4,}[A-Z]{4}$/;
    const legacyRegex = /^SEC\/[SD]\/\d{4,}\/[A-Z]{4}$/;
    return canonicalRegex.test(clean) || legacyRegex.test(clean);
  }

  /**
   * Validates manually entered admin MIDs: supports standard SEC... MIDs as well as
   * explicit uppercase alphanumeric identifiers (4 to 32 chars).
   */
  static isValidAdminMemberId(id?: string | null): boolean {
    if (!id) return false;
    const normalized = this.normalizeMemberId(id);
    return /^[A-Z0-9]{4,32}$/.test(normalized);
  }

  /**
   * Extracts the positive member Serial No. encoded in a canonical Member ID
   * (e.g. SECD1001PRTY -> 1, SECS1014MIAR -> 14, SECD1027GIBA -> 27).
   * Returns null for test/non-genuine prefixes <= 1000 (e.g. SECD1000TAAM) or non-standard MIDs.
   */
  static extractSerialFromMemberId(id?: string | null): number | null {
    const normalized = this.normalizeMemberId(id);
    if (!normalized) return null;
    const match = normalized.match(/^SEC[SD](\d{4,})[A-Z]{2,}$/);
    if (!match) return null;
    const code = parseInt(match[1], 10);
    if (!Number.isFinite(code) || code <= 1000) return null;
    return code - 1000;
  }

  /**
   * Builds normalized 4-letter member initials from first + last name.
   */
  static buildNameInitials(firstName: string, lastName: string): string {
    const titleRegex = /^(mr|mrs|ms|miss|dr|prof|col|lt|brig|capt|grp\s*cpt|wg\s*cdr|major|gen)\.?\s+/i;
    const strippedFirst = (firstName || "").trim().replace(titleRegex, "").trim();
    const strippedLast = (lastName || "").trim();

    const cleanFirst = (strippedFirst || firstName || "").replace(/[^A-Za-z]/g, "").toUpperCase();
    const cleanLast = (strippedLast || lastName || "").replace(/[^A-Za-z]/g, "").toUpperCase();
    const fInitial = (cleanFirst + "XX").substring(0, 2);
    let lInitial = "XX";
    if (cleanLast.length >= 2) {
      lInitial = cleanLast.slice(-2);
    } else if (cleanLast.length === 1) {
      lInitial = `${cleanLast}X`;
    }
    return `${fInitial}${lInitial}`;
  }

  /**
   * Replaces or builds a canonical Member ID corresponding to the target positive serial number.
   * For example, SECS1014GIBA with targetSerial 27 -> SECS1027GIBA.
   */
  static buildMemberIdWithSerial(
    existingMid: string | null | undefined,
    firstName: string,
    lastName: string,
    variantType: string = "SINGLE",
    targetSerial: number
  ): string {
    const code = String(1000 + targetSerial).padStart(4, "0");
    const normalized = this.normalizeMemberId(existingMid);
    const stdMatch = normalized.match(/^(SEC[SD])(\d{4,})([A-Z]{2,})$/);
    if (stdMatch) {
      return `${stdMatch[1]}${code}${stdMatch[3]}`;
    }
    const type: "S" | "D" = variantType?.toUpperCase() === "COUPLE" ? "D" : "S";
    const initials = this.buildNameInitials(firstName, lastName);
    return `SEC${type}${code}${initials}`;
  }

  /**
   * Generates a unique business Member ID in canonical format without separators.
   * Format: SECS1002SAKR or SECD1002SAKR
   * SECS = Senior / Single membership
   * SECD = Domestic / Couple membership
   *
   * 1001 is strictly reserved for Wg Cdr Prabir Chakraverty (SECD1001PRTY, Serial 1).
   * New online registrations automatically continue from (highest genuine serial + 1)
   * and skip any currently assigned serial number or MID under a concurrency-safe lock.
   */
  static async generateMemberId(
    firstName: string,
    lastName: string,
    type: "S" | "D" = "S",
    client: any = db
  ): Promise<string> {
    const titleRegex = /^(mr|mrs|ms|miss|dr|prof|col|lt|brig|capt|grp\s*cpt|wg\s*cdr|major|gen)\.?\s+/i;
    const strippedFirst = (firstName || "").trim().replace(titleRegex, "").trim();
    const strippedLast = (lastName || "").trim();

    const cleanFirst = (strippedFirst || firstName || "").replace(/[^A-Za-z]/g, "").toUpperCase();
    const cleanLast = (strippedLast || lastName || "").replace(/[^A-Za-z]/g, "").toUpperCase();
    const initials = this.buildNameInitials(firstName, lastName);

    // Special reservation check: If generating specifically for Prabir Chakraverty
    if (
      (cleanFirst.includes("PRABIR") || firstName?.toUpperCase().includes("PRABIR")) &&
      (cleanLast.includes("CHAKRAVERTY") || lastName?.toUpperCase().includes("CHAKRAVERTY"))
    ) {
      return `SECD1001PRTY`;
    }

    // Acquire PostgreSQL transaction-scoped advisory lock when running against real Prisma
    if (typeof client.$executeRawUnsafe === "function") {
      await client.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(94827101)`);
    }

    // Check active/genuine assigned serial numbers & existing MIDs to continue from highest genuine serial
    // and guarantee online registrations never take a currently assigned serial/MID.
    let highestGenuineCode = 1001;
    const usedSerials = new Set<number>();
    const usedNormalizedMids = new Set<string>();

    if (typeof client.memberProfile?.findMany === "function") {
      const profiles = await client.memberProfile.findMany({
        select: {
          memberId: true,
          serialNumber: true,
          user: {
            select: {
              email: true,
              name: true,
              status: true,
            },
          },
        },
      });

      for (const p of profiles || []) {
        if (p.memberId) {
          usedNormalizedMids.add(this.normalizeMemberId(p.memberId));
        }

        const excluded = p.user ? isSerialExcludedMember(p.user) : false;
        const inactive = p.user?.status === "ARCHIVED" || p.user?.status === "DELETED";
        if (excluded || inactive) continue;

        const assignedSerial =
          typeof p.serialNumber === "number" && p.serialNumber >= 1
            ? p.serialNumber
            : this.extractSerialFromMemberId(p.memberId);

        if (assignedSerial && assignedSerial >= 1) {
          usedSerials.add(assignedSerial);
          const code = 1000 + assignedSerial;
          if (code > highestGenuineCode) {
            highestGenuineCode = code;
          }
        }
      }
    }

    // Increment sequence cleanly
    const sequence = await client.memberSequence.upsert({
      where: { id: "MEMBER_SEQ" },
      update: {
        current: {
          increment: 1,
        },
      },
      create: {
        id: "MEMBER_SEQ",
        current: 1002,
      },
    });

    let targetCode = Math.max(sequence.current, highestGenuineCode + 1);
    while (
      usedSerials.has(targetCode - 1000) ||
      usedNormalizedMids.has(`SEC${type}${targetCode}${initials}`)
    ) {
      targetCode += 1;
    }

    if (targetCode !== sequence.current && typeof client.memberSequence?.update === "function") {
      await client.memberSequence.update({
        where: { id: "MEMBER_SEQ" },
        data: { current: targetCode },
      });
    }

    return `SEC${type}${targetCode}${initials}`;
  }

  /**
   * Ensures a user has a permanent unique Member ID after a verified payment.
   * If the user already has a Member ID, preserves it permanently without generating a duplicate.
   * Seamlessly normalizes any historical slash-separated ID to canonical format.
   * Concurrency-safe: Runs inside the settlement transaction client.
   */
  static async ensureMemberIdForUser(
    userId: string,
    variantType: string = "SINGLE",
    client: any = db
  ): Promise<string> {
    // 1. Check if user already has an assigned Member ID
    let profile = await client.memberProfile.findUnique({
      where: { userId },
    });

    if (profile?.memberId) {
      // If historical record has forward slashes, normalize to canonical format
      if (profile.memberId.includes("/")) {
        const canonical = this.normalizeMemberId(profile.memberId);
        await client.memberProfile.update({
          where: { userId },
          data: { memberId: canonical },
        });
        return canonical;
      }
      return profile.memberId;
    }

    const user = client.user?.findUnique
      ? await client.user.findUnique({
          where: { id: userId },
          select: { email: true, name: true },
        })
      : null;
    const isExcluded = user ? isSerialExcludedMember(user) : false;

    // Special reservation check: Wg Cdr Prabir Chakraverty is always assigned SECD1001PRTY (Serial 1)
    const isPrabir =
      user?.email?.toLowerCase() === "p.chakraverty47@gmail.com" ||
      (user?.name?.toUpperCase().includes("PRABIR") &&
        user?.name?.toUpperCase().includes("CHAKRAVERTY"));

    if (isPrabir) {
      const prabirId = "SECD1001PRTY";
      const now = new Date();
      if (profile) {
        const updateData: any = { memberId: prabirId, serialNumber: 1 };
        if (!profile.enrollmentDate && !profile.dateOfEnrollment) {
          updateData.enrollmentDate = now;
          updateData.dateOfEnrollment = now;
        }
        await client.memberProfile.update({
          where: { userId },
          data: updateData,
        });
      } else {
        await client.memberProfile.create({
          data: {
            userId,
            memberId: prabirId,
            serialNumber: 1,
            firstName: profile?.firstName || "Wg Cdr PRABIR",
            lastName: profile?.lastName || "CHAKRAVERTY",
            enrollmentDate: now,
            dateOfEnrollment: now,
          },
        });
      }
      return prabirId;
    }

    // 2. Determine member designation (S = Single, D = Couple)
    const type: "S" | "D" = variantType?.toUpperCase() === "COUPLE" ? "D" : "S";

    // 3. Extract member name from profile, or fall back to user record
    let firstName = profile?.firstName || "";
    let lastName = profile?.lastName || "";

    if (!firstName) {
      if (user?.name) {
        const cleanedUserName = user.name
          .replace(/^(mr|mrs|ms|miss|dr|prof|col|lt|brig|capt|grp\s*cpt|wg\s*cdr|major|gen)\.?\s+/i, "")
          .trim();
        const parts = cleanedUserName.split(/\s+/);
        firstName = parts[0] || "Member";
        lastName = parts.slice(1).join(" ") || "";
      } else {
        firstName = "Member";
      }
    }

    // 4. Generate unique Member ID in canonical format (SECS... or SECD...)
    const memberId = isExcluded
      ? `SEC${type}1000${this.buildNameInitials(firstName, lastName)}`
      : await this.generateMemberId(firstName, lastName, type, client);

    const assignedSerial = isExcluded ? null : this.extractSerialFromMemberId(memberId);
    const now = new Date();

    // 5. Permanently assign to MemberProfile and record original enrollment date only once
    if (profile) {
      const updateData: any = { memberId };
      if (assignedSerial !== null) {
        updateData.serialNumber = assignedSerial;
      }
      // Save original enrollment date only once upon canonical Member ID generation. Never overwrite.
      if (!profile.enrollmentDate && !profile.dateOfEnrollment) {
        updateData.enrollmentDate = now;
        updateData.dateOfEnrollment = now;
      }
      await client.memberProfile.update({
        where: { userId },
        data: updateData,
      });
    } else {
      await client.memberProfile.create({
        data: {
          userId,
          memberId,
          ...(assignedSerial !== null ? { serialNumber: assignedSerial } : {}),
          firstName: firstName || "Member",
          lastName: lastName || "",
          enrollmentDate: now,
          dateOfEnrollment: now,
        },
      });
    }

    return memberId;
  }
}
