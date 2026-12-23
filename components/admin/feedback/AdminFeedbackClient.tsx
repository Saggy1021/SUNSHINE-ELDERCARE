"use client";

import React, { useMemo, useState, useTransition } from "react";
import {
  Globe,
  MessageSquare,
  Search,
  Star,
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowUpDown,
} from "lucide-react";
import {
  toggleFeedbackWebsitePublish,
  updateFeedbackDisplayOrder,
  updateFeedbackStatus,
} from "@/app/actions/admin";

export interface SerializedAdminFeedbackItem {
  id: string;
  memberName: string;
  memberEmail: string;
  category: string;
  rating: number;
  message: string;
  status: string;
  isPublishedOnWebsite: boolean;
  displayOrder: number | null;
  publishedAt: string | null;
  createdAt: string;
}

interface ToastState {
  id: number;
  title: string;
  detail?: string;
  variant: "success" | "error";
}

export function AdminFeedbackClient({
  initialFeedback,
  canManage,
}: {
  initialFeedback: SerializedAdminFeedbackItem[];
  canManage: boolean;
}) {
  const [items, setItems] = useState<SerializedAdminFeedbackItem[]>(initialFeedback);
  const [filter, setFilter] = useState<"ALL" | "PUBLISHED">("ALL");
  const [search, setSearch] = useState("");
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [orderDrafts, setOrderDrafts] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<ToastState | null>(null);
  const [, startTransition] = useTransition();

  const showToast = (title: string, detail?: string, variant: "success" | "error" = "success") => {
    const id = Date.now();
    setToast({ id, title, detail, variant });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3500);
  };

  const publishedCount = useMemo(
    () => items.filter((f) => f.isPublishedOnWebsite).length,
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === "PUBLISHED" && !item.isPublishedOnWebsite) return false;
      if (!q) return true;
      return (
        item.memberName.toLowerCase().includes(q) ||
        item.memberEmail.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q)
      );
    });
  }, [items, filter, search]);

  const handleToggleWebsite = (item: SerializedAdminFeedbackItem) => {
    if (!canManage || pendingIds[item.id]) return;
    const nextPublished = !item.isPublishedOnWebsite;
    const prevSnapshot = item;

    setPendingIds((prev) => ({ ...prev, [item.id]: true }));
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id
          ? {
              ...row,
              isPublishedOnWebsite: nextPublished,
              publishedAt: nextPublished ? row.publishedAt || new Date().toISOString() : null,
            }
          : row
      )
    );

    startTransition(async () => {
      try {
        const res = await toggleFeedbackWebsitePublish(item.id, nextPublished);
        setItems((prev) =>
          prev.map((row) =>
            row.id === item.id
              ? {
                  ...row,
                  isPublishedOnWebsite: Boolean(res.isPublishedOnWebsite),
                  displayOrder: res.displayOrder ?? null,
                  publishedAt: res.publishedAt ? new Date(res.publishedAt).toISOString() : null,
                }
              : row
          )
        );
        showToast(
          nextPublished ? "Published on Website" : "Hidden from Website",
          nextPublished
            ? `${item.memberName}'s review is now live on the homepage.`
            : `${item.memberName}'s review was removed from public display.`
        );
      } catch (err: any) {
        setItems((prev) => prev.map((row) => (row.id === item.id ? prevSnapshot : row)));
        showToast(
          "Update failed",
          err?.message || "Could not update website visibility.",
          "error"
        );
      } finally {
        setPendingIds((prev) => ({ ...prev, [item.id]: false }));
      }
    });
  };

  const handleSaveOrder = (item: SerializedAdminFeedbackItem) => {
    if (!canManage || pendingIds[item.id]) return;
    const raw = orderDrafts[item.id] ?? (item.displayOrder !== null ? String(item.displayOrder) : "");
    const trimmed = raw.trim();
    const parsed = trimmed === "" ? null : Number(trimmed);
    if (trimmed !== "" && (!Number.isFinite(parsed) || (parsed as number) < 1)) {
      showToast("Invalid order", "Display order must be a positive number or blank.", "error");
      return;
    }
    const nextOrder = parsed === null ? null : Math.round(parsed);
    if (nextOrder === item.displayOrder) return;

    setPendingIds((prev) => ({ ...prev, [item.id]: true }));
    startTransition(async () => {
      try {
        const res = await updateFeedbackDisplayOrder(item.id, nextOrder);
        setItems((prev) =>
          prev.map((row) =>
            row.id === item.id ? { ...row, displayOrder: res.displayOrder ?? null } : row
          )
        );
        showToast(
          "Display Order Updated",
          nextOrder === null
            ? "Priority pinning cleared."
            : `Pinned at position #${nextOrder}.`
        );
      } catch (err: any) {
        showToast("Order update failed", err?.message || "Unable to save order.", "error");
      } finally {
        setPendingIds((prev) => ({ ...prev, [item.id]: false }));
      }
    });
  };

  const handleStatusChange = (item: SerializedAdminFeedbackItem, nextStatus: string) => {
    if (!canManage || pendingIds[item.id] || item.status === nextStatus) return;
    const prevStatus = item.status;
    setItems((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, status: nextStatus } : row))
    );
    startTransition(async () => {
      try {
        await updateFeedbackStatus(item.id, nextStatus);
        showToast("Status Updated", `Feedback marked as ${nextStatus}.`);
      } catch (err: any) {
        setItems((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, status: prevStatus } : row))
        );
        showToast("Status update failed", err?.message || "Could not update status.", "error");
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
            <MessageSquare className="h-6 w-6 text-[#091329]" /> Member Feedback &amp; Public Reviews
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Review member satisfaction scores and curate reviews displayed on Sunshine Eldercare&apos;s public homepage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/80 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 shadow-xs">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <Globe className="h-3.5 w-3.5 text-emerald-700" />
            <span>Live on Website: {publishedCount}</span>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
            <span>Total Reviews: {items.length}</span>
          </div>
        </div>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-xs w-fit">
          <button
            type="button"
            onClick={() => setFilter("ALL")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              filter === "ALL"
                ? "bg-[#091329] text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            All ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("PUBLISHED")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 ${
              filter === "PUBLISHED"
                ? "bg-[#091329] text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Globe className="h-3 w-3" />
            Published on Website ({publishedCount})
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search member, category, message..."
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#091329] focus:outline-none"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/75 border-b border-slate-200 text-slate-500 text-[11px] font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">Member</th>
                <th className="px-4 py-3 whitespace-nowrap">Category / Rating</th>
                <th className="px-4 py-3 min-w-[260px]">Message</th>
                <th className="px-4 py-3 whitespace-nowrap">Status</th>
                <th className="px-4 py-3 whitespace-nowrap">Date</th>
                <th className="px-4 py-3 whitespace-nowrap">
                  <span className="inline-flex items-center gap-1" title="Optional display priority (1 = first)">
                    <ArrowUpDown className="h-3 w-3" /> Order
                  </span>
                </th>
                <th className="px-4 py-3 whitespace-nowrap text-right">Website</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-slate-500">
                    {filter === "PUBLISHED"
                      ? "No member reviews are currently published on the website."
                      : "No feedback matches your filter."}
                  </td>
                </tr>
              ) : (
                filteredItems.map((fb) => {
                  const isBusy = Boolean(pendingIds[fb.id]);
                  const draftOrder =
                    orderDrafts[fb.id] ?? (fb.displayOrder !== null ? String(fb.displayOrder) : "");

                  return (
                    <tr
                      key={fb.id}
                      className={`transition-colors ${
                        fb.isPublishedOnWebsite
                          ? "bg-emerald-50/20 hover:bg-emerald-50/40"
                          : "hover:bg-slate-50/60"
                      }`}
                    >
                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <p className="font-semibold text-slate-900 text-xs sm:text-sm">
                          {fb.memberName}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{fb.memberEmail}</p>
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <p className="text-xs font-medium text-slate-700">{fb.category}</p>
                        <div className="flex items-center gap-0.5 mt-1">
                          {[...Array(5)].map((_, i) => (
                            <Star
                              key={i}
                              className={`h-3.5 w-3.5 ${
                                i < fb.rating
                                  ? "text-amber-400 fill-amber-400"
                                  : "text-slate-200"
                              }`}
                            />
                          ))}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top max-w-md">
                        <p className="text-slate-700 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                          {fb.message}
                        </p>
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        {canManage ? (
                          <select
                            value={fb.status}
                            disabled={isBusy}
                            onChange={(e) => handleStatusChange(fb, e.target.value)}
                            aria-label={`Status for ${fb.memberName}`}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border cursor-pointer focus:outline-none ${
                              fb.status === "RESOLVED"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                                : fb.status === "RESPONDED"
                                ? "bg-sky-50 text-sky-700 border-sky-200/80"
                                : "bg-amber-50 text-amber-700 border-amber-200/80"
                            }`}
                          >
                            <option value="SUBMITTED">SUBMITTED</option>
                            <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                            <option value="RESPONDED">RESPONDED</option>
                            <option value="RESOLVED">RESOLVED</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                              fb.status === "RESOLVED"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200/60"
                                : fb.status === "RESPONDED"
                                ? "bg-sky-50 text-sky-700 border border-sky-200/60"
                                : "bg-amber-50 text-amber-700 border border-amber-200/60"
                            }`}
                          >
                            {fb.status}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-slate-500 text-xs whitespace-nowrap">
                        {new Date(fb.createdAt).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          timeZone: "Asia/Kolkata",
                        })}
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          placeholder="Auto"
                          disabled={!canManage || isBusy}
                          value={draftOrder}
                          onChange={(e) =>
                            setOrderDrafts((prev) => ({ ...prev, [fb.id]: e.target.value }))
                          }
                          onBlur={() => handleSaveOrder(fb)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.currentTarget.blur();
                            }
                          }}
                          aria-label={`Display order for ${fb.memberName}`}
                          className="w-16 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 placeholder:text-slate-400 focus:border-[#091329] focus:outline-none disabled:opacity-50"
                        />
                      </td>

                      <td className="px-4 py-3 align-top whitespace-nowrap text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={fb.isPublishedOnWebsite}
                            aria-label={`Toggle public website visibility for ${fb.memberName}`}
                            disabled={!canManage || isBusy}
                            onClick={() => handleToggleWebsite(fb)}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-[#091329]/30 disabled:opacity-50 disabled:cursor-not-allowed ${
                              fb.isPublishedOnWebsite ? "bg-emerald-600" : "bg-slate-200"
                            }`}
                          >
                            <span
                              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                fb.isPublishedOnWebsite ? "translate-x-5" : "translate-x-0"
                              }`}
                            />
                          </button>
                          <span
                            className={`inline-flex items-center gap-1 min-w-[68px] text-xs font-semibold ${
                              fb.isPublishedOnWebsite ? "text-emerald-700" : "text-slate-500"
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
                            ) : fb.isPublishedOnWebsite ? (
                              "Published"
                            ) : (
                              "Hidden"
                            )}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Non-blocking Confirmation Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex items-start gap-3 rounded-lg border px-4 py-3 shadow-lg max-w-sm transition-all ${
            toast.variant === "error"
              ? "bg-red-50 border-red-200 text-red-900"
              : "bg-[#091329] border-[#B08A4A]/60 text-white"
          }`}
        >
          {toast.variant === "error" ? (
            <XCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-wide">{toast.title}</p>
            {toast.detail && (
              <p
                className={`text-xs mt-0.5 ${
                  toast.variant === "error" ? "text-red-700" : "text-slate-200"
                }`}
              >
                {toast.detail}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
