"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, ShieldCheck, AlertCircle, Save } from "lucide-react";

export interface CustodianEmployeeOption {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  designation: string;
  status?: string;
}

interface MemberCustodianEditorProps {
  memberUserId: string;
  currentCustodian: CustodianEmployeeOption | null;
  employees: CustodianEmployeeOption[];
  canManage: boolean;
}

export function MemberCustodianEditor({
  memberUserId,
  currentCustodian,
  employees,
  canManage,
}: MemberCustodianEditorProps) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string>(currentCustodian?.id || "");
  const [savedCustodian, setSavedCustodian] = useState<CustodianEmployeeOption | null>(
    currentCustodian
  );
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const options = React.useMemo(() => {
    const map = new Map<string, CustodianEmployeeOption>();
    for (const emp of employees) {
      map.set(emp.id, emp);
    }
    if (savedCustodian && !map.has(savedCustodian.id)) {
      map.set(savedCustodian.id, savedCustodian);
    }
    return Array.from(map.values()).sort((a, b) =>
      `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`)
    );
  }, [employees, savedCustodian]);

  const isDirty = (selectedId || "") !== (savedCustodian?.id || "");

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || isSaving) return;

    setIsSaving(true);
    setFeedback(null);

    try {
      const res = await fetch(`/api/admin/members/${memberUserId}/custodian`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ custodianId: selectedId ? selectedId : null }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          message: data?.error || "Failed to update Assigned Custodian.",
        });
        return;
      }

      const nextCust: CustodianEmployeeOption | null = data.custodian || null;
      setSavedCustodian(nextCust);
      setSelectedId(nextCust?.id || "");
      setFeedback({
        type: "success",
        message: nextCust
          ? `Assigned Custodian updated to ${nextCust.firstName} ${nextCust.lastName} and synced across Members, Member History & Visit Schedule.`
          : "Primary Custodian unassigned across all Admin views.",
      });
      router.refresh();
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err?.message || "Network error updating Assigned Custodian.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3 overflow-hidden min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2.5 min-w-0">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <ShieldCheck className="h-5 w-5 text-[#B08A4A] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#091329]">
              Assigned Custodian
            </h2>
            <p className="text-[11px] text-slate-500">
              Primary staff point of contact synced across Directory, History &amp; Visit Calendar
            </p>
          </div>
        </div>
        {savedCustodian ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold max-w-full shrink-0">
            <span className="truncate">{savedCustodian.firstName} {savedCustodian.lastName}</span>
            <span className="font-mono text-[10px] text-emerald-700 shrink-0">
              ({savedCustodian.employeeId})
            </span>
          </span>
        ) : (
          <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-600 border border-slate-200 px-2.5 py-0.5 text-xs font-semibold shrink-0">
            Unassigned
          </span>
        )}
      </div>

      {canManage ? (
        <form onSubmit={handleSave} className="space-y-3 min-w-0">
          <div className="flex flex-col gap-2.5 min-w-0">
            <select
              aria-label="Assigned Custodian"
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setFeedback(null);
              }}
              className="w-full min-w-0 max-w-full truncate rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#091329] focus:ring-1 focus:ring-[#091329] focus:outline-none"
            >
              <option value="">-- Unassigned (No Custodian) --</option>
              {options.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.firstName} {emp.lastName} ({emp.employeeId}) — {emp.designation}
                  {emp.status && emp.status !== "ACTIVE" ? ` [${emp.status}]` : ""}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={isSaving || !isDirty}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#091329] hover:bg-[#162850] disabled:opacity-50 px-4 py-2 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4 text-[#D4AF37]" />
                  Save
                </>
              )}
            </button>
          </div>

          {feedback && (
            <div
              className={`rounded-lg px-3 py-2 text-xs font-medium flex items-start gap-2 border ${
                feedback.type === "success"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-rose-50 text-rose-800 border-rose-200"
              }`}
            >
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}
        </form>
      ) : (
        <p className="text-xs text-slate-600">
          {savedCustodian
            ? `${savedCustodian.firstName} ${savedCustodian.lastName} (${savedCustodian.employeeId}) — ${savedCustodian.designation}`
            : "No primary custodian currently assigned to this member."}
        </p>
      )}
    </div>
  );
}
