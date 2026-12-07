"use client";

import React, { useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Edit2,
  History,
  Lock,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  correctDailyAttendanceAction,
  correctLeaveRequestFromPayrollAction,
  getEntryAttendanceDetailAction,
  reviewEntryAttendanceAction,
} from "@/app/actions/payroll";
import { formatINR, formatShortDate } from "./formatters";

interface AttendanceReviewModalProps {
  entry: any;
  canPrepare: boolean;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

type ModalTab = "daily" | "leaves" | "review" | "history";

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatTimeIST(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function formatDateTimeIST(iso: string | Date | null | undefined): string {
  if (!iso) return "-";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

function getDailyStatusBadge(day: any): { label: string; className: string } {
  if (day.hasMissingCheckout) {
    return {
      label: "Present (Missing Check-out)",
      className: "bg-amber-50 text-amber-800 border-amber-300",
    };
  }
  switch (day.status) {
    case "PRESENT":
      return { label: "Present", className: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "ABSENT":
      return { label: "Absent (Marked)", className: "bg-rose-50 text-rose-700 border-rose-200" };
    case "PAID_LEAVE":
      return {
        label: `Paid Leave (${day.leaveCategory || "CASUAL"})`,
        className: "bg-blue-50 text-blue-700 border-blue-200",
      };
    case "UNPAID_LEAVE":
      return { label: "Unpaid Leave (LWP)", className: "bg-rose-50 text-rose-700 border-rose-200" };
    case "PENDING_LEAVE":
      return {
        label: `Pending Leave (${day.leaveCategory || "CASUAL"})`,
        className: "bg-amber-50 text-amber-700 border-amber-200",
      };
    case "HOLIDAY":
      return {
        label: `Holiday${day.holidayName ? `: ${day.holidayName}` : ""}`,
        className: "bg-indigo-50 text-indigo-700 border-indigo-200",
      };
    case "WEEKLY_OFF":
      return { label: "Weekly Off", className: "bg-slate-100 text-slate-600 border-slate-200" };
    case "PRE_TRACKING":
      return { label: "Pre-Tracking (Covered)", className: "bg-slate-50 text-slate-500 border-slate-200" };
    case "UNMARKED":
      return { label: "Unmarked / Unrecorded", className: "bg-amber-50 text-amber-800 border-amber-200" };
    default:
      return { label: "Upcoming", className: "bg-slate-50 text-slate-400 border-slate-200" };
  }
}

export function AttendanceReviewModal({
  entry,
  canPrepare,
  onClose,
  onUpdated,
}: AttendanceReviewModalProps) {
  const [tab, setTab] = useState<ModalTab>("daily");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<any | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Daily correction editor
  const [editDay, setEditDay] = useState<any | null>(null);
  const [targetDateKey, setTargetDateKey] = useState("");
  const [targetStatus, setTargetStatus] = useState<"PRESENT" | "ABSENT" | "PAID_LEAVE" | "UNPAID_LEAVE">("PRESENT");
  const [targetLeaveCat, setTargetLeaveCat] = useState<"CASUAL" | "SICK" | "EARNED">("CASUAL");
  const [checkInTime, setCheckInTime] = useState("09:00");
  const [checkOutTime, setCheckOutTime] = useState("18:00");
  const [correctionReason, setCorrectionReason] = useState("");

  // Leave request correction editor
  const [editLeave, setEditLeave] = useState<any | null>(null);
  const [leaveCatInput, setLeaveCatInput] = useState<"CASUAL" | "SICK" | "EARNED" | "LWP">("CASUAL");
  const [leaveStatusInput, setLeaveStatusInput] = useState<"APPROVED" | "REJECTED" | "CANCELLED">("APPROVED");
  const [leaveStartInput, setLeaveStartInput] = useState("");
  const [leaveEndInput, setLeaveEndInput] = useState("");
  const [leaveReasonInput, setLeaveReasonInput] = useState("");

  // Unmarked absence review
  const [deductDaysInput, setDeductDaysInput] = useState(String(entry.reviewedUnapprovedDeductDays || 0));
  const [reviewNotesInput, setReviewNotesInput] = useState(entry.attendanceReviewNotes || "");

  const loadDetail = async () => {
    setLoading(true);
    try {
      const res = await getEntryAttendanceDetailAction(entry.id);
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setDetail(res.detail);
        setDeductDaysInput(String(res.detail.summary.reviewedUnapprovedDeductDays ?? 0));
        setReviewNotesInput(res.detail.summary.attendanceReviewNotes || "");
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to load attendance details." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDetail();
  }, [entry.id]);

  const canEdit = canPrepare && !entry.isLocked && !entry.isVoided;
  const summary = detail?.summary || {
    calendarDays: entry.calendarDays,
    weeklyOffDays: entry.weeklyOffDays,
    holidayDays: entry.holidayDays,
    presentDays: entry.presentDays,
    preTrackingDays: entry.preTrackingDays || 0,
    paidLeaveDays: entry.paidLeaveDays,
    unpaidLeaveDays: entry.unpaidLeaveDays,
    approvedLeaveDays: (entry.paidLeaveDays || 0) + (entry.unpaidLeaveDays || 0),
    pendingLeaveDays: entry.pendingLeaveDays,
    adminAbsentDays: 0,
    unmarkedDays: entry.unapprovedAbsenceDays,
    unapprovedAbsenceDays: entry.unapprovedAbsenceDays,
    reviewedUnapprovedDeductDays: entry.reviewedUnapprovedDeductDays,
    totalPayableDays: entry.totalPayableDays,
    perDayRate: entry.perDayRate,
    lwpDeduction: entry.lwpDeduction,
    grossSalary: entry.grossSalary,
    totalDeductions: entry.totalDeductions,
    netPay: entry.netPay,
  };

  const openDayEditor = (day: any) => {
    setFeedback(null);
    setEditDay(day);
    setTargetDateKey(day.dateKey);
    if (day.status === "PAID_LEAVE") {
      setTargetStatus("PAID_LEAVE");
      setTargetLeaveCat(
        day.leaveCategory === "SICK" || day.leaveCategory === "EARNED" ? day.leaveCategory : "CASUAL"
      );
    } else if (day.status === "UNPAID_LEAVE") {
      setTargetStatus("UNPAID_LEAVE");
    } else if (day.status === "ABSENT") {
      setTargetStatus("ABSENT");
    } else {
      setTargetStatus("PRESENT");
    }
    setCheckInTime(formatTimeIST(day.checkInTimeISO) || "09:00");
    setCheckOutTime(formatTimeIST(day.checkOutTimeISO) || "18:00");
    setCorrectionReason("");
  };

  const handleSaveDailyCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetDateKey) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await correctDailyAttendanceAction({
        payrollEntryId: entry.id,
        dateKey: targetDateKey,
        status: targetStatus,
        leaveCategory: targetStatus === "PAID_LEAVE" ? targetLeaveCat : targetStatus === "UNPAID_LEAVE" ? "LWP" : undefined,
        checkInTime: targetStatus === "PRESENT" ? checkInTime : undefined,
        checkOutTime: targetStatus === "PRESENT" ? checkOutTime : undefined,
        reason: correctionReason,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setEditDay(null);
        setCorrectionReason("");
        setFeedback({
          type: "ok",
          text: `Attendance updated for ${targetDateKey} and payroll recalculated immediately.`,
        });
        await loadDetail();
        await onUpdated();
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to save attendance correction." });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLeaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLeave) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await correctLeaveRequestFromPayrollAction({
        payrollEntryId: entry.id,
        leaveRequestId: editLeave.id,
        leaveCategory: leaveCatInput,
        status: leaveStatusInput,
        startDate: leaveStartInput,
        endDate: leaveEndInput,
        reason: leaveReasonInput,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setEditLeave(null);
        setLeaveReasonInput("");
        setFeedback({
          type: "ok",
          text: "Leave record corrected and payroll recalculated.",
        });
        await loadDetail();
        await onUpdated();
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to update leave record." });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await reviewEntryAttendanceAction({
        payrollEntryId: entry.id,
        reviewedUnapprovedDeductDays: Number(deductDaysInput) || 0,
        attendanceReviewNotes: reviewNotesInput,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setFeedback({
          type: "ok",
          text: "Unmarked absence deduction review saved and payroll totals updated.",
        });
        await loadDetail();
        await onUpdated();
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to save attendance review." });
    } finally {
      setSaving(false);
    }
  };

  const dailyList = detail?.dailyBreakdown || [];
  const editableDays = dailyList.filter((d: any) => d.status !== "HOLIDAY" && d.status !== "WEEKLY_OFF");

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-white">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-[#091329]">
                Attendance &amp; Leave Management — {entry.employeeName}
              </h3>
              <span className="font-mono text-xs px-2 py-0.5 bg-slate-100 text-slate-700 rounded border border-slate-200">
                {entry.employeeCode}
              </span>
              {entry.isLocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                  <Lock className="h-3 w-3" /> Locked
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {entry.designation} • Period: <strong>{detail?.periodLabel || "Selected Month"}</strong> • Every modification is permanently logged with administrator identity &amp; reason.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {entry.isLocked && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                This payroll entry is approved and locked. Attendance &amp; leave records are shown read-only; void and regenerate the entry under <strong>Prepare &amp; Approve</strong> to make attendance changes.
              </span>
            </div>
          )}

          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
                feedback.type === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-rose-50 border-rose-200 text-rose-800"
              }`}
            >
              <span>{feedback.text}</span>
              <button type="button" onClick={() => setFeedback(null)} className="p-0.5">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Monthly Attendance Summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Monthly Attendance &amp; Payroll Sync Summary
              </span>
              <div className="text-xs text-slate-600 flex flex-wrap gap-3">
                <span>Per-Day Rate: <strong>{formatINR(summary.perDayRate)}</strong></span>
                <span>LWP Deduction: <strong className="text-rose-700">{formatINR(summary.lwpDeduction)}</strong></span>
                <span>Net Payable: <strong className="text-[#091329]">{formatINR(summary.netPay)}</strong></span>
              </div>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2 text-center">
              {[
                ["Calendar Days", summary.calendarDays, "text-[#091329]"],
                ["Weekly Offs", summary.weeklyOffDays, "text-slate-700"],
                ["Holidays", summary.holidayDays, "text-indigo-700"],
                ["Present Days", summary.presentDays + (summary.preTrackingDays > 0 ? ` (+${summary.preTrackingDays} pre)` : ""), "text-emerald-700"],
                ["Paid Leave", summary.paidLeaveDays, "text-blue-700"],
                ["Unpaid Leave", summary.unpaidLeaveDays, "text-rose-700"],
                ["Approved Leave", summary.approvedLeaveDays, "text-slate-800"],
                ["Unmarked Days", `${summary.unmarkedDays}${summary.adminAbsentDays > 0 ? ` (+${summary.adminAbsentDays} abs)` : ""}`, "text-amber-700"],
                ["Payable Days", summary.totalPayableDays, "text-[#091329] font-bold"],
              ].map(([label, val, cls]: any) => (
                <div key={label} className="bg-white border border-slate-200 rounded-lg p-2">
                  <div className="text-[10px] text-slate-500 leading-tight">{label}</div>
                  <div className={`text-sm font-semibold mt-0.5 ${cls}`}>{val}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Sub-navigation tabs */}
          <div className="border-b border-slate-200 flex flex-wrap gap-1">
            {[
              { key: "daily", label: "Date-wise Attendance", icon: <Calendar className="h-3.5 w-3.5" /> },
              {
                key: "leaves",
                label: `Leave Entries (${detail?.leaveRequests?.length || 0})`,
                icon: <CheckCircle2 className="h-3.5 w-3.5" />,
              },
              { key: "review", label: "Unmarked Absence Review", icon: <Clock className="h-3.5 w-3.5" /> },
              {
                key: "history",
                label: `Correction History (${detail?.correctionLogs?.length || 0})`,
                icon: <History className="h-3.5 w-3.5" />,
              },
            ].map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key as ModalTab)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 ${
                  tab === t.key
                    ? "border-[#091329] text-[#091329] bg-slate-50"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <RefreshCw className="h-4 w-4 animate-spin" /> Loading attendance &amp; audit records...
            </div>
          ) : (
            <>
              {/* TAB 1: DATE-WISE ATTENDANCE */}
              {tab === "daily" && (
                <div className="space-y-4">
                  {canEdit && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold text-[#091329]">
                          {editDay
                            ? `Correcting Attendance for ${editDay.dateKey} (${WEEKDAY_NAMES[editDay.weekday]})`
                            : "Select a Date to Mark / Correct Attendance"}
                        </h4>
                        {!editDay && editableDays.length > 0 && (
                          <select
                            value={targetDateKey}
                            onChange={(e) => {
                              const found = editableDays.find((d: any) => d.dateKey === e.target.value);
                              if (found) openDayEditor(found);
                            }}
                            className="border border-slate-300 rounded-lg px-2.5 py-1 text-xs bg-white"
                          >
                            <option value="">-- Quick Pick Date --</option>
                            {editableDays.map((d: any) => (
                              <option key={d.dateKey} value={d.dateKey}>
                                {d.dateKey} ({WEEKDAY_NAMES[d.weekday]}) — {getDailyStatusBadge(d).label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      {editDay && (
                        <form onSubmit={handleSaveDailyCorrection} className="space-y-3 pt-1">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-700 mb-1">Date</label>
                              <input
                                type="text"
                                readOnly
                                value={targetDateKey}
                                className="w-full border border-slate-200 bg-slate-100 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                New Attendance Status *
                              </label>
                              <select
                                value={targetStatus}
                                onChange={(e) => setTargetStatus(e.target.value as any)}
                                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                              >
                                <option value="PRESENT">Mark as Present</option>
                                <option value="ABSENT">Mark as Absent (LWP)</option>
                                <option value="PAID_LEAVE">Mark as Paid Leave</option>
                                <option value="UNPAID_LEAVE">Mark as Unpaid Leave (LWP)</option>
                              </select>
                            </div>
                            {targetStatus === "PAID_LEAVE" && (
                              <div>
                                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                  Paid Leave Category *
                                </label>
                                <select
                                  value={targetLeaveCat}
                                  onChange={(e) => setTargetLeaveCat(e.target.value as any)}
                                  className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                                >
                                  <option value="CASUAL">Casual Leave (CL)</option>
                                  <option value="SICK">Sick Leave (SL)</option>
                                  <option value="EARNED">Earned Leave (EL)</option>
                                </select>
                              </div>
                            )}
                            {targetStatus === "PRESENT" && (
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                    Check-In (IST)
                                  </label>
                                  <input
                                    type="time"
                                    value={checkInTime}
                                    onChange={(e) => setCheckInTime(e.target.value)}
                                    required
                                    className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                                    Check-Out (IST)
                                  </label>
                                  <input
                                    type="time"
                                    value={checkOutTime}
                                    onChange={(e) => setCheckOutTime(e.target.value)}
                                    required
                                    className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              Reason for Correction (Recorded in Audit Trail) *
                            </label>
                            <input
                              type="text"
                              required
                              minLength={3}
                              value={correctionReason}
                              onChange={(e) => setCorrectionReason(e.target.value)}
                              placeholder="e.g. Employee forgot to check out on mobile app / Approved medical leave"
                              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditDay(null)}
                              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={saving || correctionReason.trim().length < 3}
                              className="px-4 py-1.5 text-xs font-semibold bg-[#091329] text-white rounded-lg hover:bg-[#162850] disabled:opacity-50"
                            >
                              {saving ? "Saving..." : "Confirm & Save Correction"}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 uppercase">
                        <tr>
                          <th className="px-3 py-2.5">Date</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5">Shift / Details</th>
                          <th className="px-3 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dailyList.map((day: any) => {
                          const badge = getDailyStatusBadge(day);
                          const isPolicyOff = day.status === "HOLIDAY" || day.status === "WEEKLY_OFF";
                          const inLabel = formatTimeIST(day.checkInTimeISO);
                          const outLabel = formatTimeIST(day.checkOutTimeISO);
                          return (
                            <tr key={day.dateKey} className="hover:bg-slate-50">
                              <td className="px-3 py-2 font-mono text-[#091329]">
                                {formatShortDate(day.dateKey)}{" "}
                                <span className="text-slate-400">({WEEKDAY_NAMES[day.weekday]})</span>
                              </td>
                              <td className="px-3 py-2">
                                <span className={`inline-flex px-2 py-0.5 rounded-full border ${badge.className}`}>
                                  {badge.label}
                                </span>
                                {day.isOverridden && (
                                  <span className="ml-1.5 text-[10px] text-slate-500 font-medium">
                                    [Admin Edited]
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-slate-600">
                                {day.status === "PRESENT" ? (
                                  <span>
                                    {inLabel ? `${inLabel} – ${outLabel || "No check-out"}` : "Present"}
                                    {day.dutyMinutes > 0 ? ` (${Math.floor(day.dutyMinutes / 60)}h ${day.dutyMinutes % 60}m)` : ""}
                                  </span>
                                ) : day.overrideReason ? (
                                  <span className="text-slate-500">{day.overrideReason}</span>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right">
                                {canEdit && !isPolicyOff ? (
                                  <button
                                    type="button"
                                    onClick={() => openDayEditor(day)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100 text-[#091329] font-medium"
                                  >
                                    <Edit2 className="h-3 w-3" /> Edit / Correct
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-400">
                                    {isPolicyOff ? "Policy Off" : "Locked"}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 2: LEAVE ENTRIES */}
              {tab === "leaves" && (
                <div className="space-y-4">
                  {editLeave && canEdit && (
                    <form
                      onSubmit={handleSaveLeaveCorrection}
                      className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
                    >
                      <div className="text-xs font-bold text-[#091329]">
                        Correct Leave Request ({formatShortDate(editLeave.startDate)} – {formatShortDate(editLeave.endDate)})
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div>
                          <label className="block text-[11px] text-slate-600 mb-1">Leave Category</label>
                          <select
                            value={leaveCatInput}
                            onChange={(e) => setLeaveCatInput(e.target.value as any)}
                            className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white"
                          >
                            <option value="CASUAL">Casual (Paid)</option>
                            <option value="SICK">Sick (Paid)</option>
                            <option value="EARNED">Earned (Paid)</option>
                            <option value="LWP">LWP (Unpaid)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-600 mb-1">Decision Status</label>
                          <select
                            value={leaveStatusInput}
                            onChange={(e) => setLeaveStatusInput(e.target.value as any)}
                            className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white"
                          >
                            <option value="APPROVED">Approved</option>
                            <option value="REJECTED">Rejected</option>
                            <option value="CANCELLED">Cancelled</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-600 mb-1">Start Date</label>
                          <input
                            type="date"
                            value={leaveStartInput}
                            onChange={(e) => setLeaveStartInput(e.target.value)}
                            required
                            className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-600 mb-1">End Date</label>
                          <input
                            type="date"
                            value={leaveEndInput}
                            onChange={(e) => setLeaveEndInput(e.target.value)}
                            required
                            className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">
                          Correction Reason (Audit Trail) *
                        </label>
                        <input
                          type="text"
                          required
                          minLength={3}
                          value={leaveReasonInput}
                          onChange={(e) => setLeaveReasonInput(e.target.value)}
                          placeholder="Reason for updating leave category, status, or dates..."
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 text-xs bg-white"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditLeave(null)}
                          className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={saving || leaveReasonInput.trim().length < 3}
                          className="px-4 py-1.5 text-xs font-semibold bg-[#091329] text-white rounded disabled:opacity-50"
                        >
                          {saving ? "Saving..." : "Save Leave Correction"}
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 uppercase">
                        <tr>
                          <th className="px-3 py-2.5">Dates</th>
                          <th className="px-3 py-2.5">Category</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5">Reason / Remarks</th>
                          <th className="px-3 py-2.5 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(detail?.leaveRequests || []).length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                              No leave requests recorded in this period.
                            </td>
                          </tr>
                        ) : (
                          detail.leaveRequests.map((lv: any) => (
                            <tr key={lv.id}>
                              <td className="px-3 py-2 font-mono">
                                {formatShortDate(lv.startDate)} – {formatShortDate(lv.endDate)} ({lv.totalDays}d)
                              </td>
                              <td className="px-3 py-2 font-medium">{lv.leaveCategory}</td>
                              <td className="px-3 py-2">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-full border ${
                                    lv.status === "APPROVED"
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : "bg-amber-50 text-amber-700 border-amber-200"
                                  }`}
                                >
                                  {lv.status}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-slate-600">
                                <div>{lv.reason}</div>
                                {lv.adminRemarks && (
                                  <div className="text-[10px] text-slate-400">{lv.adminRemarks}</div>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right">
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditLeave(lv);
                                      setLeaveCatInput((lv.leaveCategory || "CASUAL").toUpperCase() as any);
                                      setLeaveStatusInput(lv.status === "PENDING" ? "APPROVED" : (lv.status as any));
                                      setLeaveStartInput(lv.startDate);
                                      setLeaveEndInput(lv.endDate);
                                      setLeaveReasonInput("");
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100 text-[#091329] font-medium"
                                  >
                                    <Edit2 className="h-3 w-3" /> Edit Leave
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 3: UNMARKED ABSENCE REVIEW */}
              {tab === "review" && (
                <form onSubmit={handleSaveReview} className="space-y-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <p className="text-xs text-slate-600">
                    Unmarked post-tracking days are never silently deducted as LWP until confirmed by an administrator. You may also mark individual dates as Present, Paid Leave, Unpaid Leave, or Absent under the <strong>Date-wise Attendance</strong> tab.
                  </p>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Confirmed Unapproved / Absent Days to Deduct as LWP ({summary.adminAbsentDays} to{" "}
                      {summary.unapprovedAbsenceDays})
                    </label>
                    <input
                      type="number"
                      min={summary.adminAbsentDays}
                      max={summary.unapprovedAbsenceDays}
                      disabled={!canEdit || saving}
                      value={deductDaysInput}
                      onChange={(e) => setDeductDaysInput(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Review Notes</label>
                    <textarea
                      rows={2}
                      disabled={!canEdit || saving}
                      value={reviewNotesInput}
                      onChange={(e) => setReviewNotesInput(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm bg-white"
                      placeholder="Optional explanation for audit log..."
                    />
                  </div>
                  {canEdit && (
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 text-xs font-semibold bg-[#091329] text-white rounded-lg hover:bg-[#162850] disabled:opacity-50"
                      >
                        {saving ? "Saving..." : "Save Absence Review"}
                      </button>
                    </div>
                  )}
                </form>
              )}

              {/* TAB 4: CORRECTION AUDIT HISTORY */}
              {tab === "history" && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 uppercase">
                      <tr>
                        <th className="px-3 py-2.5">Timestamp (IST)</th>
                        <th className="px-3 py-2.5">Date Corrected</th>
                        <th className="px-3 py-2.5">Change</th>
                        <th className="px-3 py-2.5">Administrator</th>
                        <th className="px-3 py-2.5">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detail?.correctionLogs || []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                            No manual attendance or leave corrections recorded for this employee yet.
                          </td>
                        </tr>
                      ) : (
                        detail.correctionLogs.map((log: any) => (
                          <tr key={log.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                              {formatDateTimeIST(log.createdAt)}
                            </td>
                            <td className="px-3 py-2 font-mono text-[#091329]">
                              {log.dateKey || "-"}
                            </td>
                            <td className="px-3 py-2">
                              <span className="text-slate-500">{log.previousStatus}</span>
                              {" → "}
                              <strong className="text-[#091329]">{log.newStatus}</strong>
                            </td>
                            <td className="px-3 py-2 text-slate-600">{log.adminEmail}</td>
                            <td className="px-3 py-2 text-slate-700">{log.reason}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium border border-slate-300 bg-white rounded-lg hover:bg-slate-100"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
