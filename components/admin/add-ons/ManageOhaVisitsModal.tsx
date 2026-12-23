"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit2,
  ExternalLink,
  Info,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import {
  adminSaveOhaVisitScheduleAction,
  adminUpdateSingleOhaVisitAction,
} from "@/app/actions/add-ons";
import { formatCalendarDate } from "@/lib/utils/calendar-date";
import type { OhaMonthlyHoursMonitor } from "@/lib/services/add-ons/monthly-hours";
import {
  FORTNIGHTLY_PATTERN_LABELS,
  to24HourTime,
} from "@/lib/services/preferred-schedule";
import RecurringCareScheduleSelector from "@/components/admin/members/RecurringCareScheduleSelector";

export interface ManageOhaSlotRow {
  id?: string | null;
  frequency: "WEEKLY" | "FORTNIGHTLY";
  fortnightPattern: "WEEK_1_3" | "WEEK_2_4";
  weekday: string; // "" for No preference / Not specified, or Monday..Sunday
  visitTime: string; // "HH:MM" 24-hr input value for crisp browser time-picker UX
  durationMinutes: number;
  assignedEmpId: string;
  notes: string;
}

export interface ManageOhaVisitItem {
  id: string;
  scheduledStart: string;
  scheduledEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  status: string;
  assignedEmpId: string | null;
  assignedEmpName: string | null;
  approvedServiceHours: number | null;
  occurrenceType: string;
  isIndividuallyRescheduled: boolean;
  operationalNotes: string | null;
  cancellationReason: string | null;
  addOnScheduleSlotId: string | null;
}

export interface ManageOhaPurchaseSummary {
  id: string;
  purchaseNumber: string;
  memberName: string;
  memberId: string | null;
  addOnNameSnapshot: string;
  addOnSlug?: string;
  durationMonths: number | null;
  status: string;
  paymentStatus: string;
  serviceStartDate: string | null;
  activatedAt: string | null;
  expiresAt: string | null;
  notes: string | null;
  adminRemarks: string | null;
  visitSchedules: Array<{
    id: string;
    frequency?: "WEEKLY" | "FORTNIGHTLY";
    fortnightPattern?: "WEEK_1_3" | "WEEK_2_4" | null;
    weekday: string;
    visitTime: string;
    durationMinutes: number;
    assignedEmpId: string | null;
    assignedEmpName: string | null;
    notes: string | null;
    isActive: boolean;
  }>;
  careVisits: ManageOhaVisitItem[];
  monthlyMonitor: OhaMonthlyHoursMonitor | null;
  usageLogs: Array<{
    id: string;
    hoursDelta: number;
    hoursAfter: number;
    actionType: string;
    reason: string | null;
    employeeName: string | null;
    createdAt: string;
  }>;
}

interface ManageOhaVisitsModalProps {
  purchase: ManageOhaPurchaseSummary;
  employees: Array<{ id: string; employeeId: string; name: string; designation: string }>;
  canScheduleVisit: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

function to24Input(raw: string): string {
  const converted = to24HourTime(raw);
  if (converted) return converted;
  if (/^\d{1,2}:\d{2}$/.test((raw || "").trim())) {
    const [h, m] = raw.trim().split(":");
    return `${h.padStart(2, "0")}:${m}`;
  }
  return "09:00";
}

function formatDateKeyIST(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return y && m && day ? `${y}-${m}-${day}` : "";
}

function formatTimeInputIST(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "09:00";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const hh = parts.find((p) => p.type === "hour")?.value || "09";
  const mm = parts.find((p) => p.type === "minute")?.value || "00";
  return `${hh === "24" ? "00" : hh}:${mm}`;
}

function formatISTTimeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

function formatISTDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function ManageOhaVisitsModal({
  purchase,
  employees,
  canScheduleVisit,
  onClose,
  onSaved,
}: ManageOhaVisitsModalProps) {
  const initialSlots: ManageOhaSlotRow[] =
    purchase.visitSchedules.length > 0
      ? purchase.visitSchedules.map((s) => ({
          id: s.id,
          frequency: s.frequency === "FORTNIGHTLY" ? "FORTNIGHTLY" : "WEEKLY",
          fortnightPattern: s.fortnightPattern === "WEEK_2_4" ? "WEEK_2_4" : "WEEK_1_3",
          weekday: s.weekday,
          visitTime: to24Input(s.visitTime),
          durationMinutes: s.durationMinutes || 60,
          assignedEmpId: s.assignedEmpId || "",
          notes: s.notes || "",
        }))
      : [
          {
            frequency: "WEEKLY",
            fortnightPattern: "WEEK_1_3",
            weekday: "",
            visitTime: "09:00",
            durationMinutes: 60,
            assignedEmpId: "",
            notes: "",
          },
        ];

  const [slots, setSlots] = useState<ManageOhaSlotRow[]>(initialSlots);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmationNeeded, setConfirmationNeeded] = useState<{
    affectedCount: number;
    message: string;
  } | null>(null);

