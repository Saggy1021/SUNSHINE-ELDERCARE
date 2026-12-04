"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BellRing,
  CalendarDays,
  CheckCircle2,
  Clock,
  Filter,
  History,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  Users,
  X,
  AlertTriangle,
} from "lucide-react";
import RenewalActions from "@/components/yoga/admin/renewal-actions";
import { sendManualRenewalReminderAction } from "@/app/actions/admin";
import {
  filterRenewalRows,
  type RenewalDashboardData,
  type RenewalDashboardRow,
  type RenewalDashboardStatus,
  type RenewalFilterType,
} from "@/lib/services/renewal-management-filters";

const FILTER_OPTIONS: Array<{
  key: RenewalFilterType;
  label: string;
  countKey?: keyof RenewalDashboardData["summary"];
}> = [
  { key: "ALL", label: "All Active Memberships", countKey: "totalMembershipsCount" },
  { key: "UPCOMING", label: "All Upcoming Renewals", countKey: "upcoming30Count" },
  { key: "EXPIRING_7", label: "Expiring Within 7 Days", countKey: "expiring7Count" },
  { key: "EXPIRING_15", label: "Expiring Within 15 Days", countKey: "expiring15Count" },
  { key: "EXPIRING_30", label: "Expiring Within 30 Days", countKey: "upcoming30Count" },
  { key: "REMINDER_SENT", label: "Reminder Sent", countKey: "reminderSentCount" },
  { key: "RENEWAL_REQUESTED", label: "Renewal Requested", countKey: "renewalRequestedCount" },
  { key: "EXPIRED", label: "Expired", countKey: "expiredCount" },
  { key: "RENEWED", label: "Renewed", countKey: "renewedCount" },
];

function renderRenewalStatusBadge(status: RenewalDashboardStatus, label: string) {
  switch (status) {
    case "EXPIRING_SOON":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          <Clock className="h-3 w-3 text-amber-600" />
          {label}
        </span>
      );
    case "REMINDER_SENT":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-800 border border-sky-200">
          <Mail className="h-3 w-3 text-sky-600" />
          {label}
        </span>
      );
    case "RENEWAL_REQUESTED":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200">
          <RefreshCw className="h-3 w-3 text-indigo-600" />
          {label}
        </span>
      );
    case "RENEWED":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
          {label}
        </span>
      );
    case "EXPIRED":
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200">
          <ShieldAlert className="h-3 w-3 text-rose-600" />
          {label}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
          {label}
        </span>
      );
  }
}

