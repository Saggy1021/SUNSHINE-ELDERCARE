"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plane,
  CalendarDays,
  CheckCircle2,
  Clock,
  AlertCircle,
  Car,
  ShieldCheck,
  ArrowRight,
  Phone,
  MapPin,
  Info,
  X,
} from "lucide-react";
import {
  memberSubmitOutOfStationAction,
  memberConfirmReturnAction,
  memberSubmitEscortRequestAction,
} from "@/app/actions/out-of-station";

export interface SerializedMemberOosData {
  user: {
    id: string;
    name: string;
    memberId: string | null;
    serviceAddress: string | null;
    mobileNumber: string | null;
  } | null;
  subscription: {
    id: string;
    status: string;
    planName: string;
    variantType: string;
    durationMonths: number;
    startDate: string | null;
    endDate: string | null;
    originalEndDate: string | null;
    isExtended: boolean;
  } | null;
  activeOutOfStation: any | null;
  returnPromptDue: boolean;
  requests: any[];
  escortRequests: any[];
}

function toDateInputValue(val: string | Date | null | undefined): string {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function fmtDate(val: string | Date | null | undefined): string {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function calcInclusiveDaysLocal(start: string, end: string): number | null {
  if (!start || !end) return null;
  const s = Date.parse(`${start}T00:00:00.000Z`);
  const e = Date.parse(`${end}T00:00:00.000Z`);
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return null;
  return Math.floor((e - s) / 86400000) + 1;
}

const OOS_BADGE_MAP: Record<string, { label: string; classes: string }> = {
  PENDING_APPROVAL: {
    label: "Pending Approval",
    classes: "bg-amber-100 text-amber-800 border-amber-200",
  },
  APPROVED_OUT_OF_STATION: {
    label: "Approved / Out of Station",
    classes: "bg-sky-100 text-sky-900 border-sky-200",
  },
  RETURN_NOTIFIED: {
    label: "Return Notified",
    classes: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  SERVICES_RESUMED: {
    label: "Services Resumed",
    classes: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  REJECTED: {
    label: "Rejected",
    classes: "bg-rose-100 text-rose-800 border-rose-200",
  },
  CANCELLED: {
    label: "Cancelled",
    classes: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

const ESCORT_BADGE_MAP: Record<string, { label: string; classes: string }> = {
  PENDING_APPROVAL: {
    label: "Pending Approval",
    classes: "bg-amber-100 text-amber-800 border-amber-200",
  },
  APPROVED: {
    label: "Approved",
    classes: "bg-blue-100 text-blue-800 border-blue-200",
  },
  AWAITING_ASSIGNMENT: {
    label: "Awaiting Assignment",
    classes: "bg-amber-100 text-amber-800 border-amber-200",
  },
  EMPLOYEE_ASSIGNED: {
    label: "Employee Assigned",
    classes: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  CONFIRMED: {
    label: "Confirmed",
    classes: "bg-sky-100 text-sky-800 border-sky-200",
  },
  IN_PROGRESS: {
    label: "In Progress",
    classes: "bg-violet-100 text-violet-800 border-violet-200",
  },
  COMPLETED: {
    label: "Completed",
    classes: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  REJECTED: {
    label: "Rejected",
    classes: "bg-rose-100 text-rose-800 border-rose-200",
  },
  CANCELLED: {
    label: "Cancelled",
    classes: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

export function OutOfStationClient({ initialData }: { initialData: SerializedMemberOosData }) {
  const router = useRouter();
  const { user, subscription, activeOutOfStation, returnPromptDue, requests, escortRequests } =
    initialData;

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);

  // New OOS form
  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [pickupOrDestination, setPickupOrDestination] = useState("");
  const [travelReason, setTravelReason] = useState("");
  const [emergencyContactWhileAway, setEmergencyContactWhileAway] = useState(
    user?.mobileNumber || ""
  );
  const [memberRemarks, setMemberRemarks] = useState("");

  // Notify Return modal/panel state
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [actualReturnDate, setActualReturnDate] = useState(() =>
    toDateInputValue(activeOutOfStation?.approvedReturnDate || new Date().toISOString())
  );
  const [requestImmediateResumption, setRequestImmediateResumption] = useState(true);
  const [returnInstructions, setReturnInstructions] = useState("");
  const [includeEscortOnReturn, setIncludeEscortOnReturn] = useState(false);

  // Escort modal (standalone or inside return)
  const [showEscortModal, setShowEscortModal] = useState(false);
  const [escortLinkedOosId, setEscortLinkedOosId] = useState<string>(
    activeOutOfStation?.id || ""
  );
  const [escortArrivalDate, setEscortArrivalDate] = useState(() =>
    toDateInputValue(activeOutOfStation?.approvedReturnDate || "")
  );
  const [escortArrivalTime, setEscortArrivalTime] = useState("10:00");
  const [escortPickupLocation, setEscortPickupLocation] = useState(
    "Netaji Subhas Chandra Bose International Airport (CCU)"
  );
  const [escortTravelDetails, setEscortTravelDetails] = useState("");
  const [escortDestinationAddress, setEscortDestinationAddress] = useState(
    user?.serviceAddress || ""
  );
  const [escortAccompanyingPersons, setEscortAccompanyingPersons] = useState<number>(1);
  const [escortLuggageAssistance, setEscortLuggageAssistance] = useState(true);
  const [escortMobilityAssistance, setEscortMobilityAssistance] = useState(false);
  const [escortSpecialInstructions, setEscortSpecialInstructions] = useState("");
  const [escortEmergencyPhone, setEscortEmergencyPhone] = useState(
    user?.mobileNumber || ""
  );

  const previewPauseDays = useMemo(
    () => calcInclusiveDaysLocal(departureDate, returnDate),
    [departureDate, returnDate]
  );

  const handleSubmitOos = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await memberSubmitOutOfStationAction({
        departureDate,
        returnDate,
        pickupOrDestination,
        travelReason: travelReason || undefined,
        emergencyContactWhileAway: emergencyContactWhileAway || undefined,
        memberRemarks: memberRemarks || undefined,
      });
      if (!res.success) {
        setFeedback({ type: "error", text: res.error || "Unable to submit request." });
      } else {
        setFeedback({
          type: "success",
          text: `Out of Station request ${res.request?.requestNumber || ""} submitted for admin approval.`,
        });
        setDepartureDate("");
        setReturnDate("");
        setPickupOrDestination("");
        setTravelReason("");
        setMemberRemarks("");
        router.refresh();
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Unexpected error occurred." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOutOfStation) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await memberConfirmReturnAction({
        requestId: activeOutOfStation.id,
        actualReturnDate,
        requestImmediateResumption,
        returnInstructions: returnInstructions || undefined,
        escort: includeEscortOnReturn
          ? {
              arrivalDate: escortArrivalDate || actualReturnDate,
              arrivalTime: escortArrivalTime,
              pickupLocation: escortPickupLocation,
              travelDetails: escortTravelDetails || undefined,
              destinationAddress: escortDestinationAddress,
              accompanyingPersons: escortAccompanyingPersons,
              luggageAssistance: escortLuggageAssistance,
              mobilityAssistance: escortMobilityAssistance,
              specialInstructions: escortSpecialInstructions || undefined,
              emergencyContactNumber: escortEmergencyPhone,
            }
          : null,
      });
      if (!res.success) {
        setFeedback({ type: "error", text: res.error || "Failed to notify return." });
      } else {
        setFeedback({
          type: "success",
          text: res.escortRequest
            ? `Return notification and Home Escort request (${res.escortRequest.escortNumber}) submitted. Our team will verify and resume services shortly.`
            : "Return notification submitted. Our care team will verify and approve service resumption shortly.",
        });
        setShowReturnModal(false);
        router.refresh();
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Failed to notify return." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitStandaloneEscort = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await memberSubmitEscortRequestAction({
        outOfStationRequestId: escortLinkedOosId || null,
        arrivalDate: escortArrivalDate,
        arrivalTime: escortArrivalTime,
        pickupLocation: escortPickupLocation,
        travelDetails: escortTravelDetails || undefined,
        destinationAddress: escortDestinationAddress,
        accompanyingPersons: escortAccompanyingPersons,
        luggageAssistance: escortLuggageAssistance,
        mobilityAssistance: escortMobilityAssistance,
        specialInstructions: escortSpecialInstructions || undefined,
        emergencyContactNumber: escortEmergencyPhone,
      });
      if (!res.success) {
        setFeedback({ type: "error", text: res.error || "Failed to submit escort request." });
      } else {
        setFeedback({
          type: "success",
          text: `Home Escort request ${res.escort?.escortNumber || ""} submitted for admin review.`,
        });
        setShowEscortModal(false);
        router.refresh();
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Failed to submit escort request." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-[#091329] font-medium">Out of Station</span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
            <Plane className="h-6 w-6 text-[#B08A4A]" />
            Out of Station / Temporary Service Pause
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Pause regular care visits while travelling outside Kolkata and automatically extend your membership validity by approved pause days.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowEscortModal(true)}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#091329] bg-white px-4 py-2.5 text-xs font-semibold text-[#091329] hover:bg-slate-50 transition-colors shrink-0"
        >
          <Car className="h-4 w-4 text-[#B08A4A]" />
          Request Home Escort
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-xl border p-4 flex items-start gap-3 text-sm ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-medium opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Out of Station Banner + Return CTA */}
      {activeOutOfStation && (
        <div
          className={`rounded-xl border p-5 shadow-xs ${
            returnPromptDue
              ? "bg-amber-50 border-amber-300 text-amber-950"
              : "bg-sky-50 border-sky-200 text-sky-950"
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-md bg-white border border-slate-200 text-[#091329]">
                  {activeOutOfStation.requestNumber}
                </span>
                <span
                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                    OOS_BADGE_MAP[activeOutOfStation.status]?.classes || "bg-slate-100"
                  }`}
                >
                  {OOS_BADGE_MAP[activeOutOfStation.status]?.label || activeOutOfStation.status}
                </span>
                {returnPromptDue && activeOutOfStation.status === "APPROVED_OUT_OF_STATION" && (
                  <span className="text-xs font-semibold text-amber-800 bg-amber-200/70 px-2.5 py-0.5 rounded-full">
                    Return Approaching / Due
                  </span>
                )}
              </div>
              <h2 className="text-base font-bold">
                {activeOutOfStation.status === "RETURN_NOTIFIED"
                  ? "Thank you for confirming your return. Services will resume after admin verification."
                  : "Your regular care services are currently paused."}
              </h2>
              <p className="text-sm opacity-90">
                Approved period:{" "}
                <strong>{fmtDate(activeOutOfStation.approvedDepartureDate)}</strong> to{" "}
                <strong>{fmtDate(activeOutOfStation.approvedReturnDate)}</strong> (
                {activeOutOfStation.approvedPauseDays || 0} calendar days added to validity).
              </p>
              {activeOutOfStation.revisedMembershipExpiry && (
                <p className="text-xs font-medium text-emerald-800">
                  Revised Membership Expiry: {fmtDate(activeOutOfStation.revisedMembershipExpiry)}
                </p>
              )}
            </div>

            {activeOutOfStation.status === "APPROVED_OUT_OF_STATION" && (
              <button
                type="button"
                onClick={() => {
                  setActualReturnDate(
                    toDateInputValue(
                      activeOutOfStation.approvedReturnDate || new Date().toISOString()
                    )
                  );
                  setShowReturnModal(true);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#091329] hover:bg-[#162850] text-white px-5 py-3 text-sm font-semibold shadow-sm transition-colors shrink-0"
              >
                <CheckCircle2 className="h-4 w-4 text-[#B08A4A]" />
                Notify Return / Resume Services
              </button>
            )}
          </div>
        </div>
      )}

      {/* Membership Summary Strip */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-[#091329]/5 text-[#091329]">
              <ShieldCheck className="h-5 w-5 text-[#B08A4A]" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Current Membership Plan</p>
              <h3 className="text-base font-bold text-[#091329]">
                {subscription?.planName || "No Active Plan Found"}{" "}
                {subscription ? `(${subscription.variantType})` : ""}
              </h3>
            </div>
          </div>
          {subscription && (
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-center">
              Status: {subscription.status}
            </span>
          )}
        </div>

        <div className="grid sm:grid-cols-3 gap-4 pt-4">
          <div className="bg-slate-50 rounded-lg p-3.5 border border-slate-100">
            <p className="text-xs text-slate-500 font-medium">Original Expiry Date</p>
            <p className="text-sm font-bold text-slate-900 mt-1">
              {fmtDate(subscription?.originalEndDate)}
            </p>
          </div>
          <div className="bg-slate-50 rounded-lg p-3.5 border border-slate-100">
            <p className="text-xs text-slate-500 font-medium">Effective Membership Expiry</p>
            <p className="text-sm font-bold text-[#091329] mt-1">
              {fmtDate(subscription?.endDate)}
              {subscription?.isExtended && (
                <span className="ml-2 text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                  Extended
                </span>
              )}
            </p>
          </div>
          <div className="bg-amber-50/70 rounded-lg p-3.5 border border-amber-200/70">
            <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5" /> Validity Policy
            </p>
            <p className="text-xs text-amber-900/90 mt-1 leading-relaxed">
              Every approved Out of Station calendar day (departure through return, inclusive) is automatically added to your membership validity.
            </p>
          </div>
        </div>
      </div>

      {/* Main Grid: Out of Station Request Form + History */}
      <div className="grid lg:grid-cols-12 gap-6">
        {/* Submit Out of Station Form */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="bg-[#091329] px-5 py-4 text-white">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-[#B08A4A]" />
              Submit Out of Station Request
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Your membership stays active; regular visits pause for your approved travel dates.
            </p>
          </div>

          <form onSubmit={handleSubmitOos} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Departure Date <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={departureDate}
                  onChange={(e) => setDepartureDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#091329] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Expected Return Date <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  min={departureDate || undefined}
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#091329] focus:outline-none"
                />
              </div>
            </div>

            {previewPauseDays !== null && (
              <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 text-xs text-sky-950 flex items-center justify-between">
                <span>Requested suspension period (inclusive):</span>
                <strong className="text-sm">{previewPauseDays} day(s)</strong>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Destination / Travel Location <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g., Bengaluru / Visiting Family / Airport Pickup"
                value={pickupOrDestination}
                onChange={(e) => setPickupOrDestination(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#091329] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Reason for Travelling (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Family visit, medical checkup, etc."
                  value={travelReason}
                  onChange={(e) => setTravelReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#091329] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Emergency Contact While Away
                </label>
                <input
                  type="text"
                  placeholder="+91..."
                  value={emergencyContactWhileAway}
                  onChange={(e) => setEmergencyContactWhileAway(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#091329] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Additional Instructions / Remarks (Optional)
              </label>
              <textarea
                rows={2}
                placeholder="Any key handover, neighbour note, or special care instructions..."
                value={memberRemarks}
                onChange={(e) => setMemberRemarks(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#091329] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !subscription}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#091329] hover:bg-[#162850] disabled:opacity-50 text-white py-2.5 px-4 text-sm font-semibold transition-colors"
            >
              {submitting ? "Submitting Request..." : "Submit Out of Station Request"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>

        {/* Request History + Home Escort Requests */}
        <div className="lg:col-span-7 space-y-6">
          {/* OOS History */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-[#091329]">
                Out of Station Request History
              </h2>
              <span className="text-xs text-slate-500 font-medium">
                {requests.length} record{requests.length === 1 ? "" : "s"}
              </span>
            </div>

            {requests.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                You have not submitted any Out of Station requests yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {requests.map((req: any) => {
                  const badge = OOS_BADGE_MAP[req.status] || {
                    label: req.status,
                    classes: "bg-slate-100 text-slate-700 border-slate-200",
                  };
                  return (
                    <div key={req.id} className="p-4 sm:p-5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#091329] bg-slate-100 px-2 py-0.5 rounded">
                            {req.requestNumber}
                          </span>
                          <span
                            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                          {req.source === "ADMIN_MANUAL" && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                              Created by Care Team
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-500">
                          Submitted {fmtDate(req.createdAt)}
                        </span>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
                        <div>
                          <span className="text-slate-500 block">Requested Dates</span>
                          <span className="font-semibold text-slate-900">
                            {fmtDate(req.requestedDepartureDate)} –{" "}
                            {fmtDate(req.requestedReturnDate)} ({req.requestedPauseDays}d)
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Approved Pause Dates</span>
                          <span className="font-semibold text-slate-900">
                            {req.approvedDepartureDate && req.approvedReturnDate
                              ? `${fmtDate(req.approvedDepartureDate)} – ${fmtDate(
                                  req.approvedReturnDate
                                )} (${req.approvedPauseDays || 0}d)`
                              : "Awaiting approval"}
                          </span>
                        </div>
                        {req.revisedMembershipExpiry && (
                          <div className="sm:col-span-2 text-emerald-800 font-medium">
                            Membership Validity: {fmtDate(req.originalMembershipExpiry)} &rarr;{" "}
                            <strong>{fmtDate(req.revisedMembershipExpiry)}</strong>
                          </div>
                        )}
                      </div>

                      {req.pickupOrDestination && (
                        <p className="text-xs text-slate-600 flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span>{req.pickupOrDestination}</span>
                        </p>
                      )}

                      {(req.adminRemarks || req.rejectionReason) && (
                        <div className="text-xs bg-slate-50 border-l-2 border-[#B08A4A] pl-3 py-1 text-slate-700">
                          {req.rejectionReason ? (
                            <span className="text-rose-700 font-medium">
                              Rejection Reason: {req.rejectionReason}
                            </span>
                          ) : (
                            <span>Admin Note: {req.adminRemarks}</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Escort History */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-[#091329] flex items-center gap-2">
                <Car className="h-4 w-4 text-[#B08A4A]" />
                Home Escort Assistance Requests
              </h2>
              <button
                type="button"
                onClick={() => setShowEscortModal(true)}
                className="text-xs font-semibold text-[#091329] hover:underline"
              >
                + New Request
              </button>
            </div>

            {escortRequests.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No Home Escort requests submitted yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {escortRequests.map((esc: any) => {
                  const badge = ESCORT_BADGE_MAP[esc.status] || {
                    label: esc.status,
                    classes: "bg-slate-100 text-slate-700 border-slate-200",
                  };
                  return (
                    <div key={esc.id} className="p-4 sm:p-5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#091329] bg-slate-100 px-2 py-0.5 rounded">
                            {esc.escortNumber}
                          </span>
                          <span
                            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <span className="text-xs text-slate-500">
                          Arrival: {fmtDate(esc.arrivalDate)} at{" "}
                          {esc.confirmedPickupTime || esc.arrivalTime}
                        </span>
                      </div>

                      <div className="text-xs text-slate-700 space-y-1">
                        <p>
                          <strong>Pickup:</strong> {esc.confirmedPickupLocation || esc.pickupLocation}
                          {esc.travelDetails ? ` (${esc.travelDetails})` : ""}
                        </p>
                        <p>
                          <strong>Destination:</strong> {esc.destinationAddress}
                        </p>
                        <p className="text-slate-500">
                          Assistance: Accompanying: {esc.accompanyingPersons}
                          {esc.luggageAssistance ? " • Luggage Assistance" : ""}
                          {esc.mobilityAssistance ? " • Wheelchair / Mobility Assistance" : ""}
                        </p>
                      </div>

                      {esc.quotedCharge !== null && esc.quotedCharge !== undefined && (
                        <div className="text-xs bg-amber-50 border border-amber-200 rounded-md px-3 py-1.5 text-amber-950 font-medium">
                          Confirmed Charge: &#8377;{esc.quotedCharge} ({esc.chargeStatus || "QUOTED"})
                        </div>
                      )}

                      {esc.assignedEmployee && (
                        <div className="text-xs bg-indigo-50 border border-indigo-200 rounded-md px-3 py-2 text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Assigned Care Escort:{" "}
                            <strong>
                              {esc.assignedEmployee.firstName} {esc.assignedEmployee.lastName}
                            </strong>{" "}
                            ({esc.assignedEmployee.designation || "Escort Staff"})
                          </span>
                          {esc.assignedEmployee.contactNumber && (
                            <span className="inline-flex items-center gap-1 font-medium">
                              <Phone className="h-3 w-3" /> {esc.assignedEmployee.contactNumber}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Notify Return / Resume Services Modal */}
      {showReturnModal && activeOutOfStation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-xl overflow-hidden my-8">
            <div className="bg-[#091329] px-5 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Notify Return &amp; Resume Services</h3>
                <p className="text-xs text-slate-300">
                  Request {activeOutOfStation.requestNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowReturnModal(false)}
                className="p-1 rounded-lg hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmReturn} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Actual Return Date to Kolkata <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={actualReturnDate}
                  onChange={(e) => setActualReturnDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <label className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer bg-slate-50 p-3 rounded-lg border border-slate-200">
                <input
                  type="checkbox"
                  checked={requestImmediateResumption}
                  onChange={(e) => setRequestImmediateResumption(e.target.checked)}
                  className="mt-1"
                />
                <span>
                  <strong className="block text-xs">Request Immediate Service Resumption</strong>
                  <span className="text-xs text-slate-500">
                    An administrator will verify your return and reactivate regular care visits.
                  </span>
                </span>
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Instructions for Returning Care Team (Optional)
                </label>
                <textarea
                  rows={2}
                  value={returnInstructions}
                  onChange={(e) => setReturnInstructions(e.target.value)}
                  placeholder="Preferred visit timing upon return, key availability, etc."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <label className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer bg-amber-50/70 p-3 rounded-lg border border-amber-200">
                <input
                  type="checkbox"
                  checked={includeEscortOnReturn}
                  onChange={(e) => setIncludeEscortOnReturn(e.target.checked)}
                  className="mt-1"
                />
                <span>
                  <strong className="block text-xs text-amber-950">
                    Also Request Home Escort Assistance (Airport / Railway Pickup)
                  </strong>
                  <span className="text-xs text-amber-900">
                    Optional chargeable add-on service (not included automatically in plan).
                  </span>
                </span>
              </label>

              {includeEscortOnReturn && (
                <div className="space-y-3 border border-slate-200 rounded-xl p-4 bg-slate-50">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Arrival Date
                      </label>
                      <input
                        type="date"
                        required
                        value={escortArrivalDate || actualReturnDate}
                        onChange={(e) => setEscortArrivalDate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Arrival Time
                      </label>
                      <input
                        type="time"
                        required
                        value={escortArrivalTime}
                        onChange={(e) => setEscortArrivalTime(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Pickup Location
                    </label>
                    <input
                      type="text"
                      required
                      value={escortPickupLocation}
                      onChange={(e) => setEscortPickupLocation(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Flight / Train Details
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., IndiGo 6E-402"
                        value={escortTravelDetails}
                        onChange={(e) => setEscortTravelDetails(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Emergency Contact
                      </label>
                      <input
                        type="text"
                        required
                        value={escortEmergencyPhone}
                        onChange={(e) => setEscortEmergencyPhone(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Destination / Home Address
                    </label>
                    <input
                      type="text"
                      required
                      value={escortDestinationAddress}
                      onChange={(e) => setEscortDestinationAddress(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    />
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs pt-1">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={escortLuggageAssistance}
                        onChange={(e) => setEscortLuggageAssistance(e.target.checked)}
                      />
                      Luggage Assistance
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={escortMobilityAssistance}
                        onChange={(e) => setEscortMobilityAssistance(e.target.checked)}
                      />
                      Wheelchair / Mobility Assistance
                    </label>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReturnModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-[#091329] hover:bg-[#162850] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {submitting ? "Submitting..." : "Confirm Return"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Standalone Home Escort Request Modal */}
      {showEscortModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-xl overflow-hidden my-8">
            <div className="bg-[#091329] px-5 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Car className="h-4 w-4 text-[#B08A4A]" />
                  Request Home Escort Assistance
                </h3>
                <p className="text-xs text-slate-300">
                  Member: {user?.name} {user?.memberId ? `(${user.memberId})` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEscortModal(false)}
                className="p-1 rounded-lg hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitStandaloneEscort}
              className="p-5 space-y-4 max-h-[80vh] overflow-y-auto"
            >
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
                <strong>Service Notice:</strong> Home Escort is an optional dedicated assistance service and is not automatically included in regular membership coverage. Charges, if applicable, will be reviewed and confirmed by an administrator before dispatch.
              </div>

              {requests.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Link to Out of Station Record (Optional)
                  </label>
                  <select
                    value={escortLinkedOosId}
                    onChange={(e) => setEscortLinkedOosId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Standalone Escort Request</option>
                    {requests.map((r: any) => (
                      <option key={r.id} value={r.id}>
                        {r.requestNumber} ({fmtDate(r.requestedDepartureDate)} –{" "}
                        {fmtDate(r.requestedReturnDate)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Arrival Date <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={escortArrivalDate}
                    onChange={(e) => setEscortArrivalDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Arrival Time <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={escortArrivalTime}
                    onChange={(e) => setEscortArrivalTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pickup Location (Airport / Railway Station / Address){" "}
                  <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={escortPickupLocation}
                  onChange={(e) => setEscortPickupLocation(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Flight / Train Number (If applicable)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., AI-762 / Howrah Rajdhani"
                    value={escortTravelDetails}
                    onChange={(e) => setEscortTravelDetails(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Accompanying Persons
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={escortAccompanyingPersons}
                    onChange={(e) => setEscortAccompanyingPersons(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Destination / Home Address <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={escortDestinationAddress}
                  onChange={(e) => setEscortDestinationAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Emergency Contact Number <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={escortEmergencyPhone}
                  onChange={(e) => setEscortEmergencyPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-5 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
                <label className="inline-flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={escortLuggageAssistance}
                    onChange={(e) => setEscortLuggageAssistance(e.target.checked)}
                  />
                  Luggage Assistance Required
                </label>
                <label className="inline-flex items-center gap-2 font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={escortMobilityAssistance}
                    onChange={(e) => setEscortMobilityAssistance(e.target.checked)}
                  />
                  Wheelchair / Mobility Assistance Required
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Special Instructions (Optional)
                </label>
                <textarea
                  rows={2}
                  value={escortSpecialInstructions}
                  onChange={(e) => setEscortSpecialInstructions(e.target.value)}
                  placeholder="Gate number, wheelchair meeting point, medical equipment notes..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEscortModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-[#091329] hover:bg-[#162850] text-white text-xs font-semibold disabled:opacity-50"
                >
                  {submitting ? "Submitting..." : "Submit Escort Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
