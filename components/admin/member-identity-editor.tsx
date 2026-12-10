"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Pencil,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  SearchCheck,
  ArrowRight,
} from "lucide-react";
import {
  checkMemberIdentityAvailability,
  adminReassignMemberIdentity,
  type CheckMemberIdentityAvailabilityResult,
} from "@/app/actions/admin-member-identity";

interface MemberIdentityEditorProps {
  userId: string;
  memberName: string;
  currentMemberId: string | null;
  currentSerialNumber: number | null;
  isExcluded?: boolean;
  triggerVariant?: "icon" | "button";
}

function normalizeMidClient(value: string): string {
  return value.replace(/[\/\s-]/g, "").toUpperCase();
}

function extractSerialClient(mid: string): number | null {
  const norm = normalizeMidClient(mid);
  const m = norm.match(/^SEC[SD](\d{4,})[A-Z]{2,}$/);
  if (!m) return null;
  const code = parseInt(m[1], 10);
  if (!Number.isFinite(code) || code <= 1000) return null;
  return code - 1000;
}

function replaceSerialInMidClient(mid: string, serial: number): string {
  const norm = normalizeMidClient(mid);
  const code = String(1000 + serial).padStart(4, "0");
  const m = norm.match(/^(SEC[SD])(\d{4,})([A-Z]{2,})$/);
  if (m) {
    return `${m[1]}${code}${m[3]}`;
  }
  return norm;
}

