export const EXCLUDED_MEMBER_EMAILS = [
  "info.sunshineeldercare@gmail.com",
  "care.test@example.com",
  "payment_user@example.com",
  "memberonboardtest@gmail.com",
];

export const ADMIN_DISPLAY_EMAILS = [
  "tanishalam61@gmail.com",
  "tanishalam1@gmail.com",
  "godgoku1021@gmail.com",
];

/**
 * Special internal / operational accounts that must always appear at the
 * bottom of the Admin Portal Members table in this exact order, with `—`
 * in the serial-number cell and excluded from genuine serial-number allocation.
 */
export const PINNED_BOTTOM_MEMBER_EMAILS = [
  "godgoku1021@gmail.com", // 1. Sagnik Kar
  "tanishalam61@gmail.com", // 2. Tanish Alam (admin account)
  "tanishalam1@gmail.com", // 2. Tanish Alam (member test account)
  "docs.sunshineeldercare@gmail.com", // 3. Emergency Operations Team
] as const;

export const PINNED_BOTTOM_MEMBER_NAMES = [
  "sagnik kar",
  "tanish alam",
  "mr tanish alam",
  "emergency operations team",
] as const;

function stripNameSalutation(name?: string | null): string {
  return (name ?? "")
    .trim()
    .toLowerCase()
    .replace(/^(mr|mrs|ms|miss|dr|prof|col|lt|brig|capt|grp\s*cpt|wg\s*cdr|major|gen)\.?\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Returns 1-3 for the three special entries that must always appear at the
 * bottom of the Admin Members table in fixed order, or 0 for all other rows.
 */
export function getPinnedBottomMemberRank(user: {
  email?: string | null;
  name?: string | null;
}): number {
  const email = (user.email ?? "").trim().toLowerCase();
  const normalizedName = stripNameSalutation(user.name);
  if (email === "godgoku1021@gmail.com" || normalizedName === "sagnik kar") return 1;
  if (
    email === "tanishalam61@gmail.com" ||
    email === "tanishalam1@gmail.com" ||
    normalizedName === "tanish alam"
  ) {
    return 2;
  }
  if (
    email === "docs.sunshineeldercare@gmail.com" ||
    normalizedName === "emergency operations team"
  ) {
    return 3;
  }
  return 0;
}

/**
 * Returns true if an account is excluded from receiving or consuming a genuine member serial number.
 */
export function isSerialExcludedMember(user: {
  email?: string | null;
  name?: string | null;
}): boolean {
  const email = (user.email ?? "").trim().toLowerCase();
  if (email && EXCLUDED_MEMBER_EMAILS.some((e) => e.toLowerCase() === email)) {
    return true;
  }
  return getPinnedBottomMemberRank(user) > 0;
}

/**
 * Accounts excluded from Admin Dashboard operational metrics.
 * Excludes:
 * - Primary Owner / admin account (info.sunshineeldercare@gmail.com)
 * - Tanish Alam (tanishalam61@gmail.com, tanishalam1@gmail.com)
 * - Sagnik Kar (godgoku1021@gmail.com)
 * - Staff / care coordination test accounts (care.test@example.com)
 */
export const DASHBOARD_EXCLUDED_EMAILS = [
  "info.sunshineeldercare@gmail.com",
  "tanishalam61@gmail.com",
  "tanishalam1@gmail.com",
  "godgoku1021@gmail.com",
  "care.test@example.com",
];

/**
 * Designated demo member accounts intentionally created for testing.
 * Included in Total Members count, but not counted as active memberships
 * unless their subscriptions genuinely qualify as active.
 */
export const DEMO_MEMBER_EMAILS = [
  "memberonboardtest@gmail.com",
  "payment_user@example.com",
];