  // Occurrence single-edit state
  const [editingVisitId, setEditingVisitId] = useState<string | null>(null);
  const [occDate, setOccDate] = useState("");
  const [occTime, setOccTime] = useState("09:00");
  const [occDuration, setOccDuration] = useState(60);
  const [occEmpId, setOccEmpId] = useState("");
  const [occStatus, setOccStatus] = useState("SCHEDULED");
  const [occNotes, setOccNotes] = useState("");
  const [occCancelReason, setOccCancelReason] = useState("");
  const [occSaving, setOccSaving] = useState(false);

  const [activeSubTab, setActiveSubTab] = useState<"schedule" | "occurrences" | "logs">("schedule");

  const startKey = formatDateKeyIST(
    purchase.serviceStartDate || purchase.activatedAt || new Date().toISOString()
  );
  const endKey = purchase.expiresAt ? formatDateKeyIST(purchase.expiresAt) : "";

  const upcomingVisits = useMemo(
    () =>
      purchase.careVisits.filter((v) =>
        ["SCHEDULED", "CONFIRMED", "IN_PROGRESS", "WAITLISTED"].includes(v.status)
      ),
    [purchase.careVisits]
  );

  const handleSaveRecurring = async (confirmFutureVisitUpdates: boolean) => {
    const activeConfiguredSlots = slots.filter((s) => Boolean(s.weekday.trim()));

    if (activeConfiguredSlots.length === 0 && purchase.visitSchedules.length === 0) {
      setErrorMsg(
        "Please select a Preferred Visit Day (Monday–Sunday) to generate recurring visits, or close if scheduling is deferred."
      );
      return;
    }

    for (const s of activeConfiguredSlots) {
      if (!s.visitTime) {
        setErrorMsg("Preferred Visit Time (IST) is required when a Preferred Visit Day is selected.");
        return;
      }
    }

    setSaving(true);
    setErrorMsg(null);
    const res = await adminSaveOhaVisitScheduleAction({
      purchaseId: purchase.id,
      slots: activeConfiguredSlots.map((s) => ({
        id: s.id || undefined,
        frequency: s.frequency,
        fortnightPattern: s.frequency === "FORTNIGHTLY" ? s.fortnightPattern : null,
        weekday: s.weekday,
        visitTime: s.visitTime,
        durationMinutes: Number(s.durationMinutes) || 60,
        assignedEmpId: s.assignedEmpId || null,
        notes: s.notes || null,
      })),
      confirmFutureVisitUpdates,
    });
    setSaving(false);

    if (!res.success) {
      if ((res as any).requiresConfirmation) {
        setConfirmationNeeded({
          affectedCount: (res as any).affectedFutureCount || 0,
          message:
            res.error ||
            "Future scheduled visits will be regenerated while keeping completed visits intact.",
        });
        return;
      }
      setErrorMsg(res.error || "Failed to save OHA Preferred Care Visit Schedule.");
      return;
    }

    setConfirmationNeeded(null);
    onSaved(
      activeConfiguredSlots.length === 0
        ? `Cleared future uncompleted recurring schedule for ${purchase.purchaseNumber} while preserving completed records.`
        : `Saved Preferred Care Visit Schedule for ${purchase.purchaseNumber} (${(res as any).createdCount || 0} created, ${(res as any).updatedCount || 0} updated).`
    );
  };

  const openOccurrenceEditor = (v: ManageOhaVisitItem) => {
    const startMs = new Date(v.scheduledStart).getTime();
    const endMs = new Date(v.scheduledEnd).getTime();
    const mins = endMs > startMs ? Math.round((endMs - startMs) / 60_000) : 60;
    setEditingVisitId(v.id);
    setOccDate(formatDateKeyIST(v.scheduledStart));
    setOccTime(formatTimeInputIST(v.scheduledStart));
    setOccDuration(mins);
    setOccEmpId(v.assignedEmpId || "");
    setOccStatus(v.status);
    setOccNotes(v.operationalNotes || "");
    setOccCancelReason(v.cancellationReason || "");
    setErrorMsg(null);
  };