export function MemberIdentityEditor({
  userId,
  memberName,
  currentMemberId,
  currentSerialNumber,
  isExcluded = false,
  triggerVariant = "icon",
}: MemberIdentityEditorProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [memberIdInput, setMemberIdInput] = useState(currentMemberId || "");
  const [serialInput, setSerialInput] = useState<string>(
    currentSerialNumber !== null && currentSerialNumber !== undefined
      ? String(currentSerialNumber)
      : ""
  );
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const [checking, setChecking] = useState(false);
  const [availability, setAvailability] = useState<CheckMemberIdentityAvailabilityResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMemberIdInput(currentMemberId || "");
      setSerialInput(
        currentSerialNumber !== null && currentSerialNumber !== undefined
          ? String(currentSerialNumber)
          : ""
      );
      setReason("");
      setConfirmed(false);
      setAvailability(null);
      setSaveError(null);
      setSaveSuccess(null);
    }
  }, [open, currentMemberId, currentSerialNumber]);

  if (isExcluded) {
    return null;
  }

  const parsedSerial = serialInput.trim() ? parseInt(serialInput.trim(), 10) : null;
  const normalizedInput = normalizeMidClient(memberIdInput);
  const isUnchanged =
    normalizedInput === normalizeMidClient(currentMemberId || "") &&
    parsedSerial === (currentSerialNumber ?? null);

  const handleMidChange = (raw: string) => {
    const clean = normalizeMidClient(raw);
    setMemberIdInput(clean);
    setAvailability(null);
    setSaveError(null);
    setConfirmed(false);

    const extracted = extractSerialClient(clean);
    if (extracted !== null) {
      setSerialInput(String(extracted));
    }
  };

  const handleSerialChange = (raw: string) => {
    setSerialInput(raw);
    setAvailability(null);
    setSaveError(null);
    setConfirmed(false);

    const num = parseInt(raw.trim(), 10);
    if (Number.isInteger(num) && num >= 1 && currentMemberId) {
      const base = memberIdInput || currentMemberId;
      const updatedMid = replaceSerialInMidClient(base, num);
      if (updatedMid && updatedMid !== base) {
        setMemberIdInput(updatedMid);
      }
    }
  };

  const runAvailabilityCheck = async (): Promise<CheckMemberIdentityAvailabilityResult | null> => {
    setChecking(true);
    setSaveError(null);
    try {
      const res = await checkMemberIdentityAvailability({
        targetUserId: userId,
        memberId: normalizedInput,
        serialNumber: serialInput.trim() ? parsedSerial : undefined,
      });
      setAvailability(res);
      return res;
    } catch (err: any) {
      const fallback: CheckMemberIdentityAvailabilityResult = {
        available: false,
        normalizedMemberId: normalizedInput,
        resolvedSerialNumber: parsedSerial,
        error: err?.message || "Failed to check availability.",
      };
      setAvailability(fallback);
      return fallback;
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    if (!normalizedInput) {
      setSaveError("Please enter a Member ID.");
      return;
    }

    if (serialInput.trim() && (!Number.isInteger(parsedSerial) || (parsedSerial as number) < 1)) {
      setSaveError("Serial No. must be a positive whole number (1 or higher).");
      return;
    }

    // Check availability live before saving if not yet checked cleanly
    const checkResult =
      availability && availability.normalizedMemberId === normalizedInput
        ? availability
        : await runAvailabilityCheck();

    if (!checkResult?.available) {
      setSaveError(checkResult?.error || "Requested Member ID or Serial No. is not available.");
      return;
    }

    if (!confirmed) {
      setSaveError("Please confirm the MID and Serial No. reassignment before saving.");
      return;
    }

    setSaving(true);
    try {
      const res = await adminReassignMemberIdentity({
        targetUserId: userId,
        newMemberId: normalizedInput,
        newSerialNumber: serialInput.trim() ? parsedSerial : undefined,
        reason: reason.trim() || undefined,
      });

      if (!res.success) {
        setSaveError(res.error || "Failed to update Member ID.");
        setSaving(false);
        return;
      }

      setSaveSuccess(
        `Member ID updated to ${res.newMemberId} (Serial No. ${res.newSerialNumber ?? "—"}). Previous MID (${res.previousMemberId || "None"}) is now inactive.`
      );
      setTimeout(() => {
        setOpen(false);
        router.refresh();
      }, 900);
    } catch (err: any) {
      setSaveError(err?.message || "Unexpected error while updating Member ID.");
      setSaving(false);
    }
  };

  return (
    <>
      {triggerVariant === "button" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100 hover:border-indigo-300 transition-colors cursor-pointer"
          title="Edit Member ID (MID) & Serial No."
        >
          <Pencil className="h-3 w-3" />
          <span>Edit MID / Serial</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center justify-center p-1 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 rounded transition-colors cursor-pointer"
          title={`Edit MID & Serial No. (${currentMemberId || "Unassigned"})`}
          aria-label={`Edit Member ID for ${memberName}`}
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 bg-[#091329] text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#B08A4A]" />
                  Reassign Member ID (MID) &amp; Serial No.
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">{memberName}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-md cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {/* Current Summary */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                <div>
                  <span className="text-slate-500 uppercase tracking-wider font-semibold block">
                    Current MID
                  </span>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    {currentMemberId || "UNASSIGNED"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 uppercase tracking-wider font-semibold block">
                    Current Serial No.
                  </span>
                  <span className="font-mono font-bold text-slate-900 text-sm">
                    {currentSerialNumber !== null && currentSerialNumber !== undefined
                      ? currentSerialNumber
                      : "—"}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    Assigned Serial No.
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={serialInput}
                    onChange={(e) => handleSerialChange(e.target.value)}
                    placeholder="e.g. 27"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:border-[#091329] focus:ring-1 focus:ring-[#091329] outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Updates standard MID digits &amp; releases previous serial.
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                    New Member ID (MID) *
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={memberIdInput}
                      onChange={(e) => handleMidChange(e.target.value)}
                      placeholder="e.g. SECS1027GIBA"
                      className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono uppercase text-slate-900 focus:border-[#091329] focus:ring-1 focus:ring-[#091329] outline-none"
                    />
                    <button
                      type="button"
                      onClick={runAvailabilityCheck}
                      disabled={checking || !normalizedInput}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-200 disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {checking ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <SearchCheck className="h-3.5 w-3.5" />
                      )}
                      Check
                    </button>
                  </div>
                </div>
              </div>

              {/* Availability Status */}
              {availability && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                    availability.available
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-red-50 border-red-200 text-red-900"
                  }`}
                >
                  {availability.available ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    {availability.available ? (
                      <>
                        <p className="font-semibold">
                          Available: {availability.normalizedMemberId}
                          {availability.resolvedSerialNumber !== null &&
                            ` (Serial No. ${availability.resolvedSerialNumber})`}
                        </p>
                        <p className="text-emerald-700 mt-0.5">
                          Ready to assign. Previous Serial No. ({currentSerialNumber ?? "—"}) will be released for manual reuse.
                        </p>
                      </>
                    ) : (
                      <p className="font-semibold">{availability.error}</p>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1">
                  Audit Reason (Optional)
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Correcting member serial sequence"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:border-[#091329] focus:ring-1 focus:ring-[#091329] outline-none"
                />
              </div>

              {/* Explicit Confirmation */}
              {!isUnchanged && normalizedInput && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-amber-400 text-[#091329]"
                  />
                  <span>
                    Confirm reassignment:{" "}
                    <strong className="font-mono">{currentMemberId || "NONE"}</strong>{" "}
                    <ArrowRight className="inline h-3 w-3 mx-0.5" />{" "}
                    <strong className="font-mono">{normalizedInput}</strong> (Serial{" "}
                    <strong>{currentSerialNumber ?? "—"}</strong>{" "}
                    <ArrowRight className="inline h-3 w-3 mx-0.5" />{" "}
                    <strong>{serialInput.trim() || availability?.resolvedSerialNumber || "—"}</strong>
                    ). The member&apos;s Member App login ID immediately switches to{" "}
                    <strong className="font-mono">{normalizedInput}</strong>, and the old MID stops working.
                  </span>
                </label>
              )}

              {saveError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{saveError}</span>
                </div>
              )}

              {saveSuccess && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-start gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{saveSuccess}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || isUnchanged || !normalizedInput}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#091329] rounded-lg hover:bg-[#162850] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Confirm &amp; Save MID</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
