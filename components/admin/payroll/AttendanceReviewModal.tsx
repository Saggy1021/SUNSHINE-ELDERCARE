"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Edit2,
  History,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import {
  correctDailyAttendanceAction,
  correctLeaveRequestFromPayrollAction,
  getEntryAttendanceDetailAction,
  managePayrollHolidayFromPayrollAction,
  reviewEntryAttendanceAction,
  updateEmployeeWeeklyOffFromPayrollAction,
  updatePayrollEntryPaidDaysAction,
  voidAndRegeneratePaidDaysAction,
} from "@/app/actions/payroll";
import { formatINR, formatShortDate } from "./formatters";

interface AttendanceReviewModalProps {
  entry: any;
  canPrepare: boolean;
  canApprove?: boolean;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

type ModalTab = "review" | "correction" | "leaves" | "history";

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
      return { label: "Pre-Tracking (Unrecorded)", className: "bg-slate-50 text-slate-500 border-slate-200" };
    case "UNMARKED":
      return { label: "Unmarked / Unrecorded", className: "bg-amber-50 text-amber-800 border-amber-200" };
    case "UNTRACKED":
      return { label: "Untracked (Default 0)", className: "bg-slate-50 text-slate-500 border-slate-200" };
    default:
      return { label: "Upcoming", className: "bg-slate-50 text-slate-400 border-slate-200" };
  }
}

