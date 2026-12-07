/**
 * Client-safe types and pure filtering helpers for Membership Renewal Management.
 */

export type RenewalDashboardStatus =
  | "EXPIRING_SOON"
  | "REMINDER_SENT"
  | "RENEWAL_REQUESTED"
  | "RENEWED"
  | "EXPIRED"
  | "ACTIVE";

export type RenewalFilterType =
  | "ALL"
  | "UPCOMING"
  | "EXPIRING_7"
  | "EXPIRING_15"
  | "EXPIRING_30"
  | "REMINDER_SENT"
  | "RENEWAL_REQUESTED"
  | "EXPIRED"
  | "RENEWED";

export interface RenewalReminderHistoryEntry {
  id: string;
  triggerType: string;
  recipientRole: string;
  recipientEmail: string | null;
  status: string;
  providerName: string | null;
  providerMessageId: string | null;
  providerResponse: string | null;
  error: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface RenewalDashboardRow {
  subscriptionId: string;
  userId: string;
  memberId: string | null;
  memberName: string;
  spouseName: string; // Full formatted spouse name, or "N/A"
  memberEmail: string | null;
  sponsorName: string | null;
  sponsorEmail: string | null;
  serviceStartDate: string | null; // YYYY-MM-DD
  serviceStartDateDisplay: string;
  membershipEndDate: string | null; // YYYY-MM-DD
  membershipEndDateDisplay: string;
  planName: string;
  membershipDisplay: string; // e.g., "Shield Shine — Couple (3 Months)"
  membershipType: "Single" | "Couple";
  variantType: string;
  durationMonths: number | null;
  subscriptionStatus: string;
  daysRemaining: number | null;
  renewalStatus: RenewalDashboardStatus;
  renewalStatusLabel: string;
  reminderStatus: "NOT_SENT" | "AUTO_SENT" | "MANUAL_SENT" | "FAILED" | "MISSING_EMAIL";
  reminderStatusLabel: string;
  lastReminderSentAt: string | null;
  reminderSentCount: number;
  reminderHistory: RenewalReminderHistoryEntry[];
  activeRenewalRequest: {
    id: string;
    status: string;
    requestType: string;
    planName: string;
    variantType: string;
    durationMonths: number;
    documentedTotal: string;
    requestedStartDate: string;
    createdAt: string;
  } | null;
}

export interface SubmittedRenewalRequestItem {
  id: string;
  userId: string;
  memberId: string | null;
  memberName: string;
  memberEmail: string;
  planName: string;
  variantType: string;
  durationMonths: number;
  membershipDisplay: string;
  documentedTotal: string;
  requestedStartDate: string;
  requestedStartDateDisplay: string;
  createdAt: string;
  createdAtDisplay: string;
  status: string;
  requestType: string;
}

export interface RenewalDashboardSummary {
  totalMembershipsCount: number;
  upcoming30Count: number;
  expiring7Count: number;
  expiring15Count: number;
  reminderSentCount: number;
  renewalRequestedCount: number;
  expiredCount: number;
  renewedCount: number;
  pendingApplicationsCount: number;
  todayIST: string;
}

export interface RenewalDashboardData {
  rows: RenewalDashboardRow[];
  submittedRequests: SubmittedRenewalRequestItem[];
  summary: RenewalDashboardSummary;
}

const IGNORED_SUB_STATUSES = new Set(["CANCELLED", "SUSPENDED"]);

/**
 * Pure filter evaluator matching all 8 dashboard filter options + member/ID search.
 */
export function filterRenewalRows(
  rows: RenewalDashboardRow[],
  filter: RenewalFilterType,
  searchQuery: string = ""
): RenewalDashboardRow[] {
  const q = searchQuery.trim().toLowerCase();

  return rows.filter((row) => {
    if (q) {
      const matchesSearch =
        row.memberName.toLowerCase().includes(q) ||
        row.spouseName.toLowerCase().includes(q) ||
        (row.memberId && row.memberId.toLowerCase().includes(q)) ||
        (row.memberEmail && row.memberEmail.toLowerCase().includes(q)) ||
        row.planName.toLowerCase().includes(q);
      if (!matchesSearch) return false;
    }

    const days = row.daysRemaining;
    const isCancelledOrSuspended = IGNORED_SUB_STATUSES.has(row.subscriptionStatus.toUpperCase());

    switch (filter) {
      case "ALL":
        return !isCancelledOrSuspended;
      case "UPCOMING":
      case "EXPIRING_30":
        return (
          !isCancelledOrSuspended &&
          row.renewalStatus !== "RENEWED" &&
          row.renewalStatus !== "EXPIRED" &&
          days !== null &&
          days >= 0 &&
          days <= 30
        );
      case "EXPIRING_7":
        return (
          !isCancelledOrSuspended &&
          row.renewalStatus !== "RENEWED" &&
          row.renewalStatus !== "EXPIRED" &&
          days !== null &&
          days >= 0 &&
          days <= 7
        );
      case "EXPIRING_15":
        return (
          !isCancelledOrSuspended &&
          row.renewalStatus !== "RENEWED" &&
          row.renewalStatus !== "EXPIRED" &&
          days !== null &&
          days >= 0 &&
          days <= 15
        );
      case "REMINDER_SENT":
        return !isCancelledOrSuspended && row.renewalStatus === "REMINDER_SENT";
      case "RENEWAL_REQUESTED":
        return row.renewalStatus === "RENEWAL_REQUESTED";
      case "EXPIRED":
        return !isCancelledOrSuspended && row.renewalStatus === "EXPIRED";
      case "RENEWED":
        return row.renewalStatus === "RENEWED";
      default:
        return true;
    }
  });
}

export const PENDING_RENEWAL_STATUSES = [
  "SUBMITTED",
  "APPROVED",
  "PENDING_PAYMENT",
] as const;

const MEMBER_SUB_PRIORITY: Record<string, number> = {
  ACTIVE: 1,
  EXPIRING: 2,
  SCHEDULED: 3,
  EXPIRED: 4,
  PENDING: 5,
  CANCELLED: 6,
  SUSPENDED: 7,
};

/**
 * Selects the member's canonical current subscription across enrollment channels.
 */
export function selectMemberCurrentSubscription<T extends { status?: string | null; startDate?: any; endDate?: any; createdAt?: any; carePlanId?: any; planId?: any; customPlanId?: any }>(
  subscriptions: T[]
): T | null {
  if (!subscriptions || subscriptions.length === 0) return null;
  const sorted = [...subscriptions].sort((a, b) => {
    const pA = MEMBER_SUB_PRIORITY[String(a.status || "").toUpperCase()] ?? 99;
    const pB = MEMBER_SUB_PRIORITY[String(b.status || "").toUpperCase()] ?? 99;
    if (pA !== pB) return pA - pB;

    const endA = a.endDate ? new Date(a.endDate).getTime() : 0;
    const endB = b.endDate ? new Date(b.endDate).getTime() : 0;
    if (endA !== endB) return endB - endA;

    const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return createdB - createdA;
  });

  const nonDraft = sorted.find((s) => String(s.status || "").toUpperCase() !== "PENDING");
  if (nonDraft) return nonDraft;

  const eligiblePending = sorted.find((s) =>
    Boolean(s.startDate || s.endDate || s.carePlanId || s.planId || s.customPlanId)
  );
  return eligiblePending || sorted[0] || null;
}

/**
 * Returns true only when a RenewalRequest is pending/approved for the member's
 * current subscription cycle (never blocking on abandoned requests from older cycles).
 */
export function isRenewalRequestActiveForSubscription(
  req: {
    status?: string | null;
    currentSubscriptionId?: string | null;
    createdAt?: string | Date | null;
  },
  currentSub?: {
    id?: string | null;
    startDate?: string | Date | null;
  } | null
): boolean {
  const status = String(req?.status || "").toUpperCase();
  if (!PENDING_RENEWAL_STATUSES.includes(status as any)) return false;

  if (!currentSub?.id) return true;

  if (req.currentSubscriptionId) {
    return req.currentSubscriptionId === currentSub.id;
  }

  // Unlinked historical request created BEFORE the current subscription started
  // belongs to a superseded cycle and must not block the current cycle's renewal.
  const reqCreatedMs = req.createdAt ? new Date(req.createdAt).getTime() : 0;
  const subStartMs = currentSub.startDate ? new Date(currentSub.startDate).getTime() : 0;
  if (subStartMs > 0 && reqCreatedMs > 0) {
    return reqCreatedMs >= subStartMs;
  }

  return true;
}
