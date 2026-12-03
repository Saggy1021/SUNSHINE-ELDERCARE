/**
 * Canonical Salutation & Full Name Formatting Utilities for Sunshine Eldercare.
 *
 * Rules:
 * - Preserve stored salutations from existing member/spouse records (Mr., Mrs., Dr., Wg Cdr, Prof., etc.).
 * - Never infer gender or invent a Mr./Mrs. prefix from a first name.
 * - If no salutation is stored on either the explicit salutation field or the stored name prefix,
 *   apply a consistent neutral fallback ("Mr./Ms.") so salutations are never randomly omitted.
 * - Strip redundant leading salutation tokens from stored first names (e.g. legacy Elder rows where
 *   "Mrs" was entered inside firstName) so names never render as "Mrs. Mrs Ketaki Mukherjee".
 */

const LEADING_TITLE_REGEX =
  /^(mr|mrs|ms|miss|dr|prof|col|lt|brig|capt|grp\s*cpt|wg\s*cdr|major\s*gen|major|maj|gen|shri|smt|mr\.?\/ms)\.?(\s+|$)/i;

const MULTI_WORD_TITLES = new Set([
  "wg cdr",
  "grp cpt",
  "major gen",
  "mr./ms.",
  "mr/ms",
]);

const DOTTED_TITLES = new Map<string, string>([
  ["mr", "Mr."],
  ["mrs", "Mrs."],
  ["ms", "Ms."],
  ["miss", "Miss"],
  ["dr", "Dr."],
  ["prof", "Prof."],
  ["col", "Col."],
  ["lt", "Lt."],
  ["brig", "Brig."],
  ["capt", "Capt."],
  ["maj", "Maj."],
  ["major", "Major"],
  ["gen", "Gen."],
  ["shri", "Shri"],
  ["smt", "Smt."],
]);

export const DEFAULT_SALUTATION_FALLBACK = "Mr./Ms.";

/**
 * Formats a stored salutation into a consistent display form without inferring gender.
 */
export function normalizeSalutation(
  storedSalutation?: string | null,
  fallback: string = DEFAULT_SALUTATION_FALLBACK
): string {
  const raw = (storedSalutation || "").trim().replace(/\s+/g, " ");
  if (!raw) return fallback;

  const lower = raw.toLowerCase().replace(/\.+$/, "");
  if (lower === "mr./ms" || lower === "mr/ms") {
    return "Mr./Ms.";
  }

  if (DOTTED_TITLES.has(lower)) {
    return DOTTED_TITLES.get(lower)!;
  }

  // Preserve multi-word military/honorific titles (e.g., "Wg Cdr", "Grp Cpt")
  if (MULTI_WORD_TITLES.has(lower)) {
    return raw.replace(/\.+$/, "");
  }

  // Preserve custom salutations cleanly without adding double periods
  return raw;
}

/**
 * Extracts an embedded leading salutation from a name string if present and returns
 * both the extracted raw salutation token and the remainder of the name.
 */
export function splitLeadingSalutation(name?: string | null): {
  extractedSalutation: string | null;
  cleanName: string;
} {
  const raw = (name || "").trim().replace(/\s+/g, " ");
  if (!raw) return { extractedSalutation: null, cleanName: "" };

  const match = raw.match(LEADING_TITLE_REGEX);
  if (!match) {
    return { extractedSalutation: null, cleanName: raw };
  }

  const token = match[0].trim();
  const remainder = raw.slice(match[0].length).trim();
  return {
    extractedSalutation: token,
    cleanName: remainder,
  };
}

/**
 * Formats a person's complete name with a consistent salutation prefix.
 * Never truncates first name, middle names, or surname.
 */
export function formatFullNameWithSalutation(params: {
  salutation?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fallbackName?: string | null;
  fallbackSalutation?: string;
}): string {
  const fallbackSal = params.fallbackSalutation ?? DEFAULT_SALUTATION_FALLBACK;

  const rawFirst = (params.firstName || "").trim();
  const rawLast = (params.lastName || "").trim();
  const combinedRaw = [rawFirst, rawLast].filter(Boolean).join(" ").trim() || (params.fallbackName || "").trim();

  if (!combinedRaw) {
    return "";
  }

  const { extractedSalutation, cleanName } = splitLeadingSalutation(combinedRaw);
  const storedSalutation = (params.salutation || "").trim() || extractedSalutation;
  const normalizedSal = normalizeSalutation(storedSalutation, fallbackSal);

  const finalBody = cleanName || combinedRaw;
  if (!normalizedSal) return finalBody;

  return `${normalizedSal} ${finalBody}`.replace(/\s+/g, " ").trim();
}