  const handleSaveOccurrence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVisitId) return;
    setOccSaving(true);
    setErrorMsg(null);
    const res = await adminUpdateSingleOhaVisitAction({
      visitId: editingVisitId,
      dateKey: occDate,
      startTime: occTime,
      durationMinutes: Number(occDuration) || 60,
      assignedEmpId: occEmpId || null,
      status: occStatus,
      notes: occNotes,
      cancellationReason: occStatus === "CANCELLED" ? occCancelReason : null,
    });
    setOccSaving(false);
    if (!res.success) {
      setErrorMsg(res.error || "Failed to update care visit occurrence.");
      return;
    }
    setEditingVisitId(null);
    onSaved(`Updated OHA visit occurrence on ${formatCalendarDate(occDate)}.`);
  };

  const monitor = purchase.monthlyMonitor;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-4xl w-full border border-slate-200 shadow-2xl overflow-hidden my-6 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-[#091329] text-white flex items-center justify-between gap-4 shrink-0">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-[#B08A4A]" />
              Manage Visits — {purchase.addOnNameSnapshot}
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              {purchase.memberName}
              {purchase.memberId ? ` (${purchase.memberId})` : ""} · Purchase{" "}
              <span className="font-mono text-[#F5D07B]">{purchase.purchaseNumber}</span>
              {" · "}
              {startKey ? formatCalendarDate(startKey) : "—"} to{" "}
              {endKey ? formatCalendarDate(endKey) : "—"}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/admin/schedule"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[#F5D07B] transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Visit Schedule Calendar
            </Link>
            <button
              onClick={onClose}
              className="text-slate-300 hover:text-white p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              aria-label="Close modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 font-medium flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Monthly OHA Hours Monitor */}
          {monitor && monitor.isOhaSeries && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#B08A4A]" />
                  <h4 className="font-bold text-[#091329] text-xs uppercase tracking-wider">
                    Monthly OHA Hours Monitor
                  </h4>
                </div>
                {monitor.currentPeriod && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#091329] text-white text-[11px] font-semibold">
                    Current Cycle ({monitor.currentPeriod.periodIndex}/{monitor.currentPeriod.totalPeriods}):{" "}
                    {monitor.currentPeriod.periodLabel}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Monthly Entitled</p>
                  <p className="text-lg font-bold text-[#091329] mt-0.5">
                    {monitor.monthlyEntitledHours} hrs
                  </p>
                  <p className="text-[10px] text-slate-400">per service month</p>
                </div>
                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Completed Hours</p>
                  <p className="text-lg font-bold text-emerald-700 mt-0.5">
                    {monitor.completedHoursInPeriod} hrs
                  </p>
                  <p className="text-[10px] text-slate-400">verified completed visits only</p>
                </div>
                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Upcoming Scheduled</p>
                  <p className="text-lg font-bold text-blue-700 mt-0.5">
                    {monitor.upcomingScheduledHoursInPeriod} hrs
                  </p>
                  <p className="text-[10px] text-slate-400">planned (not deducted yet)</p>
                </div>
                <div className="bg-white p-3 rounded-lg border border-slate-200">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Remaining Available</p>
                  <p className="text-lg font-bold text-[#7A5D28] mt-0.5">
                    {monitor.remainingAvailableInPeriod} hrs
                  </p>
                  <p className="text-[10px] text-slate-400">available this cycle</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-1 border-t border-slate-200/80">
                <span>
                  Package Balance:{" "}
                  <strong className="text-slate-900">
                    {monitor.packageCompletedHours} / {monitor.packageTotalHours} hrs completed
                  </strong>{" "}
                  ({monitor.packageRemainingHours} hrs remaining)
                </span>
                <span>
                  Visits: <strong>{monitor.completedVisitsCount}</strong> completed ·{" "}
                  <strong>{monitor.upcomingVisitsCount}</strong> upcoming ·{" "}
                  <strong>{monitor.cancelledVisitsCount}</strong> cancelled (0h deducted)
                </span>
              </div>
            </div>
          )}

          {/* Inner Sub-Navigation */}
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
            <button
              type="button"
              onClick={() => setActiveSubTab("schedule")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeSubTab === "schedule"
                  ? "bg-[#091329] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Preferred Care Visit Schedule ({slots.filter((s) => Boolean(s.weekday)).length}{" "}
              {slots.filter((s) => Boolean(s.weekday)).length === 1 ? "slot" : "slots"})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab("occurrences")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeSubTab === "occurrences"
                  ? "bg-[#091329] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Generated Visits ({purchase.careVisits.length} total · {upcomingVisits.length} upcoming)
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab("logs")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeSubTab === "logs"
                  ? "bg-[#091329] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Hour Usage History ({purchase.usageLogs.length})
            </button>
          </div>

          {/* SUBTAB 1: PREFERRED CARE VISIT SCHEDULE (MATCHING /admin/members/new) */}
          {activeSubTab === "schedule" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-serif text-base text-slate-900 font-semibold flex items-center gap-2">
                    <Clock className="h-4 w-4 text-indigo-700" />
                    Preferred Care Visit Schedule
                  </h4>
                  <p className="text-slate-500 mt-0.5">
                    Set the add-on&apos;s recurring care visit frequency, day, and time (IST).
                    Occurrences automatically populate across the rolling 90-day horizon within the active service dates.
                  </p>
                </div>
                {canScheduleVisit && (
                  <button
                    type="button"
                    onClick={() =>
                      setSlots((prev) => [
                        ...prev,
                        {
                          frequency: "WEEKLY",
                          fortnightPattern: "WEEK_1_3",
                          weekday: "Thursday",
                          visitTime: "10:00",
                          durationMinutes: 60,
                          assignedEmpId: "",
                          notes: "",
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#B08A4A] text-[#091329] bg-amber-50 hover:bg-amber-100 font-semibold cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Another Slot
                  </button>
                )}
              </div>

              {slots.length === 0 ? (
                <div className="p-6 text-center border border-dashed border-slate-300 rounded-xl text-slate-500 space-y-2">
                  <p>
                    No schedule slots configured. Saving clears future uncompleted recurring
                    visits while preserving completed records.
                  </p>
                  {canScheduleVisit && (
                    <button
                      type="button"
                      onClick={() =>
                        setSlots([
                          {
                            frequency: "WEEKLY",
                            fortnightPattern: "WEEK_1_3",
                            weekday: "",
                            visitTime: "09:00",
                            durationMinutes: 60,
                            assignedEmpId: "",
                            notes: "",
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#091329] text-white font-semibold cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Configure Preferred Schedule
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {slots.map((slot, idx) => (
                    <div
                      key={idx}
                      className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4"
                    >
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <span className="font-semibold text-slate-800 flex items-center gap-2">
                          <span>
                            {slots.length > 1 ? `Visit Schedule Slot #${idx + 1}` : "Recurring Visit Configuration"}
                          </span>
                          {slot.weekday && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold">
                              {slot.frequency === "FORTNIGHTLY"
                                ? `Fortnightly (${FORTNIGHTLY_PATTERN_LABELS[slot.fortnightPattern]})`
                                : "Weekly"}{" "}
                              · {slot.weekday}
                            </span>
                          )}
                        </span>
                        {canScheduleVisit && (slots.length > 1 || purchase.visitSchedules.length > 0) && (
                          <button
                            type="button"
                            onClick={() =>
                              setSlots((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 font-semibold cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Remove
                          </button>
                        )}
                      </div>

                      <RecurringCareScheduleSelector
                        frequency={slot.frequency}
                        onFrequencyChange={(val) =>
                          setSlots((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, frequency: val } : row))
                          )
                        }
                        fortnightlyPattern={slot.fortnightPattern}
                        onPatternChange={(val) =>
                          setSlots((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, fortnightPattern: val } : row
                            )
                          )
                        }
                        preferredDay={slot.weekday}
                        onDayChange={(val) =>
                          setSlots((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, weekday: val } : row))
                          )
                        }
                        preferredTime={slot.visitTime}
                        onTimeChange={(val) =>
                          setSlots((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, visitTime: val } : row))
                          )
                        }
                        readOnly={!canScheduleVisit}
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-slate-200/80">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                            Visit Duration (Optional — Monthly Cap: {monitor?.monthlyEntitledHours || 10} hrs/mo)
                          </label>
                          <select
                            value={slot.durationMinutes}
                            disabled={!canScheduleVisit}
                            onChange={(e) =>
                              setSlots((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, durationMinutes: Number(e.target.value) }
                                    : row
                                )
                              )
                            }
                            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl bg-white text-sm text-slate-900"
                          >
                            <option value={30}>30 mins (0.5 hr)</option>
                            <option value={60}>60 mins (1 hr)</option>
                            <option value={90}>90 mins (1.5 hrs)</option>
                            <option value={120}>120 mins (2 hrs)</option>
                            <option value={180}>180 mins (3 hrs)</option>
                            <option value={240}>240 mins (4 hrs)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                            Assigned Employee / Caregiver (Optional)
                          </label>
                          <select
                            value={slot.assignedEmpId}
                            disabled={!canScheduleVisit}
                            onChange={(e) =>
                              setSlots((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, assignedEmpId: e.target.value } : row
                                )
                              )
                            }
                            className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl bg-white text-sm text-slate-900"
                          >
                            <option value="">Unassigned (Assign later)</option>
                            {employees.map((emp) => (
                              <option key={emp.id} value={emp.id}>
                                {emp.name} ({emp.employeeId})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                          Care Instructions / Notes (Optional)
                        </label>
                        <input
                          type="text"
                          value={slot.notes}
                          disabled={!canScheduleVisit}
                          onChange={(e) =>
                            setSlots((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, notes: e.target.value } : row
                              )
                            )
                          }
                          placeholder="e.g. Morning vitals, companion walk, physiotherapy support..."
                          className="w-full px-3.5 py-2 border border-slate-300 rounded-xl bg-white text-sm text-slate-900"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="p-3 bg-indigo-50/80 border border-indigo-200/80 rounded-lg flex items-start gap-2.5 text-xs text-indigo-950 leading-relaxed">
                <Info className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
                <span>
                  Automated Scheduling: Occurrences are populated across the rolling 90-day horizon bounded by the active Service Start and End dates, skip approved Out-of-Station absences, and appear directly inside Visit Schedule Calendar alongside core service visits.
                </span>
              </div>

              {/* Confirmation Guard Banner */}
              {confirmationNeeded && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2.5">
                  <div className="flex items-start gap-2 text-amber-900">
                    <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Confirm Future Visit Updates</p>
                      <p className="mt-0.5">{confirmationNeeded.message}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmationNeeded(null)}
                      className="px-3 py-1.5 rounded-lg border border-amber-300 text-amber-900 bg-white font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveRecurring(true)}
                      className="px-4 py-1.5 rounded-lg bg-[#091329] text-white font-semibold hover:bg-[#162850] disabled:opacity-50 cursor-pointer"
                    >
                      {saving ? "Applying..." : "Confirm & Update Future Visits"}
                    </button>
                  </div>
                </div>
              )}

              {canScheduleVisit && !confirmationNeeded && (
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveRecurring(false)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#091329] text-white font-semibold hover:bg-[#162850] disabled:opacity-50 cursor-pointer"
                  >
                    {saving ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#F5D07B]" />
                    )}
                    {saving ? "Saving Schedule..." : "Save Care Visit Schedule"}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 2: INDIVIDUAL OCCURRENCES */}
          {activeSubTab === "occurrences" && (
            <div className="space-y-4">
              {editingVisitId && (
                <form
                  onSubmit={handleSaveOccurrence}
                  className="p-4 rounded-xl bg-amber-50/70 border border-amber-300 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-[#091329]">
                      Edit Visit Occurrence (Synced Two-Way with Visit Schedule Calendar)
                    </h4>
                    <button
                      type="button"
                      onClick={() => setEditingVisitId(null)}
                      className="text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Date (IST)</label>
                      <input
                        type="date"
                        value={occDate}
                        onChange={(e) => setOccDate(e.target.value)}
                        required
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Start Time (IST)</label>
                      <input
                        type="time"
                        value={occTime}
                        onChange={(e) => setOccTime(e.target.value)}
                        required
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Duration (mins)</label>
                      <input
                        type="number"
                        min={15}
                        max={720}
                        step={15}
                        value={occDuration}
                        onChange={(e) => setOccDuration(Number(e.target.value) || 60)}
                        required
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Status</label>
                      <select
                        value={occStatus}
                        onChange={(e) => setOccStatus(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="SCHEDULED">Scheduled</option>
                        <option value="CONFIRMED">Confirmed</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="COMPLETED">Completed</option>
                        <option value="CANCELLED">Cancelled</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Assigned Employee</label>
                      <select
                        value={occEmpId}
                        onChange={(e) => setOccEmpId(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="">Unassigned</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.employeeId})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        {occStatus === "CANCELLED" ? "Cancellation Reason *" : "Operational Notes"}
                      </label>
                      {occStatus === "CANCELLED" ? (
                        <input
                          type="text"
                          value={occCancelReason}
                          onChange={(e) => setOccCancelReason(e.target.value)}
                          required
                          placeholder="Reason for cancelling this occurrence..."
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      ) : (
                        <input
                          type="text"
                          value={occNotes}
                          onChange={(e) => setOccNotes(e.target.value)}
                          placeholder="Notes for this visit occurrence..."
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingVisitId(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={occSaving}
                      className="px-4 py-1.5 rounded-lg bg-[#091329] text-white font-semibold hover:bg-[#162850] disabled:opacity-50 cursor-pointer"
                    >
                      {occSaving ? "Saving..." : "Save Occurrence"}
                    </button>
                  </div>
                </form>
              )}

              {purchase.careVisits.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-slate-300 rounded-xl text-slate-500">
                  No OHA visits generated yet. Choose a Preferred Visit Day & Time in the Preferred Care Visit Schedule tab.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5">Date & Time (IST)</th>
                        <th className="px-3 py-2.5">Caregiver</th>
                        <th className="px-3 py-2.5">Duration</th>
                        <th className="px-3 py-2.5">Status</th>
                        {canScheduleVisit && <th className="px-3 py-2.5 text-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {purchase.careVisits.map((v) => {
                        const mins = Math.round(
                          (new Date(v.scheduledEnd).getTime() -
                            new Date(v.scheduledStart).getTime()) /
                            60_000
                        );
                        return (
                          <tr key={v.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2.5">
                              <div className="font-semibold text-slate-900">
                                {formatISTDateLabel(v.scheduledStart)}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {formatISTTimeLabel(v.scheduledStart)} –{" "}
                                {formatISTTimeLabel(v.scheduledEnd)}
                                {v.isIndividuallyRescheduled && (
                                  <span className="ml-1.5 px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 font-semibold text-[10px]">
                                    Rescheduled
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              {v.assignedEmpName ? (
                                <span className="inline-flex items-center gap-1 text-slate-800 font-medium">
                                  <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                                  {v.assignedEmpName}
                                </span>
                              ) : (
                                <span className="text-amber-700 font-medium">Unassigned</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-700">
                              {v.approvedServiceHours ?? Math.round((mins / 60) * 100) / 100}h
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  v.status === "COMPLETED"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : v.status === "CANCELLED"
                                      ? "bg-rose-100 text-rose-800"
                                      : "bg-blue-100 text-blue-800"
                                }`}
                              >
                                {v.status}
                              </span>
                            </td>
                            {canScheduleVisit && (
                              <td className="px-3 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => openOccurrenceEditor(v)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-700 cursor-pointer"
                                >
                                  <Edit2 className="h-3 w-3" /> Edit
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 3: HOUR USAGE HISTORY */}
          {activeSubTab === "logs" && (
            <div>
              {purchase.usageLogs.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-slate-300 rounded-xl text-slate-500">
                  No hour deductions or adjustments logged yet. Completed OHA visits automatically record
                  verified hours here.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2.5">Timestamp (IST)</th>
                        <th className="px-3 py-2.5">Type</th>
                        <th className="px-3 py-2.5">Delta</th>
                        <th className="px-3 py-2.5">Balance After</th>
                        <th className="px-3 py-2.5">Caregiver / Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {purchase.usageLogs.map((u) => (
                        <tr key={u.id}>
                          <td className="px-3 py-2 text-slate-600">
                            {formatISTDateLabel(u.createdAt)} · {formatISTTimeLabel(u.createdAt)}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] font-semibold">
                            {u.actionType}
                          </td>
                          <td
                            className={`px-3 py-2 font-mono font-bold ${
                              u.hoursDelta < 0 ? "text-rose-700" : "text-emerald-700"
                            }`}
                          >
                            {u.hoursDelta > 0 ? `+${u.hoursDelta}` : u.hoursDelta} hrs
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-800">{u.hoursAfter} hrs</td>
                          <td className="px-3 py-2 text-slate-600">
                            {u.employeeName ? `${u.employeeName} — ` : ""}
                            {u.reason || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0 text-xs">
          <span className="text-slate-500">
            Single Source of Truth: All edits sync bidirectionally with Visit Schedule Calendar.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
