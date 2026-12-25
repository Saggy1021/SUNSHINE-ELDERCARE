"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Star,
  Search,
  Wallet,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  ArrowUpRight,
  UserCheck,
} from "lucide-react";
import type { AdminStaffReviewsLedgerData } from "@/lib/services/staff-reviews";

function fmtDate(val: string | null | undefined): string {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function fmtDateTime(val: string | null | undefined): string {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

function fmtInr(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function StaffReviewsClient({
  initialData,
}: {
  initialData: AdminStaffReviewsLedgerData;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [staffFilter, setStaffFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const staffOptions = useMemo(() => {
    const names = new Set<string>();
    for (const r of initialData.rows) {
      if (r.staffName && r.staffName !== "Unassigned") names.add(r.staffName);
    }
    return Array.from(names).sort();
  }, [initialData.rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialData.rows.filter((row) => {
      if (staffFilter !== "ALL" && row.staffName !== staffFilter) return false;
      const dateKey = row.scheduledStart.slice(0, 10);
      if (fromDate && dateKey < fromDate) return false;
      if (toDate && dateKey > toDate) return false;
      if (!q) return true;
      return (
        row.memberName.toLowerCase().includes(q) ||
        (row.memberId || "").toLowerCase().includes(q) ||
        row.staffName.toLowerCase().includes(q) ||
        row.memberWorkSummary.toLowerCase().includes(q) ||
        (row.staffReviewText || "").toLowerCase().includes(q) ||
        row.visitId.toLowerCase().includes(q)
      );
    });
  }, [initialData.rows, searchQuery, staffFilter, fromDate, toDate]);

  const filteredTotals = useMemo(() => {
    const rated = filteredRows.filter((r) => r.staffRating > 0);
    const avg =
      rated.length > 0
        ? Math.round(
            (rated.reduce((s, r) => s + r.staffRating, 0) / rated.length) * 10
          ) / 10
        : 0;
    const given = filteredRows.reduce((s, r) => s + r.cashGivenToStaff, 0);
    const returned = filteredRows.reduce((s, r) => s + r.cashReturnedByStaff, 0);
    return {
      count: filteredRows.length,
      avg,
      given,
      returned,
      net: given - returned,
    };
  }, [filteredRows]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#B08A4A]/30 bg-amber-50/70 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#8C6D37] mb-2">
            <ClipboardCheck className="h-3.5 w-3.5" /> Visit Accountability Ledger
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
            Staff Reviews &amp; Visit Cashflow
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Per-visit work verification, cash given/returned reconciliation, and assigned staff ratings submitted from the Member App.
          </p>
        </div>

        <Link
          href="/admin/feedback"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors w-fit"
        >
          <span>View Website Member Feedback</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Top Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Staff Reviews Logged</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#091329]">
            {filteredTotals.count}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            All time: {initialData.summary.totalReviews}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Average Staff Rating</span>
            <Star className="h-4 w-4 text-[#B08A4A] fill-[#B08A4A]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#091329]">
            {filteredTotals.avg > 0 ? `${filteredTotals.avg} / 5` : "—"}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Across {filteredRows.filter((r) => r.staffRating > 0).length} rated visits
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Cash Given</span>
            <Wallet className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#091329]">
            {fmtInr(filteredTotals.given)}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Handed to field staff by members
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Cash Returned</span>
            <UserCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {fmtInr(filteredTotals.returned)}
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Net Spend: <strong>{fmtInr(filteredTotals.net)}</strong>
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-xs flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Member Name, MID, Staff Name, Work Summary..."
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#091329] focus:outline-none"
          />
        </div>

        <select
          value={staffFilter}
          onChange={(e) => setStaffFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#091329] focus:outline-none"
        >
          <option value="ALL">All Staff ({staffOptions.length})</option>
          {staffOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2 text-xs text-slate-600">
          <CalendarDays className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="Filter from date"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#091329] focus:outline-none"
          />
          <span>to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="Filter to date"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#091329] focus:outline-none"
          />
          {(searchQuery || staffFilter !== "ALL" || fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setStaffFilter("ALL");
                setFromDate("");
                setToDate("");
              }}
              className="text-xs font-semibold text-[#B08A4A] hover:underline px-2 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Wide Slim-Row Accountability Table */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1250px] text-left text-xs border-collapse">
            <thead className="bg-slate-50/90 border-b border-slate-200 text-slate-500 text-[11px] font-semibold uppercase tracking-wider sticky top-0 z-10">
              <tr>
                <th className="px-4 py-3 whitespace-nowrap">Visit Date &amp; ID</th>
                <th className="px-4 py-3 whitespace-nowrap">Member &amp; MID</th>
                <th className="px-4 py-3 whitespace-nowrap">Assigned Staff</th>
                <th className="px-4 py-3 min-w-[230px]">Work Completed</th>
                <th className="px-4 py-3 whitespace-nowrap text-right">Cash Given</th>
                <th className="px-4 py-3 whitespace-nowrap text-right">Cash Returned</th>
                <th className="px-4 py-3 whitespace-nowrap text-right">Net Spent</th>
                <th className="px-4 py-3 min-w-[220px]">Staff Rating &amp; Review</th>
                <th className="px-4 py-3 whitespace-nowrap">Submitted At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-14 text-center text-slate-500 text-sm">
                    No post-visit staff reviews or cash accountability entries match your filters yet.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.visitId}
                    className="hover:bg-slate-50/80 transition-colors align-top"
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">
                        {fmtDate(row.scheduledStart)}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        {row.visitId.slice(0, 12)}…
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {row.memberUserId ? (
                        <Link
                          href={`/admin/members/${row.memberUserId}`}
                          className="font-semibold text-[#091329] hover:text-[#B08A4A] hover:underline"
                        >
                          {row.memberName}
                        </Link>
                      ) : (
                        <span className="font-semibold text-slate-800">{row.memberName}</span>
                      )}
                      <div className="text-[11px] font-mono text-[#B08A4A] mt-0.5">
                        {row.memberId || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{row.staffName}</div>
                      {row.staffEmployeeId && (
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {row.staffEmployeeId}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 leading-relaxed max-w-xs">
                      <div>{row.memberWorkSummary}</div>
                      {row.memberCashNote && (
                        <div className="text-[11px] text-slate-400 mt-1">
                          Note: {row.memberCashNote}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right font-mono font-semibold text-slate-900">
                      {fmtInr(row.cashGivenToStaff)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right font-mono font-semibold text-emerald-700">
                      {fmtInr(row.cashReturnedByStaff)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right font-mono font-bold text-[#091329]">
                      {fmtInr(row.netCashBalance)}
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      {row.staffRating > 0 && (
                        <div className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900 mb-1">
                          <Star className="h-3 w-3 fill-[#B08A4A] text-[#B08A4A]" />
                          <span>{row.staffRating}/5</span>
                        </div>
                      )}
                      <div className="text-slate-600 leading-relaxed">
                        {row.staffReviewText || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {fmtDateTime(row.memberReviewedAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