export function AttendanceReviewModal({
  entry,
  canPrepare,
  canApprove = false,
  onClose,
  onUpdated,
}: AttendanceReviewModalProps) {
  const [tab, setTab] = useState<ModalTab>("review");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<any | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Paid Days inline editor
  const [showPaidDaysEditor, setShowPaidDaysEditor] = useState(false);
  const [paidDaysInput, setPaidDaysInput] = useState(
    String(entry.paidDays ?? entry.calendarDays ?? 30)
  );
  const [paidDaysReasonInput, setPaidDaysReasonInput] = useState("");

  // Weekly Off inline management
  const [showWeeklyOffEditor, setShowWeeklyOffEditor] = useState(false);
  const [woUseCompanyDefault, setWoUseCompanyDefault] = useState(true);
  const [woDaysInput, setWoDaysInput] = useState<number[]>([0]);
  const [woReasonInput, setWoReasonInput] = useState("");

  // Holiday inline management
  const [showHolidayEditor, setShowHolidayEditor] = useState(false);
  const [holidayIdEdit, setHolidayIdEdit] = useState<string | undefined>(undefined);
  const [holidayDateInput, setHolidayDateInput] = useState("");
  const [holidayNameInput, setHolidayNameInput] = useState("");
  const [holidayPaidInput, setHolidayPaidInput] = useState(true);
  const [holidayReasonInput, setHolidayReasonInput] = useState("");
  const [deleteHolidayId, setDeleteHolidayId] = useState<string | null>(null);
  const [deleteHolidayReason, setDeleteHolidayReason] = useState("");

  // Focused attendance / missed check-in correction editor
  const [targetDateKey, setTargetDateKey] = useState("");
  const [targetStatus, setTargetStatus] = useState<
    "PRESENT" | "ABSENT" | "UNMARKED" | "WEEKLY_OFF" | "HOLIDAY" | "PAID_LEAVE" | "UNPAID_LEAVE"
  >("PRESENT");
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
  const loadSeqRef = useRef(0);
  const inFlightEntryRef = useRef<Map<string, Promise<void>>>(new Map());

  const loadDetail = async () => {
    const existing = inFlightEntryRef.current.get(entry.id);
    if (existing) return existing;

    const seq = ++loadSeqRef.current;
    const req = (async () => {
      setLoading(true);
      try {
        let res = await getEntryAttendanceDetailAction(entry.id);
        if (!res.success && ((res as any).code === "RATE_LIMIT" || /too many requests|rate limit/i.test(res.error || ""))) {
          await new Promise((r) => setTimeout(r, 500));
          res = await getEntryAttendanceDetailAction(entry.id);
        }
        if (seq !== loadSeqRef.current) return;
        if (!res.success) {
          setFeedback({ type: "err", text: res.error });
        } else {
          setDetail(res.detail);
          setPaidDaysInput(
            String(res.detail.summary.paidDays ?? res.detail.summary.calendarDays ?? 30)
          );
          setDeductDaysInput(String(res.detail.summary.reviewedUnapprovedDeductDays ?? 0));
          setReviewNotesInput(res.detail.summary.attendanceReviewNotes || "");
          setWoUseCompanyDefault(!res.detail.hasWeeklyOffOverride);
          setWoDaysInput(res.detail.employeeWeeklyOffDays || res.detail.companyWeeklyOffDays || [0]);
        }
      } catch (err: any) {
        if (seq === loadSeqRef.current) {
          setFeedback({ type: "err", text: err?.message || "Failed to load attendance details." });
        }
      } finally {
        inFlightEntryRef.current.delete(entry.id);
        if (seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    })();

    inFlightEntryRef.current.set(entry.id, req);
    return req;
  };

  useEffect(() => {
    void loadDetail();
  }, [entry.id]);

  const isLocked = detail ? Boolean(detail.isLocked) : Boolean(entry.isLocked);
  const isVoided = detail ? Boolean(detail.isVoided) : Boolean(entry.isVoided);
  const canEdit = canPrepare && !isLocked && !isVoided;
  const canEditPaidDays = !isVoided && (isLocked ? Boolean(canApprove) : canPrepare);
  const summary = detail?.summary || {
    calendarDays: entry.calendarDays,
    paidDays: entry.paidDays ?? entry.calendarDays,
    paidDaysManualOverride: Boolean(entry.paidDaysManualOverride),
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
    attendanceReviewed: Boolean(entry.attendanceReviewed),
    totalPayableDays: entry.totalPayableDays,
    perDayRate: entry.perDayRate,
    lwpDeduction: entry.lwpDeduction,
    grossSalary: entry.grossSalary,
    totalDeductions: entry.totalDeductions,
    netPay: entry.netPay,
  };

  const monthKeyPrefix = detail?.monthKey || "";
  const dailyList = detail?.dailyBreakdown || [];
  const editableDays = dailyList;
  const exceptionOrRecordedDays = dailyList.filter(
    (d: any) =>
      d.status === "PRESENT" ||
      d.status === "ABSENT" ||
      d.status === "UNMARKED" ||
      d.status === "PAID_LEAVE" ||
      d.status === "UNPAID_LEAVE" ||
      d.status === "PENDING_LEAVE" ||
      d.isOverridden ||
      d.hasMissingCheckout
  );

  const selectDateForCorrection = (day: any) => {
    setFeedback(null);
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
    } else if (day.status === "UNMARKED") {
      setTargetStatus("UNMARKED");
    } else if (day.status === "WEEKLY_OFF") {
      setTargetStatus("WEEKLY_OFF");
    } else if (day.status === "HOLIDAY") {
      setTargetStatus("HOLIDAY");
    } else {
      setTargetStatus("PRESENT");
    }
    setCheckInTime(formatTimeIST(day.checkInTimeISO) || "09:00");
    setCheckOutTime(formatTimeIST(day.checkOutTimeISO) || "18:00");
    setCorrectionReason("");
    setTab("correction");
  };

  const handleSavePaidDays = async (e: React.FormEvent, resetToDefault = false) => {
    e.preventDefault();
    const maxDays = Number(summary.calendarDays || 31);
    const parsed = Number(paidDaysInput);
    if (!resetToDefault) {
      if (paidDaysInput.trim() === "" || !Number.isFinite(parsed)) {
        setFeedback({ type: "err", text: "Paid Days must be a valid numeric value." });
        return;
      }
      if (parsed < 0) {
        setFeedback({ type: "err", text: "Paid Days cannot be negative." });
        return;
      }
      if (parsed > maxDays) {
        setFeedback({
          type: "err",
          text: `Paid Days (${parsed}) cannot exceed ${maxDays} calendar days for this payroll month.`,
        });
        return;
      }
    }
    if (paidDaysReasonInput.trim().length < 3) {
      setFeedback({
        type: "err",
        text: "Please enter a reason (at least 3 characters) for the audit trail.",
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      if (isLocked) {
        const res = await voidAndRegeneratePaidDaysAction({
          payrollEntryId: entry.id,
          paidDays: resetToDefault ? maxDays : parsed,
          reason: paidDaysReasonInput.trim(),
          resetToDefault,
        });
        if (!res.success) {
          setFeedback({ type: "err", text: res.error });
        } else {
          setShowPaidDaysEditor(false);
          setPaidDaysReasonInput("");
          setFeedback({
            type: "ok",
            text: `Controlled void & regenerate complete (Rev ${res.revision}, Paid Days: ${res.paidDays}). Audit history preserved.`,
          });
          await onUpdated();
        }
      } else {
        const res = await updatePayrollEntryPaidDaysAction({
          payrollEntryId: entry.id,
          paidDays: resetToDefault ? maxDays : parsed,
          reason: paidDaysReasonInput.trim(),
          resetToDefault,
        });
        if (!res.success) {
          setFeedback({ type: "err", text: res.error });
        } else {
          setShowPaidDaysEditor(false);
          setPaidDaysReasonInput("");
          setFeedback({
            type: "ok",
            text: resetToDefault
              ? `Paid Days reset to month default (${maxDays}) and payroll recalculated.`
              : `Paid Days updated to ${res.paidDays} (saved in audit log) and payroll recalculated.`,
          });
          await loadDetail();
          await onUpdated();
        }
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to update Paid Days." });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveWeeklyOff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await updateEmployeeWeeklyOffFromPayrollAction({
        payrollEntryId: entry.id,
        useCompanyDefault: woUseCompanyDefault,
        weeklyOffDays: woUseCompanyDefault ? undefined : woDaysInput,
        reason: woReasonInput,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setShowWeeklyOffEditor(false);
        setWoReasonInput("");
        setFeedback({
          type: "ok",
          text: "Weekly Off schedule updated in audit log and employee payroll recalculated.",
        });
        await loadDetail();
        await onUpdated();
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to update Weekly Off schedule." });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await managePayrollHolidayFromPayrollAction({
        payrollEntryId: entry.id,
        mode: "UPSERT",
        holidayId: holidayIdEdit,
        dateKey: holidayDateInput,
        name: holidayNameInput,
        isPaid: holidayPaidInput,
        reason: holidayReasonInput,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setHolidayIdEdit(undefined);
        setHolidayDateInput("");
        setHolidayNameInput("");
        setHolidayReasonInput("");
        setFeedback({
          type: "ok",
          text: "Holiday entry saved in audit trail and monthly payroll recalculated.",
        });
        await loadDetail();
        await onUpdated();
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to save holiday." });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHoliday = async (holiday: any) => {
    if (deleteHolidayReason.trim().length < 3) {
      setFeedback({ type: "err", text: "Please enter a reason (min 3 characters) to remove a holiday." });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await managePayrollHolidayFromPayrollAction({
        payrollEntryId: entry.id,
        mode: "DELETE",
        holidayId: holiday.id,
        dateKey: holiday.dateKey,
        reason: deleteHolidayReason,
      });
      if (!res.success) {
        setFeedback({ type: "err", text: res.error });
      } else {
        setDeleteHolidayId(null);
        setDeleteHolidayReason("");
        setFeedback({
          type: "ok",
          text: `Holiday on ${holiday.dateKey} removed and monthly payroll recalculated.`,
        });
        await loadDetail();
        await onUpdated();
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Failed to remove holiday." });
    } finally {
      setSaving(false);
    }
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
          text: "Attendance review saved and net payable recalculated.",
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

  const unrecordedCount = (summary.unmarkedDays || 0) + (summary.preTrackingDays || 0);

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
              {isLocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                  <Lock className="h-3 w-3" /> Locked
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {entry.designation} • Period: <strong>{detail?.periodLabel || "Selected Month"}</strong> • All manual edits require a reason and are permanently logged in the audit trail.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {isLocked && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  This payroll entry is approved and locked. {canApprove ? "You can edit Paid Days via controlled void & regenerate below (preserving audit history)." : "Void and regenerate the entry under Prepare & Approve to modify Paid Days or attendance."}
                </span>
              </div>
              {canApprove && !isVoided && (
                <button
                  type="button"
                  onClick={() => {
                    setShowPaidDaysEditor(true);
                    setShowWeeklyOffEditor(false);
                    setShowHolidayEditor(false);
                    setPaidDaysInput(String(summary.paidDays ?? summary.calendarDays ?? 30));
                  }}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#091329] text-white rounded hover:bg-[#162850]"
                >
                  Edit Paid Days (Void &amp; Regenerate)
                </button>
              )}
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

          {/* Monthly Attendance Summary + Direct Weekly Off & Holiday Edit Controls */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Monthly Attendance &amp; Payroll Sync Summary
              </span>
              <div className="text-xs text-slate-600 flex flex-wrap gap-3">
                <span>Per-Day Rate: <strong>{formatINR(summary.perDayRate)}</strong></span>
                <span>LWP / Hold Deduction: <strong className="text-rose-700">{formatINR(summary.lwpDeduction)}</strong></span>
                <span>Net Payable: <strong className="text-[#091329]">{formatINR(summary.netPay)}</strong></span>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2 text-center">
              {/* Paid Days Card (Renamed from Calendar Days) with Direct Edit Control */}
              <div className="bg-white border border-[#091329]/25 rounded-lg p-2 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] font-semibold text-slate-600 leading-tight">Paid Days</div>
                  <div className="text-sm font-bold mt-0.5 text-[#091329]">{summary.paidDays}</div>
                  {summary.paidDaysManualOverride && (
                    <div className="text-[9px] text-amber-700 font-medium">
                      Edited (of {summary.calendarDays}d)
                    </div>
                  )}
                </div>
                {canEditPaidDays && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowPaidDaysEditor((v) => !v);
                      setShowWeeklyOffEditor(false);
                      setShowHolidayEditor(false);
                      setPaidDaysInput(String(summary.paidDays ?? summary.calendarDays ?? 30));
                    }}
                    className="mt-1 inline-flex items-center justify-center gap-0.5 text-[10px] font-semibold text-[#091329] hover:underline"
                  >
                    <Edit2 className="h-2.5 w-2.5" /> {isLocked ? "Void & Edit" : "Edit"}
                  </button>
                )}
              </div>

              {/* Weekly Off Card with Direct Edit / Manage */}
              <div className="bg-white border border-slate-200 rounded-lg p-2 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] text-slate-500 leading-tight">Weekly Offs</div>
                  <div className="text-sm font-semibold mt-0.5 text-slate-700">{summary.weeklyOffDays}</div>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowWeeklyOffEditor((v) => !v);
                      setShowHolidayEditor(false);
                      setShowPaidDaysEditor(false);
                    }}
                    className="mt-1 inline-flex items-center justify-center gap-0.5 text-[10px] font-semibold text-[#091329] hover:underline"
                  >
                    <Edit2 className="h-2.5 w-2.5" /> Edit / Manage
                  </button>
                )}
              </div>

              {/* Holidays Card with Direct Edit / Manage */}
              <div className="bg-white border border-slate-200 rounded-lg p-2 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] text-slate-500 leading-tight">Holidays</div>
                  <div className="text-sm font-semibold mt-0.5 text-indigo-700">{summary.holidayDays}</div>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHolidayEditor((v) => !v);
                      setShowWeeklyOffEditor(false);
                      setShowPaidDaysEditor(false);
                      if (!holidayDateInput && monthKeyPrefix) {
                        setHolidayDateInput(`${monthKeyPrefix}-01`);
                      }
                    }}
                    className="mt-1 inline-flex items-center justify-center gap-0.5 text-[10px] font-semibold text-indigo-700 hover:underline"
                  >
                    <Edit2 className="h-2.5 w-2.5" /> Edit / Manage
                  </button>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-2">
                <div className="text-[10px] text-slate-500 leading-tight">Present Days</div>
                <div className="text-sm font-semibold mt-0.5 text-emerald-700">{summary.presentDays}</div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-2">
                <div className="text-[10px] text-slate-500 leading-tight">Paid Leave</div>
                <div className="text-sm font-semibold mt-0.5 text-blue-700">{summary.paidLeaveDays}</div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-2">
                <div className="text-[10px] text-slate-500 leading-tight">Unpaid Leave</div>
                <div className="text-sm font-semibold mt-0.5 text-rose-700">{summary.unpaidLeaveDays}</div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-2">
                <div className="text-[10px] text-slate-500 leading-tight">Approved Leave</div>
                <div className="text-sm font-semibold mt-0.5 text-slate-800">{summary.approvedLeaveDays}</div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-2">
                <div className="text-[10px] text-slate-500 leading-tight">Unmarked Days</div>
                <div className="text-sm font-semibold mt-0.5 text-amber-700">
                  {unrecordedCount}
                  {summary.adminAbsentDays > 0 ? ` (+${summary.adminAbsentDays} abs)` : ""}
                </div>
              </div>

              <div className="bg-white border border-[#091329]/20 rounded-lg p-2">
                <div className="text-[10px] text-slate-500 leading-tight">Att. Payable</div>
                <div className="text-sm font-bold mt-0.5 text-[#091329]">{summary.totalPayableDays}</div>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span>
                Paid Days ({summary.paidDays} of {summary.calendarDays} month days) is an editable attendance/payroll field kept separate from Present Days ({summary.presentDays}d), Weekly Offs ({summary.weeklyOffDays}d), Holidays ({summary.holidayDays}d), and Leave balances. Editing Paid Days preserves fixed monthly salary unless separate authorised LWP deductions apply.
              </span>
            </div>

            {/* Inline Paid Days Edit Panel */}
            {showPaidDaysEditor && canEditPaidDays && (
              <form
                onSubmit={(e) => handleSavePaidDays(e, false)}
                className="bg-white border border-[#091329]/30 rounded-xl p-4 space-y-3 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#091329]">
                    {isLocked
                      ? `Edit Paid Days (Controlled Void & Regenerate) — ${entry.employeeName}`
                      : `Edit Paid Days — ${entry.employeeName} (${detail?.periodLabel || "Selected Month"})`}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowPaidDaysEditor(false)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Close
                  </button>
                </div>
                <p className="text-[11px] text-slate-600">
                  Month Calendar Days: <strong>{summary.calendarDays}</strong>. Entered Paid Days must be between{" "}
                  <strong>0</strong> and <strong>{summary.calendarDays}</strong>. This value is preserved even if attendance is refreshed later.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Paid Days (0 – {summary.calendarDays}) *
                    </label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      max={summary.calendarDays}
                      required
                      value={paidDaysInput}
                      onChange={(e) => setPaidDaysInput(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-semibold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Reason for Paid Days Change (Audit Trail) *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={paidDaysReasonInput}
                      onChange={(e) => setPaidDaysReasonInput(e.target.value)}
                      placeholder="e.g. Joined mid-month / Approved 28 paid days for December"
                      className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap justify-between items-center gap-2 pt-1">
                  {summary.paidDaysManualOverride ? (
                    <button
                      type="button"
                      disabled={saving || paidDaysReasonInput.trim().length < 3}
                      onClick={(e) => handleSavePaidDays(e as any, true)}
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 disabled:opacity-50"
                    >
                      Reset to Month Default ({summary.calendarDays})
                    </button>
                  ) : (
                    <span />
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPaidDaysEditor(false)}
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving || paidDaysReasonInput.trim().length < 3}
                      className="px-4 py-1.5 text-xs font-semibold bg-[#091329] text-white rounded-lg hover:bg-[#162850] disabled:opacity-50"
                    >
                      {saving
                        ? "Processing..."
                        : isLocked
                        ? "Void, Regenerate & Save Paid Days"
                        : "Save Paid Days & Recalculate"}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Inline Weekly Off Edit / Manage Panel */}
            {showWeeklyOffEditor && canEdit && (
              <form
                onSubmit={handleSaveWeeklyOff}
                className="bg-white border border-slate-300 rounded-xl p-4 space-y-3 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#091329]">
                    Edit / Manage Weekly Off Schedule — {entry.employeeName}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowWeeklyOffEditor(false)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Close
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={woUseCompanyDefault}
                    onChange={(e) => setWoUseCompanyDefault(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Use Company Policy Default (
                  {(detail?.companyWeeklyOffDays || [0]).map((d: number) => WEEKDAY_NAMES[d]).join(", ") || "None"})
                </label>

                {!woUseCompanyDefault && (
                  <div className="flex flex-wrap gap-2">
                    {WEEKDAY_NAMES.map((dayLabel, idx) => {
                      const active = woDaysInput.includes(idx);
                      return (
                        <button
                          key={dayLabel}
                          type="button"
                          onClick={() =>
                            setWoDaysInput((prev) =>
                              prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx].sort((a, b) => a - b)
                            )
                          }
                          className={`px-3 py-1 rounded-lg border text-xs font-medium ${
                            active
                              ? "bg-[#091329] text-white border-[#091329]"
                              : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                          }`}
                        >
                          {dayLabel}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Reason for Weekly Off Change (Audit Trail) *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={woReasonInput}
                    onChange={(e) => setWoReasonInput(e.target.value)}
                    placeholder="e.g. Shift roster changed to Tuesday off / Approved rotational week off"
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowWeeklyOffEditor(false)}
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || woReasonInput.trim().length < 3}
                    className="px-4 py-1.5 text-xs font-semibold bg-[#091329] text-white rounded-lg hover:bg-[#162850] disabled:opacity-50"
                  >
                    {saving ? "Saving..." : "Save Weekly Offs & Recalculate"}
                  </button>
                </div>
              </form>
            )}

            {/* Inline Holiday Edit / Manage Panel */}
            {showHolidayEditor && canEdit && (
              <div className="bg-white border border-indigo-200 rounded-xl p-4 space-y-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#091329]">
                    Edit / Manage Holidays — {detail?.periodLabel || "Selected Month"}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowHolidayEditor(false)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Close
                  </button>
                </div>

                {(detail?.holidaysInPeriod || []).length > 0 && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 uppercase">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Holiday Name</th>
                          <th className="px-3 py-2">Paid</th>
                          <th className="px-3 py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.holidaysInPeriod.map((h: any) => (
                          <React.Fragment key={h.id}>
                            <tr>
                              <td className="px-3 py-2 font-mono">{h.dateKey}</td>
                              <td className="px-3 py-2 font-medium">{h.name}</td>
                              <td className="px-3 py-2">{h.isPaid ? "Yes (Company Holiday)" : "No"}</td>
                              <td className="px-3 py-2 text-right space-x-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHolidayIdEdit(h.id);
                                    setHolidayDateInput(h.dateKey);
                                    setHolidayNameInput(h.name);
                                    setHolidayPaidInput(Boolean(h.isPaid));
                                    setHolidayReasonInput("");
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 rounded hover:bg-slate-100"
                                >
                                  <Edit2 className="h-3 w-3" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteHolidayId(h.id);
                                    setDeleteHolidayReason("");
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 border border-rose-200 text-rose-700 rounded hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3 w-3" /> Remove
                                </button>
                              </td>
                            </tr>
                            {deleteHolidayId === h.id && (
                              <tr className="bg-rose-50/70">
                                <td colSpan={4} className="px-3 py-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="text"
                                      value={deleteHolidayReason}
                                      onChange={(e) => setDeleteHolidayReason(e.target.value)}
                                      placeholder="Mandatory reason to remove holiday..."
                                      className="flex-1 min-w-[200px] border border-rose-300 rounded px-2.5 py-1 text-xs bg-white"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteHoliday(h)}
                                      disabled={saving || deleteHolidayReason.trim().length < 3}
                                      className="px-3 py-1 bg-rose-700 text-white rounded text-xs font-semibold disabled:opacity-50"
                                    >
                                      Confirm Remove
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteHolidayId(null)}
                                      className="px-2.5 py-1 border border-slate-300 bg-white rounded text-xs"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <form onSubmit={handleSaveHoliday} className="space-y-2.5 pt-1 border-t border-slate-100">
                  <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                    <Plus className="h-3.5 w-3.5" />
                    {holidayIdEdit ? `Update Holiday (${holidayDateInput})` : "Add / Update Holiday in Selected Month"}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Holiday Date *</label>
                      <input
                        type="date"
                        required
                        min={monthKeyPrefix ? `${monthKeyPrefix}-01` : undefined}
                        max={
                          monthKeyPrefix
                            ? `${monthKeyPrefix}-${String(summary.calendarDays || 31).padStart(2, "0")}`
                            : undefined
                        }
                        value={holidayDateInput}
                        onChange={(e) => setHolidayDateInput(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Holiday Name *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={holidayNameInput}
                        onChange={(e) => setHolidayNameInput(e.target.value)}
                        placeholder="e.g. Christmas Day"
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
                      />
                    </div>
                    <div className="flex items-end pb-1.5">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={holidayPaidInput}
                          onChange={(e) => setHolidayPaidInput(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        Company Declared Holiday (0 present / 0 payable attendance)
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">
                      Reason for Holiday Change (Audit Trail) *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={holidayReasonInput}
                      onChange={(e) => setHolidayReasonInput(e.target.value)}
                      placeholder="e.g. Declared Gazetted Holiday per HR circular"
                      className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    {holidayIdEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setHolidayIdEdit(undefined);
                          setHolidayNameInput("");
                          setHolidayReasonInput("");
                        }}
                        className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={saving || holidayReasonInput.trim().length < 3}
                      className="px-4 py-1.5 text-xs font-semibold bg-[#091329] text-white rounded-lg hover:bg-[#162850] disabled:opacity-50"
                    >
                      {saving ? "Saving..." : holidayIdEdit ? "Update Holiday" : "Save Holiday & Recalculate"}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Sub-navigation tabs */}
          <div className="border-b border-slate-200 flex flex-wrap gap-1">
            {[
              { key: "review", label: "Attendance & Unmarked Review", icon: <Clock className="h-3.5 w-3.5" /> },
              { key: "correction", label: "Missed Check-In / Correction", icon: <Edit2 className="h-3.5 w-3.5" /> },
              {
                key: "leaves",
                label: `Leave Entries (${detail?.leaveRequests?.length || 0})`,
                icon: <CheckCircle2 className="h-3.5 w-3.5" />,
              },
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
              {/* TAB 1: ATTENDANCE & UNMARKED REVIEW */}
              {tab === "review" && (
                <div className="space-y-4">
                  <form onSubmit={handleSaveReview} className="space-y-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
                    <div className="text-xs text-slate-600 space-y-1">
                      <p>
                        By default, unmarked/unrecorded days, weekly offs, and holidays count as <strong>0 present days</strong> and <strong>0 payable attendance days</strong> until recorded or reviewed.
                      </p>
                      <p>
                        If an employee forgot to punch in or needs a leave adjustment, use{" "}
                        <button
                          type="button"
                          onClick={() => setTab("correction")}
                          className="font-semibold text-[#091329] underline"
                        >
                          Missed Check-In / Correction
                        </button>{" "}
                        or{" "}
                        <button
                          type="button"
                          onClick={() => setTab("leaves")}
                          className="font-semibold text-[#091329] underline"
                        >
                          Leave Entries
                        </button>
                        , or confirm reviewed LWP deduction days below.
                      </p>
                    </div>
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
                      <label className="block text-xs font-medium text-slate-700 mb-1">Review Notes / Justification</label>
                      <textarea
                        rows={2}
                        disabled={!canEdit || saving}
                        value={reviewNotesInput}
                        onChange={(e) => setReviewNotesInput(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm bg-white"
                        placeholder="Explanation recorded for audit log..."
                      />
                    </div>
                    {canEdit && (
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={saving}
                          className="px-4 py-2 text-xs font-semibold bg-[#091329] text-white rounded-lg hover:bg-[#162850] disabled:opacity-50"
                        >
                          {saving ? "Saving..." : "Confirm Attendance Review & Recalculate"}
                        </button>
                      </div>
                    )}
                  </form>
                </div>
              )}

              {/* TAB 2: MISSED CHECK-IN / ATTENDANCE CORRECTION (NO 31-ROW FULL CALENDAR) */}
              {tab === "correction" && (
                <div className="space-y-4">
                  {canEdit && (
                    <form
                      onSubmit={handleSaveDailyCorrection}
                      className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold text-[#091329]">
                          Correct Attendance / Missed Check-In or Check-Out
                        </h4>
                        <span className="text-[11px] text-slate-500">
                          Only edit dates needing correction — no full-month date marking required.
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            Date to Correct *
                          </label>
                          <select
                            required
                            value={targetDateKey}
                            onChange={(e) => {
                              const found = editableDays.find((d: any) => d.dateKey === e.target.value);
                              if (found) {
                                selectDateForCorrection(found);
                              } else {
                                setTargetDateKey(e.target.value);
                              }
                            }}
                            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                          >
                            <option value="">-- Select Date in {detail?.periodLabel || "Period"} --</option>
                            {editableDays.map((d: any) => (
                              <option key={d.dateKey} value={d.dateKey}>
                                {d.dateKey} ({WEEKDAY_NAMES[d.weekday]}) — {getDailyStatusBadge(d).label}
                              </option>
                            ))}
                          </select>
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
                            <option value="UNMARKED">Mark as Unmarked / Unrecorded</option>
                            <option value="WEEKLY_OFF">Mark as Weekly Off</option>
                            <option value="HOLIDAY">Mark as Holiday</option>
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
                          placeholder="e.g. Employee forgot to check in / Supervisor verified duty shift"
                          className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                        />
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={saving || !targetDateKey || correctionReason.trim().length < 3}
                          className="px-4 py-1.5 text-xs font-semibold bg-[#091329] text-white rounded-lg hover:bg-[#162850] disabled:opacity-50"
                        >
                          {saving ? "Saving..." : "Save Correction & Recalculate"}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Focused list of Recorded Shifts, Missing Check-outs & Manual Corrections only */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase">
                      Recorded Shifts, Leave Days &amp; Manual Corrections ({exceptionOrRecordedDays.length})
                    </div>
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50/60 text-slate-600 uppercase">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Shift / Details</th>
                          <th className="px-3 py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {exceptionOrRecordedDays.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-3 py-5 text-center text-slate-400">
                              No recorded check-ins or manual corrections yet for this period. Select a date above only when correcting a missed check-in or exception.
                            </td>
                          </tr>
                        ) : (
                          exceptionOrRecordedDays.map((day: any) => {
                            const badge = getDailyStatusBadge(day);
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
                                  {canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => selectDateForCorrection(day)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100 text-[#091329] font-medium"
                                    >
                                      <Edit2 className="h-3 w-3" /> Edit
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 3: LEAVE ENTRIES */}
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

              {/* TAB 4: CORRECTION AUDIT HISTORY */}
              {tab === "history" && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 uppercase">
                      <tr>
                        <th className="px-3 py-2.5">Timestamp (IST)</th>
                        <th className="px-3 py-2.5">Item / Date Corrected</th>
                        <th className="px-3 py-2.5">Change</th>
                        <th className="px-3 py-2.5">Administrator</th>
                        <th className="px-3 py-2.5">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(detail?.correctionLogs || []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                            No manual attendance, weekly off, holiday, or leave corrections recorded yet.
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
