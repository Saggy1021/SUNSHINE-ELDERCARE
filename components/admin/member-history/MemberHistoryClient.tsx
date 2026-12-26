"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  History,
  Search,
  ArrowUpDown,
  FileText,
  ExternalLink,
  Loader2,
  X,
  IndianRupee,
  CalendarDays,
  Layers,
  ShieldCheck,
} from "lucide-react";
import type {
  MemberHistoryLedgerResponse,
  MemberHistorySearchHit,
  MemberHistoryRow,
} from "@/lib/services/member-history";

interface MemberHistoryClientProps {
  initialDirectory: MemberHistorySearchHit[];
  initialLedger: MemberHistoryLedgerResponse | null;
  initialQueryParam?: string;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function formatINR(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2,
  })}`;
}

export function MemberHistoryClient({
  initialDirectory,
  initialLedger,
  initialQueryParam = "",
}: MemberHistoryClientProps) {
  const router = useRouter();
  const [includeInactive, setIncludeInactive] = useState<boolean>(
    Boolean(initialLedger?.member?.isInactive)
  );
  const [searchInput, setSearchInput] = useState<string>(
    initialLedger?.member?.memberName || initialQueryParam
  );
  const [memberIdInput, setMemberIdInput] = useState<string>(
    initialLedger?.member?.memberId || ""
  );
  const [suggestions, setSuggestions] = useState<MemberHistorySearchHit[]>(
    initialDirectory
  );
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  const [ledger, setLedger] = useState<MemberHistoryLedgerResponse | null>(
    initialLedger
  );
  const [isLoadingLedger, setIsLoadingLedger] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  const searchContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Debounced live autocomplete search
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `/api/admin/member-history/search?q=${encodeURIComponent(
            searchInput.trim()
          )}&includeInactive=${includeInactive ? "true" : "false"}`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const data = await res.json();
          setSuggestions(data.results || []);
        }
      } catch {
        // Ignore aborted search fetches
      } finally {
        setIsSearching(false);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchInput, includeInactive]);

  const loadLedger = async (identifier: string, order: "asc" | "desc" = sortOrder) => {
    const trimmed = identifier.trim();
    if (!trimmed) {
      setError("Please select a member or enter a Member Name / Member ID.");
      return;
    }
    setError(null);
    setIsLoadingLedger(true);
    setShowSuggestions(false);

    try {
      const paramKey = trimmed.startsWith("cm") && trimmed.length >= 20 ? "memberId" : "mid";
      const res = await fetch(
        `/api/admin/member-history?${paramKey}=${encodeURIComponent(
          trimmed
        )}&sort=${order}`
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Member record could not be loaded.");
        setLedger(null);
        return;
      }

      setLedger(data);
      setSearchInput(data.member?.memberName || trimmed);
      setMemberIdInput(data.member?.memberId || "");
      const urlParam = data.member?.memberId
        ? `mid=${encodeURIComponent(data.member.memberId)}`
        : `memberId=${encodeURIComponent(data.member.userId)}`;
      router.replace(`/admin/member-history?${urlParam}`, { scroll: false });
    } catch (err: any) {
      setError(err?.message || "Failed to fetch member history.");
    } finally {
      setIsLoadingLedger(false);
    }
  };

  const handleSelectSuggestion = (hit: MemberHistorySearchHit) => {
    setSearchInput(hit.memberName);
    setMemberIdInput(hit.memberId || "");
    setShowSuggestions(false);
    loadLedger(hit.userId, sortOrder);
  };

  const handleGo = (e: React.FormEvent) => {
    e.preventDefault();
    const directMid = memberIdInput.trim();
    if (directMid) {
      loadLedger(directMid, sortOrder);
      return;
    }
    const q = searchInput.trim().toLowerCase();
    const exactMatch =
      suggestions.find(
        (s) =>
          (s.memberId && s.memberId.toLowerCase() === q) ||
          s.memberName.toLowerCase() === q
      ) || suggestions[0];
    if (exactMatch) {
      handleSelectSuggestion(exactMatch);
    } else {
      loadLedger(searchInput, sortOrder);
    }
  };

  const handleClear = () => {
    setSearchInput("");
    setMemberIdInput("");
    setLedger(null);
    setError(null);
    setStatusFilter("ALL");
    router.replace("/admin/member-history", { scroll: false });
  };

  const handleToggleSort = () => {
    const nextSort: "asc" | "desc" = sortOrder === "asc" ? "desc" : "asc";
    setSortOrder(nextSort);
    if (ledger?.member?.userId) {
      loadLedger(ledger.member.userId, nextSort);
    }
  };

  const displayedRows = useMemo<MemberHistoryRow[]>(() => {
    if (!ledger?.rows) return [];
    return ledger.rows.filter((row) => {
      if (statusFilter === "ACTIVE") return row.status === "Active";
      if (statusFilter === "INACTIVE") return row.status !== "Active";
      return true;
    });
  }, [ledger, statusFilter]);

  const statusBadgeClass = (status: MemberHistoryRow["status"]) => {
    switch (status) {
      case "Active":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "Migrated":
        return "bg-violet-50 text-violet-700 border-violet-200";
      case "Expired":
        return "bg-rose-50 text-rose-700 border-rose-200";
      case "Refunded":
        return "bg-slate-100 text-slate-700 border-slate-300";
      case "Inactive":
        return "bg-slate-100 text-slate-600 border-slate-200";
      default:
        return "bg-amber-50 text-amber-800 border-amber-200";
    }
  };

  const typeBadgeClass = (t: MemberHistoryRow["serviceType"]) => {
    switch (t) {
      case "Core Membership":
        return "bg-indigo-50 text-indigo-800 border-indigo-200/80";
      case "Renewal":
        return "bg-sky-50 text-sky-800 border-sky-200/80";
      case "Plan Migration":
        return "bg-violet-50 text-violet-800 border-violet-200/80";
      case "Add-On / OHA":
        return "bg-amber-50 text-amber-900 border-amber-200/80";
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
            <History className="h-6 w-6 text-[#091329]" />
            Member Service &amp; Billing History
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Chronological ledger of every core membership, renewal, plan migration, and OHA add-on with exact historical amounts paid.
          </p>
        </div>
      </div>

      {/* Search Panel */}
      <form
        onSubmit={handleGo}
        className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Find Member Ledger
          </span>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="rounded border-slate-300 text-[#091329] focus:ring-[#091329]"
            />
            <span>Include Inactive Member</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* Autocomplete Member Name / Search */}
          <div className="md:col-span-6 relative" ref={searchContainerRef}>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Member Name / Search
            </label>
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onFocus={() => setShowSuggestions(true)}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setMemberIdInput("");
                  setShowSuggestions(true);
                }}
                placeholder="Type member name, MID, mobile, or email..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-8 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#091329] focus:outline-none"
              />
              {isSearching && (
                <Loader2 className="h-4 w-4 animate-spin text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
              )}
            </div>

            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute z-30 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-xl max-h-72 overflow-y-auto divide-y divide-slate-100">
                {suggestions.map((hit) => (
                  <button
                    key={hit.userId}
                    type="button"
                    onClick={() => handleSelectSuggestion(hit)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {hit.memberName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {hit.memberId || "NO MID"} · {hit.totalServicesCount} service
                        {hit.totalServicesCount === 1 ? "" : "s"}
                        {hit.custodian ? ` · Custodian: ${hit.custodian.name}` : ""}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        hit.isInactive
                          ? "bg-slate-100 text-slate-600 border-slate-200"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200"
                      }`}
                    >
                      {hit.isInactive ? "Inactive" : "Active"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Direct MID field */}
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Member ID (MID)
            </label>
            <input
              type="text"
              value={memberIdInput}
              onChange={(e) => setMemberIdInput(e.target.value)}
              placeholder="e.g. SECS1051RAHA"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:border-[#091329] focus:outline-none"
            />
          </div>

          {/* Action Buttons */}
          <div className="md:col-span-3 flex items-center gap-2">
            <button
              type="submit"
              disabled={isLoadingLedger}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#091329] hover:bg-[#162850] px-4 py-2 text-sm font-semibold text-white shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {isLoadingLedger ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading
                </>
              ) : (
                "Go"
              )}
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" /> Clear
            </button>
          </div>
        </div>

        {error && (
          <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
      </form>

      {/* Summary Strip + Wide History Table */}
      {ledger && (
        <div className="space-y-4">
          {/* Executive Summary Strip */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href={`/admin/members/${ledger.member.userId}`}
                    className="text-lg font-bold text-[#091329] hover:underline inline-flex items-center gap-1.5"
                  >
                    {ledger.member.memberName}
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                  </Link>
                  <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200">
                    {ledger.member.memberId || "UNASSIGNED"}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                      ledger.member.isInactive
                        ? "bg-slate-100 text-slate-700 border-slate-200"
                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                    }`}
                  >
                    {ledger.member.isInactive ? "Inactive / Past Member" : "Active Member"}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                      ledger.member.custodian
                        ? "bg-amber-50 text-amber-900 border-amber-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-[#B08A4A]" />
                    Custodian: {ledger.member.custodian ? ledger.member.custodian.name : "Unassigned"}
                  </span>
                </div>
                <p className="text-xs text-slate-500 flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
                    Member Since (DOE):{" "}
                    <strong className="text-slate-800">
                      {formatDate(ledger.summary.memberSince)}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>{ledger.member.email}</span>
                  {ledger.member.mobileNumber && (
                    <>
                      <span>·</span>
                      <span>{ledger.member.mobileNumber}</span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2 text-right">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-900">
                    Total Lifetime Paid
                  </span>
                  <span className="font-mono text-lg font-extrabold text-[#091329] inline-flex items-center">
                    <IndianRupee className="h-4 w-4 mr-0.5 text-[#B08A4A]" />
                    {Number(ledger.summary.lifetimeAmountPaid || 0).toLocaleString("en-IN", {
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-right">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Services (Active / Total)
                  </span>
                  <span className="font-mono text-lg font-bold text-slate-900 inline-flex items-center gap-1.5">
                    <Layers className="h-4 w-4 text-slate-500" />
                    {ledger.summary.activeServicesCount} / {ledger.summary.totalServicesCount}
                  </span>
                </div>
              </div>
            </div>

            {/* Filters & Sort */}
            <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
                {(
                  [
                    { id: "ALL", label: `All (${ledger.summary.totalServicesCount})` },
                    { id: "ACTIVE", label: `Active (${ledger.summary.activeServicesCount})` },
                    {
                      id: "INACTIVE",
                      label: `Inactive / Past (${ledger.summary.inactiveServicesCount})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      statusFilter === tab.id
                        ? "bg-[#091329] text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleToggleSort}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <ArrowUpDown className="h-3.5 w-3.5 text-[#B08A4A]" />
                {sortOrder === "asc"
                  ? "Sort: Service Start → Latest"
                  : "Sort: Latest → Oldest"}
              </button>
            </div>
          </div>

          {/* Wide Slim-Row Ledger Table */}
          <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
            <div className="overflow-x-auto max-h-[calc(100vh-300px)] overflow-y-auto">
              <table className="min-w-[1650px] w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-card/95 backdrop-blur-xs z-10 border-b-2 border-primary/15 text-primary text-[11px] font-bold uppercase tracking-wider shadow-2xs">
                  <tr>
                    <th className="px-3.5 py-3 whitespace-nowrap">Service / Plan</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Type</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Status</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Member ID</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Member Name</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Assigned To</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Start Date</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">End Date</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Service Time</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Service Day</th>
                    <th className="px-3.5 py-3 whitespace-nowrap text-right">Amount Paid</th>
                    <th className="px-3.5 py-3 whitespace-nowrap">Payment / Ref</th>
                    <th className="px-3.5 py-3 whitespace-nowrap min-w-[260px]">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {displayedRows.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="px-6 py-12 text-center text-slate-500">
                        No service or billing records match the current filter.
                      </td>
                    </tr>
                  ) : (
                    displayedRows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-3.5 py-2.5 whitespace-nowrap font-semibold text-[#091329]">
                          {row.serviceName}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold border ${typeBadgeClass(
                              row.serviceType
                            )}`}
                          >
                            {row.serviceType}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadgeClass(
                              row.status
                            )}`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap font-mono font-bold text-slate-800">
                          <Link
                            href={`/admin/members/${row.memberUserId}`}
                            className="hover:text-indigo-700 hover:underline"
                          >
                            {row.memberId || "—"}
                          </Link>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap font-medium text-slate-900">
                          <Link
                            href={`/admin/members/${row.memberUserId}`}
                            className="hover:text-indigo-700 hover:underline"
                          >
                            {row.memberName}
                          </Link>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">
                          {row.assignedTo}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">
                          {formatDate(row.startDate)}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">
                          {formatDate(row.endDate)}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">
                          {row.scheduleTime}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-700">
                          {row.scheduleDay}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-right font-mono font-bold text-slate-900">
                          {row.status === "Refunded" ? (
                            <span className="text-slate-500">Refunded</span>
                          ) : row.paymentStatus === "MIGRATED_COVERAGE" ? (
                            <span className="text-violet-700 font-sans font-semibold text-[11px]">
                              ₹0 (Migrated)
                            </span>
                          ) : row.paymentStatus === "SUPERSEDED" ? (
                            <span className="text-slate-400 font-sans font-normal text-[11px]">
                              ₹0 (Superseded)
                            </span>
                          ) : (
                            formatINR(row.amountPaid)
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                          {row.invoiceId ? (
                            <a
                              href={`/api/invoices/${row.invoiceId}/download`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-indigo-700 hover:underline font-semibold"
                            >
                              <FileText className="h-3 w-3" />
                              {row.invoiceRef || "Invoice PDF"}
                            </a>
                          ) : (
                            <span>
                              {row.invoiceRef || row.paymentStatus}
                            </span>
                          )}
                        </td>
                        <td
                          className="px-3.5 py-2.5 whitespace-nowrap max-w-[360px] truncate text-slate-600"
                          title={row.notes}
                        >
                          {row.notes}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
