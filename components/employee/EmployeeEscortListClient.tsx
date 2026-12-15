"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Car,
  Clock,
  MapPin,
  User,
  Phone,
  CheckCircle2,
  AlertCircle,
  Plane,
  Briefcase,
} from "lucide-react";
import { employeeUpdateEscortStatusAction } from "@/app/actions/out-of-station";

export interface SerializedEmployeeEscort {
  id: string;
  escortNumber: string;
  status: string;
  arrivalDate: string;
  arrivalTime: string;
  pickupLocation: string;
  travelDetails: string | null;
  destinationAddress: string;
  accompanyingPersons: number;
  luggageAssistance: boolean;
  mobilityAssistance: boolean;
  specialInstructions: string | null;
  emergencyContactNumber: string;
  startedAt: string | null;
  completedAt: string | null;
  completionRemarks: string | null;
  member: {
    memberId: string | null;
    name: string;
    contactNumber: string;
  };
}

function fmtDate(val: string | null | undefined): string {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const STATUS_BADGE: Record<string, string> = {
  EMPLOYEE_ASSIGNED: "bg-indigo-100 text-indigo-800 border-indigo-200",
  CONFIRMED: "bg-sky-100 text-sky-800 border-sky-200",
  IN_PROGRESS: "bg-violet-100 text-violet-800 border-violet-200",
  COMPLETED: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

export function EmployeeEscortListClient({
  escorts,
}: {
  escorts: SerializedEmployeeEscort[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [completionRemarks, setCompletionRemarks] = useState("");

  const handleStatusChange = async (
    escortId: string,
    status: "CONFIRMED" | "IN_PROGRESS" | "COMPLETED",
    remarks?: string
  ) => {
    setFeedback(null);
    setBusyId(escortId);
    try {
      const res = await employeeUpdateEscortStatusAction({
        escortId,
        status,
        completionRemarks: remarks || undefined,
      });
      if (!res.success) {
        setFeedback({ type: "error", text: res.error || "Unable to update escort status." });
      } else {
        setFeedback({ type: "success", text: `Escort status updated to ${status.replace("_", " ")}.` });
        setCompletingId(null);
        setCompletionRemarks("");
        router.refresh();
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Unexpected error." });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-2 border-b border-border/40">
        <h2 className="text-sm font-semibold text-[#091329] dark:text-white uppercase tracking-wider flex items-center gap-2">
          <Car className="h-4 w-4 text-[#B08A4A]" /> Home Escort Assignments
        </h2>
        <span className="text-xs text-muted-foreground font-medium">
          {escorts.length} assigned
        </span>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-3.5 flex items-center gap-2 text-xs ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="flex-1">{feedback.text}</span>
        </div>
      )}

      {escorts.length === 0 ? (
        <div className="bg-card p-6 rounded-xl border border-border/60 shadow-xs text-center text-muted-foreground text-sm">
          No Home Escort assignments currently assigned to you.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {escorts.map((esc) => (
            <div
              key={esc.id}
              className="bg-card p-5 rounded-xl border border-border/60 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-bold text-[#091329] bg-slate-100 px-2 py-0.5 rounded">
                    {esc.escortNumber}
                  </span>
                  <h3 className="font-semibold text-foreground text-base flex items-center gap-1.5 mt-1.5">
                    <User className="h-4 w-4 text-[#B08A4A]" />
                    {esc.member.name}
                    {esc.member.memberId && (
                      <span className="text-xs font-mono text-muted-foreground font-normal">
                        ({esc.member.memberId})
                      </span>
                    )}
                  </h3>
                </div>
                <span
                  className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${
                    STATUS_BADGE[esc.status] || "bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  {esc.status.replace(/_/g, " ")}
                </span>
              </div>

              <div className="text-xs text-muted-foreground space-y-1.5 pt-2 border-t border-border/40">
                <p className="flex items-center gap-1.5 text-foreground font-medium">
                  <Clock className="h-3.5 w-3.5 text-[#B08A4A] shrink-0" />
                  Arrival: {fmtDate(esc.arrivalDate)} at {esc.arrivalTime}
                </p>
                <p className="flex items-start gap-1.5">
                  <Plane className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Pickup:</strong> {esc.pickupLocation}
                    {esc.travelDetails ? ` (${esc.travelDetails})` : ""}
                  </span>
                </p>
                <p className="flex items-start gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>Drop-off:</strong> {esc.destinationAddress}
                  </span>
                </p>
                <p className="flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span>
                    <strong>Emergency / Contact:</strong> {esc.member.contactNumber}
                  </span>
                </p>
                <p className="flex items-start gap-1.5">
                  <Briefcase className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    Accompanying: {esc.accompanyingPersons}
                    {esc.luggageAssistance ? " • Luggage Assistance" : ""}
                    {esc.mobilityAssistance ? " • Wheelchair / Mobility Assistance" : ""}
                  </span>
                </p>
                {esc.specialInstructions && (
                  <p className="bg-slate-50 p-2 rounded border border-slate-200 text-slate-700">
                    <strong>Instructions:</strong> {esc.specialInstructions}
                  </p>
                )}
                {esc.completionRemarks && (
                  <p className="bg-emerald-50 p-2 rounded border border-emerald-200 text-emerald-900">
                    <strong>Completion Note:</strong> {esc.completionRemarks}
                  </p>
                )}
              </div>

              {esc.status !== "COMPLETED" && (
                <div className="pt-2 border-t border-border/40 space-y-2">
                  {completingId === esc.id ? (
                    <div className="space-y-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
                      <label className="block text-xs font-semibold text-slate-700">
                        Completion Remarks (Required/Optional Note)
                      </label>
                      <textarea
                        rows={2}
                        value={completionRemarks}
                        onChange={(e) => setCompletionRemarks(e.target.value)}
                        placeholder="Member safely escorted home..."
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setCompletingId(null)}
                          className="px-3 py-1.5 rounded border border-slate-300 text-xs font-medium"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={busyId === esc.id}
                          onClick={() =>
                            handleStatusChange(esc.id, "COMPLETED", completionRemarks)
                          }
                          className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          {busyId === esc.id ? "Saving..." : "Confirm Completed"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {esc.status === "EMPLOYEE_ASSIGNED" && (
                        <button
                          type="button"
                          disabled={busyId === esc.id}
                          onClick={() => handleStatusChange(esc.id, "CONFIRMED")}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          Confirm Assignment
                        </button>
                      )}
                      {(esc.status === "EMPLOYEE_ASSIGNED" || esc.status === "CONFIRMED") && (
                        <button
                          type="button"
                          disabled={busyId === esc.id}
                          onClick={() => handleStatusChange(esc.id, "IN_PROGRESS")}
                          className="px-3 py-1.5 rounded-lg bg-[#091329] hover:bg-[#162850] text-white text-xs font-semibold disabled:opacity-50"
                        >
                          Start Escort (In Progress)
                        </button>
                      )}
                      {esc.status === "IN_PROGRESS" && (
                        <button
                          type="button"
                          disabled={busyId === esc.id}
                          onClick={() => {
                            setCompletingId(esc.id);
                            setCompletionRemarks("");
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                        >
                          Mark Escort Completed
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
