/**
 * Sunshine Eldercare — Visit Schedule Presentation & Couple Grouping Service
 *
 * Ensures:
 * 1. Consistent salutation formatting across every Visit Schedule card (recurring & ad-hoc).
 * 2. Complete, untruncated full names & surnames for both single and couple members.
 * 3. Unified Couple Visit cards using actual membership/profile relationship identifiers
 *    (never grouping unrelated members by phone/address, never merging separate appointments).
 */

import { formatFullNameWithSalutation, splitLeadingSalutation } from "@/lib/utils/salutation";

export interface ScheduleParticipantFormattingInput {
  profileSalutation?: string | null;
  profileFirstName?: string | null;
  profileLastName?: string | null;
  spouseSalutation?: string | null;
  spouseFirstName?: string | null;
  spouseLastName?: string | null;
  elderFirstName?: string | null;
  elderLastName?: string | null;
  elderRelationship?: string | null;
  userName?: string | null;
  variantType?: string | null;
}

export interface FormattedScheduleParticipants {
  membershipType: "SINGLE" | "COUPLE";
  isCoupleVisit: boolean;
  primaryDisplayName: string;
  spouseDisplayName: string | null;
  careRecipientDisplayName: string;
}

function normalizeNameForComparison(name: string): string {
  const { cleanName } = splitLeadingSalutation(name);
  return (cleanName || name).replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Formats primary member, spouse, and care recipient full names cleanly with stored salutations.
 */
export function formatVisitParticipantNames(
  input: ScheduleParticipantFormattingInput
): FormattedScheduleParticipants {
  const primaryDisplayName = formatFullNameWithSalutation({
    salutation: input.profileSalutation,
    firstName: input.profileFirstName || input.elderFirstName,
    lastName: input.profileFirstName ? input.profileLastName : input.elderLastName,
    fallbackName: input.userName || "Member",
  });

  const hasSpouse = Boolean(
    input.spouseFirstName?.trim() || input.spouseLastName?.trim()
  );

  const spouseDisplayName = hasSpouse
    ? formatFullNameWithSalutation({
        salutation: input.spouseSalutation,
        firstName: input.spouseFirstName,
        lastName: input.spouseLastName,
      })
    : null;

  const isCoupleMembership =
    String(input.variantType || "").trim().toUpperCase() === "COUPLE" || hasSpouse;

  const rawElderFull = [input.elderFirstName, input.elderLastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  let careRecipientDisplayName = primaryDisplayName;
  if (rawElderFull) {
    const elderNorm = normalizeNameForComparison(rawElderFull);
    const primaryNorm = normalizeNameForComparison(
      [input.profileFirstName, input.profileLastName].filter(Boolean).join(" ") ||
        primaryDisplayName
    );
    const spouseNorm = spouseDisplayName
      ? normalizeNameForComparison(
          [input.spouseFirstName, input.spouseLastName].filter(Boolean).join(" ") ||
            spouseDisplayName
        )
      : "";

    if (elderNorm && spouseNorm && elderNorm === spouseNorm && spouseDisplayName) {
      careRecipientDisplayName = spouseDisplayName;
    } else if (elderNorm && elderNorm === primaryNorm) {
      careRecipientDisplayName = primaryDisplayName;
    } else {
      // Genuine separate dependent/elder recipient (e.g., Father/Mother)
      const isSpouseRel = String(input.elderRelationship || "").trim().toLowerCase() === "spouse";
      careRecipientDisplayName = formatFullNameWithSalutation({
        salutation: isSpouseRel ? input.spouseSalutation : undefined,
        firstName: input.elderFirstName,
        lastName: input.elderLastName,
      });
    }
  }

  return {
    membershipType: isCoupleMembership ? "COUPLE" : "SINGLE",
    isCoupleVisit: isCoupleMembership && Boolean(spouseDisplayName || String(input.variantType || "").toUpperCase() === "COUPLE"),
    primaryDisplayName,
    spouseDisplayName,
    careRecipientDisplayName,
  };
}

export interface GroupableScheduleVisit {
  id: string;
  careCaseId: string;
  addOnPurchaseId?: string | null;
  isEmergency?: boolean;
  scheduledStart: string;
  scheduledEnd: string;
  status: string;
  category: "Scheduled" | "Ad-hoc";
  occurrenceType?: "RECURRING" | "ADHOC";
  subscriptionId?: string | null;
  memberProfileId?: string | null;
  membershipType?: "SINGLE" | "COUPLE";
  isCoupleVisit?: boolean;
  primaryDisplayName?: string;
  spouseDisplayName?: string | null;
  groupedVisitIds?: string[];
  member: {
    userId: string;
    name: string;
    memberId: string | null;
    serviceAddress: string | null;
    mobileNumber: string | null;
  };
  elder: {
    id: string;
    firstName: string;
    lastName: string;
    relationship: string;
  };
  assignedEmployee?: {
    id: string;
    employeeId: string;
    firstName: string;
    lastName: string;
  } | null;
  assignedCaregiver?: {
    id: string;
    employeeId: string;
    firstName: string;
    lastName: string;
  } | null;
}

function getMinuteSlotKey(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 16); // YYYY-MM-DDTHH:mm
}

function resolveCoupleRelationshipKey(visit: GroupableScheduleVisit): string | null {
  if (visit.isEmergency) return null;
  // OHA / OHA Lite add-on visits remain independent calendar events and never merge into membership visits
  if (visit.addOnPurchaseId) return null;

  const isCouple =
    visit.isCoupleVisit === true ||
    visit.membershipType === "COUPLE" ||
    Boolean(visit.spouseDisplayName);

  if (!isCouple) return null;

  // Strictly group by actual subscription/member-profile/user relationship — NEVER by address or phone!
  if (visit.subscriptionId && visit.subscriptionId.trim()) {
    return `sub:${visit.subscriptionId.trim()}`;
  }
  if (visit.memberProfileId && visit.memberProfileId.trim()) {
    return `mp:${visit.memberProfileId.trim()}`;
  }
  if (visit.member?.userId && visit.member.userId.trim()) {
    return `user:${visit.member.userId.trim()}`;
  }
  return null;
}

const STATUS_MERGE_PRIORITY: Record<string, number> = {
  IN_PROGRESS: 1,
  COMPLETED: 2,
  CONFIRMED: 3,
  SCHEDULED: 4,
  WAITLISTED: 5,
  MISSED: 6,
  CANCELLED: 7,
};

/**
 * Unifies couple visits belonging to the exact same couple membership AND scheduled appointment slot
 * into a single unified card, while preserving separate appointments and unrelated households.
 */
export function unifyCoupleScheduleVisits<T extends GroupableScheduleVisit>(visits: T[]): T[] {
  const result: T[] = [];
  const coupleSlotGroups = new Map<string, number>(); // key -> index in result

  for (const visit of visits) {
    const normalizedVisit: T = {
      ...visit,
      groupedVisitIds: visit.groupedVisitIds && visit.groupedVisitIds.length > 0
        ? visit.groupedVisitIds
        : [visit.id],
    };

    const relKey = resolveCoupleRelationshipKey(normalizedVisit);
    if (!relKey) {
      result.push(normalizedVisit);
      continue;
    }

    const startSlot = getMinuteSlotKey(normalizedVisit.scheduledStart);
    const endSlot = getMinuteSlotKey(normalizedVisit.scheduledEnd);
    const empId = normalizedVisit.assignedEmployee?.id || normalizedVisit.assignedCaregiver?.id || "UNASSIGNED";

    // First look for an existing card matching this couple + exact appointment slot
    const baseSlotKey = `${relKey}|${startSlot}|${endSlot}|${normalizedVisit.category}|${normalizedVisit.occurrenceType || "RECURRING"}`;

    let merged = false;
    for (let idx = 0; idx < result.length; idx++) {
      const existing = result[idx];
      const existingRel = resolveCoupleRelationshipKey(existing);
      if (existingRel !== relKey) continue;

      const existingBaseSlotKey = `${existingRel}|${getMinuteSlotKey(existing.scheduledStart)}|${getMinuteSlotKey(existing.scheduledEnd)}|${existing.category}|${existing.occurrenceType || "RECURRING"}`;
      if (existingBaseSlotKey !== baseSlotKey) continue;

      // Do not merge if two different employees were explicitly assigned to two genuinely separate visits
      const existingEmpId = existing.assignedEmployee?.id || existing.assignedCaregiver?.id || "UNASSIGNED";
      if (existingEmpId !== "UNASSIGNED" && empId !== "UNASSIGNED" && existingEmpId !== empId) {
        continue;
      }

      // Unify both visits into one couple card
      const combinedIds = Array.from(
        new Set([...(existing.groupedVisitIds || [existing.id]), ...(normalizedVisit.groupedVisitIds || [normalizedVisit.id])])
      );

      // Prefer whichever has an assigned employee
      const mergedAssignedEmp = existing.assignedEmployee || normalizedVisit.assignedEmployee || null;
      const mergedAssignedCaregiver = existing.assignedCaregiver || normalizedVisit.assignedCaregiver || null;

      // Preserve secondary spouse name if the second visit belonged to a distinct Elder record
      const existingPrimaryNorm = normalizeNameForComparison(existing.primaryDisplayName || existing.member.name);
      const candidateName = formatFullNameWithSalutation({
        firstName: normalizedVisit.elder?.firstName,
        lastName: normalizedVisit.elder?.lastName,
        fallbackName: normalizedVisit.primaryDisplayName || normalizedVisit.member.name,
      });
      const candidateNorm = normalizeNameForComparison(candidateName);

      const spouseDisplayName =
        existing.spouseDisplayName ||
        normalizedVisit.spouseDisplayName ||
        (candidateNorm && candidateNorm !== existingPrimaryNorm ? candidateName : null);

      const pA = STATUS_MERGE_PRIORITY[existing.status] ?? 99;
      const pB = STATUS_MERGE_PRIORITY[normalizedVisit.status] ?? 99;
      const mergedStatus = pB < pA ? normalizedVisit.status : existing.status;

      result[idx] = {
        ...existing,
        status: mergedStatus,
        isCoupleVisit: true,
        membershipType: "COUPLE",
        spouseDisplayName,
        groupedVisitIds: combinedIds,
        assignedEmployee: mergedAssignedEmp,
        assignedCaregiver: mergedAssignedCaregiver,
      };
      coupleSlotGroups.set(baseSlotKey, idx);
      merged = true;
      break;
    }

    if (!merged) {
      coupleSlotGroups.set(baseSlotKey, result.length);
      result.push(normalizedVisit);
    }
  }

  return result;
}