function formatTimestampIST(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

const PAGE_SIZE = 25;

export default function RenewalManagementDashboard({
  initialData,
}: {
  initialData: RenewalDashboardData;
}) {
  const router = useRouter();
  const [activeFilter, setActiveFilter] = useState<RenewalFilterType>(() =>
    initialData.summary.upcoming30Count > 0 ? "UPCOMING" : "ALL"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [confirmRow, setConfirmRow] = useState<RenewalDashboardRow | null>(null);
  const [modalRequestToken, setModalRequestToken] = useState<string>("");
  const [historyRow, setHistoryRow] = useState<RenewalDashboardRow | null>(null);
  const [sendingSubscriptionId, setSendingSubscriptionId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: "success" | "warning" | "error";
    message: string;
  } | null>(null);

  const filteredRows = useMemo(
    () => filterRenewalRows(initialData.rows, activeFilter, searchQuery),
    [initialData.rows, activeFilter, searchQuery]
  );

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, safePage]);

  const handleFilterChange = (next: RenewalFilterType) => {
    setActiveFilter(next);
    setCurrentPage(1);
  };

  const openSendReminderModal = (row: RenewalDashboardRow) => {
    const token =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setModalRequestToken(token);
    setConfirmRow(row);
  };

  const handleConfirmSendReminder = async () => {
    if (!confirmRow || sendingSubscriptionId) return;

    const targetRow = confirmRow;
    setSendingSubscriptionId(targetRow.subscriptionId);
    try {
      const res = await sendManualRenewalReminderAction({
        subscriptionId: targetRow.subscriptionId,
        requestToken: modalRequestToken,
      });

      if (res.deduplicatedClick) {
        setConfirmRow(null);
        return;
      }

      setFeedbackBanner({
        type: res.partialFailure ? "warning" : res.success ? "success" : "error",
        message: res.message,
      });
      setConfirmRow(null);
      router.refresh();
    } catch (err: any) {
      setFeedbackBanner({
        type: "error",
        message: err?.message || "Failed to send manual renewal reminder.",
      });
      setConfirmRow(null);
    } finally {
      setSendingSubscriptionId(null);
    }
  };

  const { summary, submittedRequests } = initialData;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2.5">
            <RefreshCw className="h-6 w-6 text-amber-600" />
            Membership Renewal Management
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Monitor upcoming membership expirations (30-day horizon), automated 7-day member &amp; sponsor reminders, and submitted renewal requests.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900">
          <BellRing className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            Auto 7-Day Reminders run daily (9:00 AM IST · Business Date: <strong>{summary.todayIST}</strong>)
          </span>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedbackBanner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : feedbackBanner.type === "warning"
                ? "bg-amber-50 border-amber-200 text-amber-900"
                : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {feedbackBanner.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-600 mt-0.5 shrink-0" />
            )}
            <p>{feedbackBanner.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-slate-500 hover:text-slate-800 p-0.5 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <button
          type="button"
          onClick={() => handleFilterChange("ALL")}
          className="text-left rounded-xl border border-[#091329]/15 bg-slate-50/70 p-4 shadow-2xs hover:border-[#091329]/40 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-600">All Memberships</p>
          <p className="text-2xl font-bold text-[#091329] mt-1">{summary.totalMembershipsCount}</p>
        </button>
        <button
          type="button"
          onClick={() => handleFilterChange("EXPIRING_30")}
          className="text-left rounded-xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-amber-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Upcoming (30 Days)</p>
          <p className="text-2xl font-bold text-[#091329] mt-1">{summary.upcoming30Count}</p>
        </button>
        <button
          type="button"
          onClick={() => handleFilterChange("EXPIRING_7")}
          className="text-left rounded-xl border border-rose-200/80 bg-rose-50/40 p-4 shadow-2xs hover:border-rose-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-rose-700">Within 7 Days</p>
          <p className="text-2xl font-bold text-rose-900 mt-1">{summary.expiring7Count}</p>
        </button>
        <button
          type="button"
          onClick={() => handleFilterChange("EXPIRING_15")}
          className="text-left rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 shadow-2xs hover:border-amber-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-amber-800">Within 15 Days</p>
          <p className="text-2xl font-bold text-amber-900 mt-1">{summary.expiring15Count}</p>
        </button>
        <button
          type="button"
          onClick={() => handleFilterChange("REMINDER_SENT")}
          className="text-left rounded-xl border border-sky-200/80 bg-sky-50/40 p-4 shadow-2xs hover:border-sky-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-sky-800">Reminder Sent</p>
          <p className="text-2xl font-bold text-sky-900 mt-1">{summary.reminderSentCount}</p>
        </button>
        <button
          type="button"
          onClick={() => handleFilterChange("RENEWAL_REQUESTED")}
          className="text-left rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-4 shadow-2xs hover:border-indigo-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-indigo-800">Renewal Requested</p>
          <p className="text-2xl font-bold text-indigo-900 mt-1">{summary.renewalRequestedCount}</p>
        </button>
        <button
          type="button"
          onClick={() => handleFilterChange("EXPIRED")}
          className="text-left rounded-xl border border-slate-200 bg-slate-50/60 p-4 shadow-2xs hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-600">Expired / Renewed</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {summary.expiredCount} <span className="text-sm font-medium text-emerald-700">/ {summary.renewedCount}</span>
          </p>
        </button>
      </div>

      {/* Filters & Member Search */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Filter className="h-3.5 w-3.5 text-amber-600" />
            Filter Memberships
          </div>
          <div className="relative w-full md:w-80">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search member name, ID, spouse, or plan..."
              className="w-full pl-9 pr-8 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#091329]/20 focus:border-[#091329]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setCurrentPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {FILTER_OPTIONS.map((opt) => {
            const isActive = activeFilter === opt.key;
            const count = opt.countKey ? summary[opt.countKey] : undefined;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleFilterChange(opt.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? "bg-[#091329] text-white shadow-2xs"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200/80"
                }`}
              >
                <span>{opt.label}</span>
                {typeof count === "number" && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                      isActive ? "bg-white/20 text-white" : "bg-white text-slate-700"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Membership Expiration & Renewal Tracker Table */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/60">
          <div>
            <h2 className="text-base font-bold text-[#091329]">
              Membership Expiration &amp; Renewal Tracker
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Showing {paginatedRows.length} of {filteredRows.length} synced {filteredRows.length === 1 ? "membership" : "memberships"}
              {activeFilter === "ALL" && summary.upcoming30Count === 0
                ? " (0 memberships expire within the next 30 days; soonest memberships shown first)."
                : "."}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/75 border-b border-slate-200 text-slate-500 text-xs font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3.5">Member Name</th>
                <th className="px-4 py-3.5">Spouse Name</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Service Start Date</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Membership End Date</th>
                <th className="px-4 py-3.5">Membership / Plan Selected</th>
                <th className="px-4 py-3.5">Membership Type</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Days Remaining</th>
                <th className="px-4 py-3.5">Renewal Status</th>
                <th className="px-4 py-3.5">Reminder Status</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-12 text-center text-slate-500">
                    No memberships match this filter right now.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => {
                  const isEligibleForReminder =
                    row.renewalStatus !== "RENEWED" &&
                    !["CANCELLED", "SUSPENDED"].includes(row.subscriptionStatus.toUpperCase());

                  return (
                    <tr key={row.subscriptionId} className="hover:bg-slate-50/60 transition-colors align-top">
                      {/* 1. Member Name */}
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">{row.memberName}</p>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          {row.memberId && (
                            <span className="font-mono text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-1.5 py-0.2 rounded">
                              {row.memberId}
                            </span>
                          )}
                          <span className="text-xs text-slate-500">
                            {row.memberEmail || "No member email"}
                          </span>
                        </div>
                      </td>

                      {/* 2. Spouse Name */}
                      <td className="px-4 py-3.5 text-slate-700">
                        {row.spouseName !== "N/A" ? (
                          <span className="font-medium text-slate-800">{row.spouseName}</span>
                        ) : (
                          <span className="text-slate-400 font-medium">N/A</span>
                        )}
                      </td>

                      {/* 3. Service Start Date */}
                      <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                        {row.serviceStartDateDisplay}
                      </td>

                      {/* 4. Membership End Date */}
                      <td className="px-4 py-3.5 font-medium text-slate-900 whitespace-nowrap">
                        {row.membershipEndDateDisplay}
                      </td>

                      {/* 5. Membership / Plan Selected */}
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-slate-900">{row.membershipDisplay}</p>
                      </td>

                      {/* 6. Membership Type */}
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                            row.membershipType === "Couple"
                              ? "bg-purple-50 text-purple-800 border border-purple-200"
                              : "bg-slate-100 text-slate-700 border border-slate-200"
                          }`}
                        >
                          {row.membershipType === "Couple" ? (
                            <Users className="h-3 w-3" />
                          ) : (
                            <UserCheck className="h-3 w-3" />
                          )}
                          {row.membershipType}
                        </span>
                      </td>

                      {/* 7. Days Remaining */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {row.daysRemaining === null ? (
                          <span className="text-slate-400">—</span>
                        ) : row.daysRemaining < 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-rose-100 text-rose-800">
                            Expired ({Math.abs(row.daysRemaining)}d ago)
                          </span>
                        ) : row.daysRemaining === 0 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-rose-100 text-rose-800">
                            Expires Today
                          </span>
                        ) : row.daysRemaining === 1 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-rose-100 text-rose-800">
                            Expires Tomorrow (1 day)
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-bold ${
                              row.daysRemaining <= 7
                                ? "bg-rose-100 text-rose-800"
                                : row.daysRemaining <= 15
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {row.daysRemaining} day{row.daysRemaining === 1 ? "" : "s"}
                          </span>
                        )}
                      </td>

                      {/* 8. Renewal Status */}
                      <td className="px-4 py-3.5">
                        {renderRenewalStatusBadge(row.renewalStatus, row.renewalStatusLabel)}
                      </td>

                      {/* 9. Reminder Status */}
                      <td className="px-4 py-3.5">
                        <div className="space-y-1">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              row.reminderStatus === "AUTO_SENT" || row.reminderStatus === "MANUAL_SENT"
                                ? "bg-sky-50 text-sky-800 border-sky-200"
                                : row.reminderStatus === "FAILED"
                                  ? "bg-rose-50 text-rose-700 border-rose-200"
                                  : row.reminderStatus === "MISSING_EMAIL"
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : "bg-slate-50 text-slate-600 border-slate-200"
                            }`}
                          >
                            <Mail className="h-3 w-3" />
                            {row.reminderStatusLabel}
                          </span>
                          {row.lastReminderSentAt && (
                            <p className="text-[11px] text-slate-500">
                              {formatTimestampIST(row.lastReminderSentAt)}
                            </p>
                          )}
                        </div>
                      </td>

                      {/* 10. Actions */}
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-2 flex-wrap">
                          {isEligibleForReminder && (
                            <button
                              type="button"
                              onClick={() => openSendReminderModal(row)}
                              disabled={sendingSubscriptionId === row.subscriptionId}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#091329] text-white hover:bg-[#162850] disabled:opacity-60 transition-colors cursor-pointer"
                            >
                              {sendingSubscriptionId === row.subscriptionId ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5 text-amber-400" />
                              )}
                              Send Reminder
                            </button>
                          )}
                          {row.reminderHistory.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setHistoryRow(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                              title="View Reminder Delivery Logs"
                            >
                              <History className="h-3.5 w-3.5 text-slate-500" />
                              Logs ({row.reminderHistory.length})
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page <strong>{safePage}</strong> of <strong>{totalPages}</strong> ({filteredRows.length} total memberships)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Existing Submitted Renewal Requests Workflow (Preserved & Integrated) */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
          <div>
            <h2 className="text-base font-bold text-[#091329]">
              Submitted Renewal Applications ({submittedRequests.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Review, approve, and process member-submitted renewal or upgrade applications. Approved requests await verified payment before transitioning to Renewed.
            </p>
          </div>
          {summary.pendingApplicationsCount > 0 && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
              {summary.pendingApplicationsCount} Pending Review
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/75 border-b border-slate-200 text-slate-500 text-xs font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Member</th>
                <th className="px-5 py-3.5">Requested Plan</th>
                <th className="px-5 py-3.5">Duration</th>
                <th className="px-5 py-3.5">Total</th>
                <th className="px-5 py-3.5">Start Date</th>
                <th className="px-5 py-3.5">Submitted</th>
                <th className="px-5 py-3.5">Type</th>
                <th className="px-5 py-3.5 text-right">Action / Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {submittedRequests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-slate-500">
                    No submitted renewal applications found.
                  </td>
                </tr>
              ) : (
                submittedRequests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{req.memberName}</p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {req.memberId && (
                          <span className="font-mono text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-1.5 rounded">
                            {req.memberId}
                          </span>
                        )}
                        <span className="text-xs text-slate-500">{req.memberEmail}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{req.membershipDisplay}</p>
                      <p className="text-xs text-slate-500 uppercase mt-0.5">{req.variantType}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">{req.durationMonths} Months</td>
                    <td className="px-5 py-3.5 font-semibold text-[#091329]">₹{req.documentedTotal}</td>
                    <td className="px-5 py-3.5 text-slate-700">
                      <div className="flex items-center gap-1.5 text-xs">
                        <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                        {req.requestedStartDateDisplay}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-500 text-xs">{req.createdAtDisplay}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
                          req.requestType === "UPGRADE"
                            ? "bg-purple-50 text-purple-700 border border-purple-200/60"
                            : "bg-blue-50 text-blue-700 border border-blue-200/60"
                        }`}
                      >
                        {req.requestType}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 flex justify-end">
                      <RenewalActions
                        requestId={req.id}
                        status={req.status}
                        requestType={req.requestType}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Send Reminder Confirmation Modal */}
      {confirmRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#091329] px-6 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Send className="h-4 w-4 text-amber-400" />
                <h3 className="font-bold text-base">Confirm Membership Renewal Reminder</h3>
              </div>
              <button
                type="button"
                onClick={() => !sendingSubscriptionId && setConfirmRow(null)}
                className="text-slate-300 hover:text-white p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Member
                  </span>
                  {confirmRow.memberId && (
                    <span className="font-mono text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                      {confirmRow.memberId}
                    </span>
                  )}
                </div>
                <p className="font-bold text-slate-900 text-base">{confirmRow.memberName}</p>
                {confirmRow.spouseName !== "N/A" && (
                  <p className="text-xs text-slate-600">Spouse: {confirmRow.spouseName}</p>
                )}
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/80 text-xs">
                  <div>
                    <p className="text-slate-500">Plan</p>
                    <p className="font-semibold text-slate-900">{confirmRow.membershipDisplay}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Membership Expiry Date</p>
                    <p className="font-bold text-rose-700">
                      {confirmRow.membershipEndDateDisplay}
                      {confirmRow.daysRemaining !== null && (
                        <span className="ml-1 font-normal text-slate-600">
                          ({confirmRow.daysRemaining >= 0 ? `${confirmRow.daysRemaining}d left` : `Expired ${Math.abs(confirmRow.daysRemaining)}d ago`})
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Recipient Email Confirmation
                </p>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-600">Member Email:</span>
                  {confirmRow.memberEmail ? (
                    <span className="font-mono font-semibold text-slate-900">{confirmRow.memberEmail}</span>
                  ) : (
                    <span className="text-amber-700 font-medium">Not registered (will be skipped &amp; logged)</span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-600">Sponsor Email:</span>
                  {confirmRow.sponsorEmail ? (
                    <span className="font-mono font-semibold text-slate-900">
                      {confirmRow.sponsorEmail}
                      {confirmRow.memberEmail &&
                      confirmRow.sponsorEmail.toLowerCase() === confirmRow.memberEmail.toLowerCase()
                        ? " (same as member)"
                        : ""}
                    </span>
                  ) : (
                    <span className="text-amber-700 font-medium">Not registered (will be skipped &amp; logged)</span>
                  )}
                </div>
              </div>

              {confirmRow.lastReminderSentAt && (
                <div className="rounded-lg bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs text-sky-900">
                  Previous reminder sent on <strong>{formatTimestampIST(confirmRow.lastReminderSentAt)}</strong>. Sending now will dispatch a fresh manual reminder and log it in reminder history.
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={Boolean(sendingSubscriptionId)}
                  onClick={() => setConfirmRow(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 border border-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={Boolean(sendingSubscriptionId)}
                  onClick={handleConfirmSendReminder}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#091329] text-white hover:bg-[#162850] disabled:opacity-60 cursor-pointer"
                >
                  {sendingSubscriptionId === confirmRow.subscriptionId ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Sending Reminder...
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5 text-amber-400" />
                      Confirm &amp; Send Reminder
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reminder Delivery History Modal */}
      {historyRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#091329] px-6 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Reminder Delivery History</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  {historyRow.memberName} · Expires {historyRow.membershipEndDateDisplay}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryRow(null)}
                className="text-slate-300 hover:text-white p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 max-h-[70vh] overflow-y-auto space-y-2.5">
              {historyRow.reminderHistory.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-200 p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-slate-900">{log.recipientRole}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                        {log.triggerType === "AUTO_7_DAY" ? "Automatic (7-Day)" : "Manual"}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          log.status === "SENT"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : log.status === "FAILED"
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>
                    <p className="text-slate-600 font-mono">
                      Recipient: {log.recipientEmail || "Missing email"}
                    </p>
                    {log.providerMessageId && (
                      <p className="text-slate-500 font-mono">Message ID: {log.providerMessageId}</p>
                    )}
                    {log.error && <p className="text-rose-700">{log.error}</p>}
                  </div>
                  <div className="text-slate-500 sm:text-right shrink-0">
                    <p>{formatTimestampIST(log.sentAt || log.createdAt)}</p>
                    {log.providerName && (
                      <p className="uppercase text-[10px] text-slate-400">Provider: {log.providerName}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
