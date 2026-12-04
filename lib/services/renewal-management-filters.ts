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
