"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Plane,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  CalendarDays,
  Car,
  Eye,
  Edit3,
  AlertCircle,
  RefreshCw,
  UserCheck,
  History,
  Ban,
  X,
  Plus,
  ShieldCheck,
  Phone,
  Loader2,
} from "lucide-react";
import {
  adminApproveOutOfStationAction,
  adminModifyOutOfStationDatesAction,
  adminRejectOutOfStationAction,
  adminCancelOutOfStationAction,
  adminCreateOutOfStationAction,
  searchMembersForOutOfStationAction,
  adminApproveServiceResumptionAction,
  adminReviewEscortAction,
  adminAssignEscortEmployeeAction,
  adminUpdateEscortStatusAction,
} from "@/app/actions/out-of-station";

export interface SerializedAdminOosDashboard {
  metrics: {
    currentlyOutOfStation: number;
    awaitingApproval: number;
    returningSoon: number;
    pendingReturnNotifications: number;
    pendingEscortRequests: number;
  };
  requests: any[];
  escorts: any[];
  employees: any[];
  addOns: any[];
  todayKey: string;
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

function fmtDateTime(val: string | Date | null | undefined): string {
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

function toInputDate(val: string | Date | null | undefined): string {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function calcDaysPreview(start: string, end: string): number | null {
  if (!start || !end) return null;
  const s = Date.parse(`${start}T00:00:00.000Z`);
  const e = Date.parse(`${end}T00:00:00.000Z`);
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return null;
  return Math.floor((e - s) / 86400000) + 1;
}

function getMemberDisplayName(user: any): string {
  const mp = user?.memberProfile;
  if (mp?.firstName) {
    return [mp.salutation, mp.firstName, mp.lastName].filter(Boolean).join(" ").trim();
  }
  return user?.name || user?.email || "Unknown Member";
}

const OOS_BADGE: Record<string, { label: string; classes: string }> = {
  PENDING_APPROVAL: { label: "Pending Approval", classes: "bg-amber-100 text-amber-800 border-amber-200" },
  APPROVED_OUT_OF_STATION: { label: "Out of Station", classes: "bg-sky-100 text-sky-900 border-sky-200" },
  RETURN_NOTIFIED: { label: "Return Notified", classes: "bg-indigo-100 text-indigo-800 border-indigo-200" },
  SERVICES_RESUMED: { label: "Services Resumed", classes: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  REJECTED: { label: "Rejected", classes: "bg-rose-100 text-rose-800 border-rose-200" },
  CANCELLED: { label: "Cancelled", classes: "bg-slate-100 text-slate-700 border-slate-200" },
};

const ESCORT_BADGE: Record<string, { label: string; classes: string }> = {
  PENDING_APPROVAL: { label: "Pending Approval", classes: "bg-amber-100 text-amber-800 border-amber-200" },
  APPROVED: { label: "Approved", classes: "bg-blue-100 text-blue-800 border-blue-200" },
  AWAITING_ASSIGNMENT: { label: "Awaiting Assignment", classes: "bg-amber-100 text-amber-800 border-amber-200" },
  EMPLOYEE_ASSIGNED: { label: "Employee Assigned", classes: "bg-indigo-100 text-indigo-800 border-indigo-200" },
  CONFIRMED: { label: "Confirmed", classes: "bg-sky-100 text-sky-800 border-sky-200" },
  IN_PROGRESS: { label: "In Progress", classes: "bg-violet-100 text-violet-800 border-violet-200" },
  COMPLETED: { label: "Completed", classes: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  REJECTED: { label: "Rejected", classes: "bg-rose-100 text-rose-800 border-rose-200" },
  CANCELLED: { label: "Cancelled", classes: "bg-slate-100 text-slate-700 border-slate-200" },
};

export function OutOfStationDashboardClient({
  initialData,
  canManage,
}: {
  initialData: SerializedAdminOosDashboard;
  canManage: boolean;
}) {
  const router = useRouter();
  const { metrics, requests, escorts, employees, addOns } = initialData;

  const [activeTab, setActiveTab] = useState<"OOS" | "ESCORT">("OOS");
  const [searchQuery, setSearchQuery] = useState("");
  const [oosFilter, setOosFilter] = useState<string>("ALL");
  const [escortFilter, setEscortFilter] = useState<string>("ALL");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Selected request modals
  const [detailReq, setDetailReq] = useState<any | null>(null);
  const [approveModalReq, setApproveModalReq] = useState<any | null>(null);
  const [modifyModalReq, setModifyModalReq] = useState<any | null>(null);
  const [rejectModalReq, setRejectModalReq] = useState<any | null>(null);
  const [cancelModalReq, setCancelModalReq] = useState<any | null>(null);
  const [resumeModalReq, setResumeModalReq] = useState<any | null>(null);

  // Escort modals
  const [reviewEscort, setReviewEscort] = useState<any | null>(null);
  const [assignEscort, setAssignEscort] = useState<any | null>(null);
  const [progressEscort, setProgressEscort] = useState<any | null>(null);

  // Modal form fields
  const [formDepDate, setFormDepDate] = useState("");
  const [formRetDate, setFormRetDate] = useState("");
  const [formRemarks, setFormRemarks] = useState("");
  const [formReason, setFormReason] = useState("");
  const [formActualReturnDate, setFormActualReturnDate] = useState("");
  const [formAdjustPauseRet, setFormAdjustPauseRet] = useState("");

  // Escort form fields
  const [escortDecision, setEscortDecision] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [escortAddOnId, setEscortAddOnId] = useState("");
  const [escortQuotedCharge, setEscortQuotedCharge] = useState("");
  const [escortPickupTime, setEscortPickupTime] = useState("");
  const [escortPickupLoc, setEscortPickupLoc] = useState("");
  const [escortEmployeeId, setEscortEmployeeId] = useState("");
  const [escortNextStatus, setEscortNextStatus] = useState("COMPLETED");
  const [escortCompletionNotes, setEscortCompletionNotes] = useState("");

  // Admin Manual Creation Modal State
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [memberSearchTerm, setMemberSearchTerm] = useState("");
  const [memberResults, setMemberResults] = useState<any[]>([]);
  const [searchingMembers, setSearchingMembers] = useState(false);
  const [selectedMember, setSelectedMember] = useState<any | null>(null);
  const [createDepDate, setCreateDepDate] = useState("");
  const [createRetDate, setCreateRetDate] = useState("");
  const [createDestination, setCreateDestination] = useState("");
  const [createTravelReason, setCreateTravelReason] = useState("");
  const [createEmergencyPhone, setCreateEmergencyPhone] = useState("");
  const [createRemarks, setCreateRemarks] = useState("");
  const [createMode, setCreateMode] = useState<"PENDING" | "CREATE_AND_APPROVE">("PENDING");
  const [confirmDirectApproval, setConfirmDirectApproval] = useState(false);
  const [createModalError, setCreateModalError] = useState<string | null>(null);

  const runMemberSearch = async (query: string) => {
    setSearchingMembers(true);
    try {
      const list = await searchMembersForOutOfStationAction(query);
      setMemberResults(Array.isArray(list) ? list : []);
    } catch {
      setMemberResults([]);
    } finally {
      setSearchingMembers(false);
    }
  };

  const openCreateModal = () => {
    setMemberSearchTerm("");
    setSelectedMember(null);
    setCreateDepDate("");
    setCreateRetDate("");
    setCreateDestination("");
    setCreateTravelReason("");
    setCreateEmergencyPhone("");
    setCreateRemarks("");
    setCreateMode("PENDING");
    setConfirmDirectApproval(false);
    setCreateModalError(null);
    setCreateModalOpen(true);
    runMemberSearch("");
  };

  React.useEffect(() => {
    if (!createModalOpen) return;
    const timer = setTimeout(() => {
      runMemberSearch(memberSearchTerm);
    }, 250);
    return () => clearTimeout(timer);
  }, [memberSearchTerm, createModalOpen]);

  const createPreviewDays = useMemo(
    () => calcDaysPreview(createDepDate, createRetDate),
    [createDepDate, createRetDate]
  );

  const projectedNewExpiry = useMemo(() => {
    if (!selectedMember?.subscription?.endDate || !createPreviewDays) return null;
    const base = new Date(selectedMember.subscription.endDate);
    if (Number.isNaN(base.getTime())) return null;
    const next = new Date(
      Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + createPreviewDays)
    );
    return next.toISOString();
  }, [selectedMember, createPreviewDays]);

  const handleAdminManualCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateModalError(null);
    if (!selectedMember) {
      setCreateModalError("Please search and select an eligible active member.");
      return;
    }
    if (!createDepDate || !createRetDate) {
      setCreateModalError("Departure date and expected return date are required.");
      return;
    }
    if (!createPreviewDays) {
      setCreateModalError("Expected return date cannot precede departure date.");
      return;
    }
    if (createMode === "CREATE_AND_APPROVE" && !confirmDirectApproval) {
      setCreateModalError("Please check the explicit confirmation box before creating and approving immediately.");
      return;
    }

    setBusy(true);
    try {
      const res = await adminCreateOutOfStationAction({
        memberUserId: selectedMember.id,
        departureDate: createDepDate,
        returnDate: createRetDate,
        mode: createMode,
        confirmDirectApproval: createMode === "CREATE_AND_APPROVE" ? confirmDirectApproval : false,
        pickupOrDestination: createDestination || undefined,
        travelReason: createTravelReason || undefined,
        emergencyContactWhileAway: createEmergencyPhone || undefined,
        adminRemarks: createRemarks || undefined,
      });

      if (!res?.success) {
        setCreateModalError(res?.error || "Failed to create Out of Station request.");
      } else {
        setCreateModalOpen(false);
        setFeedback({
          type: "success",
          text:
            res.mode === "CREATE_AND_APPROVE"
              ? `Created and approved ${res.request?.requestNumber} for ${selectedMember.displayName}. Services suspended (${res.suspendedVisitsCount ?? 0} conflicting visit(s) paused) and membership validity updated.`
              : `Created pending Out of Station request ${res.request?.requestNumber} for ${selectedMember.displayName}.`,
        });
        router.refresh();
      }
    } catch (err: any) {
      setCreateModalError(err?.message || "Unexpected error while creating request.");
    } finally {
      setBusy(false);
    }
  };

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (oosFilter !== "ALL" && r.status !== oosFilter) return false;
      if (!q) return true;
      const name = getMemberDisplayName(r.user).toLowerCase();
      const mid = (r.user?.memberProfile?.memberId || "").toLowerCase();
      const rno = (r.requestNumber || "").toLowerCase();
      return name.includes(q) || mid.includes(q) || rno.includes(q);
    });
  }, [requests, oosFilter, searchQuery]);

  const filteredEscorts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return escorts.filter((e) => {
      if (escortFilter !== "ALL" && e.status !== escortFilter) return false;
      if (!q) return true;
      const name = getMemberDisplayName(e.user).toLowerCase();
      const mid = (e.user?.memberProfile?.memberId || "").toLowerCase();
      const eno = (e.escortNumber || "").toLowerCase();
      return name.includes(q) || mid.includes(q) || eno.includes(q);
    });
  }, [escorts, escortFilter, searchQuery]);

  const openApproveModal = (r: any) => {
    setFormDepDate(toInputDate(r.approvedDepartureDate || r.requestedDepartureDate));
    setFormRetDate(toInputDate(r.approvedReturnDate || r.requestedReturnDate));
    setFormRemarks(r.adminRemarks || "");
    setApproveModalReq(r);
  };

  const openModifyModal = (r: any) => {
    setFormDepDate(toInputDate(r.approvedDepartureDate || r.requestedDepartureDate));
    setFormRetDate(toInputDate(r.approvedReturnDate || r.requestedReturnDate));
    setFormRemarks(r.adminRemarks || "");
    setFormReason("");
    setModifyModalReq(r);
  };

  const openRejectModal = (r: any) => {
    setFormReason("");
    setFormRemarks("");
    setRejectModalReq(r);
  };

  const openCancelModal = (r: any) => {
    setFormReason("");
    setCancelModalReq(r);
  };

  const openResumeModal = (r: any) => {
    setFormActualReturnDate(toInputDate(r.actualReturnDate || r.approvedReturnDate));
    setFormAdjustPauseRet(toInputDate(r.approvedReturnDate));
    setFormRemarks("");
    setResumeModalReq(r);
  };

  const openReviewEscort = (e: any) => {
    setEscortDecision("APPROVE");
    setEscortAddOnId(e.addOnId || "");
    setEscortQuotedCharge(e.quotedCharge !== null && e.quotedCharge !== undefined ? String(e.quotedCharge) : "");
    setEscortPickupTime(e.confirmedPickupTime || e.arrivalTime || "");
    setEscortPickupLoc(e.confirmedPickupLocation || e.pickupLocation || "");
    setFormReason("");
    setFormRemarks(e.adminRemarks || "");
    setReviewEscort(e);
  };

  const openAssignEscort = (e: any) => {
    setEscortEmployeeId(e.assignedEmployeeId || "");
    setEscortPickupTime(e.confirmedPickupTime || e.arrivalTime || "");
    setEscortPickupLoc(e.confirmedPickupLocation || e.pickupLocation || "");
    setFormRemarks(e.adminRemarks || "");
    setAssignEscort(e);
  };

  const openProgressEscort = (e: any) => {
    setEscortNextStatus(e.status === "IN_PROGRESS" ? "COMPLETED" : "IN_PROGRESS");
    setEscortCompletionNotes(e.completionRemarks || "");
    setFormRemarks("");
    setProgressEscort(e);
  };

  const runAction = async (fn: () => Promise<any>, closeFn: () => void, okMsg: string) => {
    setFeedback(null);
    setBusy(true);
    try {
      const res = await fn();
      if (!res?.success) {
        setFeedback({ type: "error", text: res?.error || "Action failed." });
      } else {
        setFeedback({ type: "success", text: okMsg });
        closeFn();
        router.refresh();
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Unexpected error occurred." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
            <Plane className="h-6 w-6 text-[#B08A4A]" />
            Out of Station Management
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Review service pause requests, manage validity extensions, verify returns, and dispatch Home Escort staff.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#091329] hover:bg-[#162850] rounded-lg shadow-xs transition-colors"
            >
              <Plus className="h-3.5 w-3.5 text-[#B08A4A]" /> Create Out of Station Request
            </button>
          )}
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh Data
          </button>
        </div>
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
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* 5 Dashboard Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Currently Out of Station</p>
          <p className="text-2xl font-bold text-[#091329] mt-1">{metrics.currentlyOutOfStation}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Awaiting Approval</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">{metrics.awaitingApproval}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Expected Return Soon</p>
          <p className="text-2xl font-bold text-sky-700 mt-1">{metrics.returningSoon}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Pending Return Notifications</p>
          <p className="text-2xl font-bold text-indigo-700 mt-1">{metrics.pendingReturnNotifications}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs col-span-2 md:col-span-1">
          <p className="text-xs font-medium text-slate-500">Pending Home Escort</p>
          <p className="text-2xl font-bold text-[#B08A4A] mt-1">{metrics.pendingEscortRequests}</p>
        </div>
      </div>

      {/* Tabs + Search + Filter */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("OOS")}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 ${
                activeTab === "OOS"
                  ? "bg-[#091329] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <Plane className="h-3.5 w-3.5" />
              Out of Station Requests ({requests.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("ESCORT")}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 ${
                activeTab === "ESCORT"
                  ? "bg-[#091329] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <Car className="h-3.5 w-3.5" />
              Home Escort Requests ({escorts.length})
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Request ID, Member ID or Name..."
                className="pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg w-full sm:w-64 focus:border-[#091329] focus:outline-none"
              />
            </div>

            {activeTab === "OOS" ? (
              <select
                value={oosFilter}
                onChange={(e) => setOosFilter(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="APPROVED_OUT_OF_STATION">Out of Station</option>
                <option value="RETURN_NOTIFIED">Return Notified</option>
                <option value="SERVICES_RESUMED">Services Resumed</option>
                <option value="REJECTED">Rejected</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            ) : (
              <select
                value={escortFilter}
                onChange={(e) => setEscortFilter(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="AWAITING_ASSIGNMENT">Awaiting Assignment</option>
                <option value="EMPLOYEE_ASSIGNED">Employee Assigned</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
                <option value="REJECTED">Rejected</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            )}
          </div>
        </div>

        {/* OOS Table */}
        {activeTab === "OOS" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-4">Request ID</th>
                  <th className="py-3 px-4">Member ID</th>
                  <th className="py-3 px-4">Member Name</th>
                  <th className="py-3 px-4">Package / Type</th>
                  <th className="py-3 px-4">Departure</th>
                  <th className="py-3 px-4">Expected Return</th>
                  <th className="py-3 px-4">Pause Duration</th>
                  <th className="py-3 px-4">Membership Expiry</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Submitted</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-slate-500">
                      No Out of Station requests match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((r) => {
                    const badge = OOS_BADGE[r.status] || {
                      label: r.status,
                      classes: "bg-slate-100 text-slate-700 border-slate-200",
                    };
                    const memberName = getMemberDisplayName(r.user);
                    const memberId = r.user?.memberProfile?.memberId || "—";
                    const pkg = r.subscription?.carePlan?.name || "Care Plan";
                    const variant = r.subscription?.variantType || "";
                    const effectiveDep = r.approvedDepartureDate || r.requestedDepartureDate;
                    const effectiveRet = r.approvedReturnDate || r.requestedReturnDate;
                    const effectiveDays = r.approvedPauseDays ?? r.requestedPauseDays;

                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-semibold text-[#091329]">
                          {r.requestNumber}
                          {r.source === "ADMIN_MANUAL" && (
                            <span className="block text-[10px] font-sans font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 mt-0.5 w-fit">
                              Admin Manual
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{memberId}</td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          <Link
                            href={`/admin/members/${r.userId}`}
                            className="hover:underline text-[#091329]"
                          >
                            {memberName}
                          </Link>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {pkg} {variant ? `(${variant})` : ""}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">{fmtDate(effectiveDep)}</td>
                        <td className="py-3 px-4 whitespace-nowrap">{fmtDate(effectiveRet)}</td>
                        <td className="py-3 px-4 font-semibold">
                          {effectiveDays} day(s)
                          {r.approvedPauseDays && r.approvedPauseDays !== r.requestedPauseDays && (
                            <span className="block text-[10px] font-normal text-slate-500">
                              Req: {r.requestedPauseDays}d
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {r.revisedMembershipExpiry ? (
                            <div>
                              <span className="font-semibold text-emerald-700 block">
                                {fmtDate(r.revisedMembershipExpiry)}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                Orig: {fmtDate(r.originalMembershipExpiry)}
                              </span>
                            </div>
                          ) : (
                            <span>{fmtDate(r.originalMembershipExpiry)}</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full font-semibold border whitespace-nowrap ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                          {fmtDateTime(r.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailReq(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100"
                            title="View Details & History"
                          >
                            <Eye className="h-3.5 w-3.5" /> View
                          </button>

                          {canManage && r.status === "PENDING_APPROVAL" && (
                            <>
                              <button
                                type="button"
                                onClick={() => openApproveModal(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => openRejectModal(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-semibold"
                              >
                                <XCircle className="h-3.5 w-3.5" /> Reject
                              </button>
                            </>
                          )}

                          {canManage &&
                            (r.status === "PENDING_APPROVAL" ||
                              r.status === "APPROVED_OUT_OF_STATION" ||
                              r.status === "RETURN_NOTIFIED") && (
                              <button
                                type="button"
                                onClick={() => openModifyModal(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100"
                              >
                                <Edit3 className="h-3.5 w-3.5" /> Dates
                              </button>
                            )}

                          {canManage &&
                            (r.status === "APPROVED_OUT_OF_STATION" ||
                              r.status === "RETURN_NOTIFIED") && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openResumeModal(r)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#091329] hover:bg-[#162850] text-white font-semibold"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5 text-[#B08A4A]" /> Resume
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openCancelModal(r)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50"
                                >
                                  <Ban className="h-3.5 w-3.5" /> Cancel
                                </button>
                              </>
                            )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ESCORT Table */}
        {activeTab === "ESCORT" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-4">Escort ID</th>
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Arrival</th>
                  <th className="py-3 px-4">Pickup &amp; Destination</th>
                  <th className="py-3 px-4">Assistance Needs</th>
                  <th className="py-3 px-4">Commercial Charge</th>
                  <th className="py-3 px-4">Assigned Staff</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredEscorts.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-500">
                      No Home Escort requests found.
                    </td>
                  </tr>
                ) : (
                  filteredEscorts.map((e) => {
                    const badge = ESCORT_BADGE[e.status] || {
                      label: e.status,
                      classes: "bg-slate-100 text-slate-700 border-slate-200",
                    };
                    return (
                      <tr key={e.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-semibold text-[#091329]">
                          {e.escortNumber}
                          {e.outOfStationRequest && (
                            <span className="block text-[10px] font-normal text-slate-500">
                              Ref: {e.outOfStationRequest.requestNumber}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <Link
                            href={`/admin/members/${e.userId}`}
                            className="font-medium text-[#091329] hover:underline block"
                          >
                            {getMemberDisplayName(e.user)}
                          </Link>
                          <span className="text-[10px] font-mono text-slate-500">
                            {e.user?.memberProfile?.memberId || "—"} • {e.emergencyContactNumber}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {fmtDate(e.arrivalDate)}
                          <span className="block text-[11px] text-slate-500">
                            {e.confirmedPickupTime || e.arrivalTime}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <span className="font-medium text-slate-900 block">
                            {e.confirmedPickupLocation || e.pickupLocation}
                          </span>
                          <span className="text-[11px] text-slate-500 block">
                            &rarr; {e.destinationAddress}
                          </span>
                          {e.travelDetails && (
                            <span className="text-[10px] text-indigo-700">{e.travelDetails}</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          Accomp: {e.accompanyingPersons}
                          {e.luggageAssistance && <span className="block">• Luggage</span>}
                          {e.mobilityAssistance && <span className="block">• Wheelchair / Mobility</span>}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {e.quotedCharge !== null && e.quotedCharge !== undefined ? (
                            <span className="font-semibold text-slate-900">
                              &#8377;{e.quotedCharge} ({e.chargeStatus})
                            </span>
                          ) : (
                            <span className="text-slate-400">Not quoted</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {e.assignedEmployee ? (
                            <div>
                              <span className="font-medium text-slate-900 block">
                                {e.assignedEmployee.firstName} {e.assignedEmployee.lastName}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500">
                                {e.assignedEmployee.employeeId}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-400">Unassigned</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full font-semibold border whitespace-nowrap ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          {canManage && e.status === "PENDING_APPROVAL" && (
                            <button
                              type="button"
                              onClick={() => openReviewEscort(e)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#091329] text-white font-semibold hover:bg-[#162850]"
                            >
                              Review
                            </button>
                          )}
                          {canManage &&
                            ["APPROVED", "AWAITING_ASSIGNMENT", "EMPLOYEE_ASSIGNED", "CONFIRMED"].includes(
                              e.status
                            ) && (
                              <button
                                type="button"
                                onClick={() => openAssignEscort(e)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-indigo-300 text-indigo-800 hover:bg-indigo-50"
                              >
                                <UserCheck className="h-3.5 w-3.5" /> Assign
                              </button>
                            )}
                          {canManage &&
                            ["EMPLOYEE_ASSIGNED", "CONFIRMED", "IN_PROGRESS"].includes(e.status) && (
                              <button
                                type="button"
                                onClick={() => openProgressEscort(e)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                              >
                                Update Status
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
        )}
      </div>

      {/* VIEW DETAILS + HISTORY MODAL */}
      {detailReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-xl overflow-hidden my-8">
            <div className="bg-[#091329] px-5 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">
                  Request {detailReq.requestNumber} — {getMemberDisplayName(detailReq.user)}
                </h3>
                <p className="text-xs text-slate-300">
                  Member ID: {detailReq.user?.memberProfile?.memberId || "—"}
                </p>
              </div>
              <button type="button" onClick={() => setDetailReq(null)} className="p-1 hover:bg-white/10 rounded">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto text-xs">
              <div className="grid sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Requested Period</span>
                  <strong>
                    {fmtDate(detailReq.requestedDepartureDate)} – {fmtDate(detailReq.requestedReturnDate)} ({detailReq.requestedPauseDays}d)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Approved Period</span>
                  <strong>
                    {detailReq.approvedDepartureDate
                      ? `${fmtDate(detailReq.approvedDepartureDate)} – ${fmtDate(detailReq.approvedReturnDate)} (${detailReq.approvedPauseDays}d)`
                      : "Pending Approval"}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Original Expiry</span>
                  <strong>{fmtDate(detailReq.originalMembershipExpiry)}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Revised Expiry</span>
                  <strong className="text-emerald-700">{fmtDate(detailReq.revisedMembershipExpiry)}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Destination / Pickup</span>
                  <strong>{detailReq.pickupOrDestination || "—"}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Source / Created By</span>
                  <strong>
                    {detailReq.source === "ADMIN_MANUAL"
                      ? `Admin Manual (${detailReq.createdByName || "Admin Desk"})`
                      : "Member App"}
                    {detailReq.creationMode ? ` • ${detailReq.creationMode.replace(/_/g, " ")}` : ""}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Travel Reason / Away Phone</span>
                  <strong>
                    {detailReq.travelReason || "—"} / {detailReq.emergencyContactWhileAway || "—"}
                  </strong>
                </div>
                {detailReq.memberRemarks && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500 block">Member Remarks</span>
                    <span>{detailReq.memberRemarks}</span>
                  </div>
                )}
                {detailReq.adminRemarks && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500 block">Admin Remarks</span>
                    <span>{detailReq.adminRemarks}</span>
                  </div>
                )}
                {detailReq.rejectionReason && (
                  <div className="sm:col-span-2 text-rose-700">
                    <span className="font-semibold block">Rejection Reason</span>
                    <span>{detailReq.rejectionReason}</span>
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-bold text-slate-900 mb-2 flex items-center gap-1.5 text-sm">
                  <History className="h-4 w-4 text-[#B08A4A]" /> Audit &amp; Modification History
                </h4>
                {(detailReq.historyLogs?.length || 0) === 0 ? (
                  <p className="text-slate-500">No history entries recorded.</p>
                ) : (
                  <div className="space-y-2">
                    {detailReq.historyLogs.map((h: any) => (
                      <div key={h.id} className="p-3 rounded-lg border border-slate-200 bg-white">
                        <div className="flex justify-between font-semibold text-slate-800">
                          <span>
                            {h.action} ({h.actorType})
                          </span>
                          <span className="text-slate-500 font-normal">{fmtDateTime(h.createdAt)}</span>
                        </div>
                        {h.reason && <p className="text-slate-600 mt-1">Note: {h.reason}</p>}
                        {h.actor && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Actor: {h.actor.name || h.actor.email}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* APPROVE OOS MODAL */}
      {approveModalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="bg-[#091329] px-5 py-4 text-white flex justify-between items-center">
              <h3 className="text-sm font-bold">Approve Out of Station ({approveModalReq.requestNumber})</h3>
              <button type="button" onClick={() => setApproveModalReq(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminApproveOutOfStationAction({
                      requestId: approveModalReq.id,
                      approvedDepartureDate: formDepDate,
                      approvedReturnDate: formRetDate,
                      adminRemarks: formRemarks || undefined,
                    }),
                  () => setApproveModalReq(null),
                  `Approved ${approveModalReq.requestNumber}. Services suspended and validity extended.`
                );
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 text-sky-950">
                Confirming approval pauses regular care visits during the approved period and extends{" "}
                <strong>{getMemberDisplayName(approveModalReq.user)}</strong>&apos;s membership expiry by{" "}
                <strong>{calcDaysPreview(formDepDate, formRetDate) ?? "—"} day(s)</strong>.
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Approved Departure</label>
                  <input
                    type="date"
                    required
                    value={formDepDate}
                    onChange={(e) => setFormDepDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Approved Return</label>
                  <input
                    type="date"
                    required
                    min={formDepDate}
                    value={formRetDate}
                    onChange={(e) => setFormRetDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Admin Remarks</label>
                <textarea
                  rows={2}
                  value={formRemarks}
                  onChange={(e) => setFormRemarks(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setApproveModalReq(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-50"
                >
                  {busy ? "Approving..." : "Confirm Approval"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODIFY DATES MODAL */}
      {modifyModalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="bg-[#091329] px-5 py-4 text-white flex justify-between items-center">
              <h3 className="text-sm font-bold">Modify Dates ({modifyModalReq.requestNumber})</h3>
              <button type="button" onClick={() => setModifyModalReq(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminModifyOutOfStationDatesAction({
                      requestId: modifyModalReq.id,
                      departureDate: formDepDate,
                      returnDate: formRetDate,
                      adminRemarks: formRemarks || undefined,
                      reason: formReason || undefined,
                    }),
                  () => setModifyModalReq(null),
                  `Updated dates for ${modifyModalReq.requestNumber}.`
                );
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Departure Date</label>
                  <input
                    type="date"
                    required
                    value={formDepDate}
                    onChange={(e) => setFormDepDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Return Date</label>
                  <input
                    type="date"
                    required
                    min={formDepDate}
                    value={formRetDate}
                    onChange={(e) => setFormRetDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <p className="text-slate-600">
                New pause duration: <strong>{calcDaysPreview(formDepDate, formRetDate) ?? "—"} day(s)</strong>
              </p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reason for Adjustment</label>
                <input
                  type="text"
                  required
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value)}
                  placeholder="Member requested date change..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Admin Remarks</label>
                <textarea
                  rows={2}
                  value={formRemarks}
                  onChange={(e) => setFormRemarks(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setModifyModalReq(null)} className="px-4 py-2 rounded-lg border border-slate-300">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#091329] text-white font-semibold disabled:opacity-50">
                  {busy ? "Saving..." : "Save Dates"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REJECT MODAL */}
      {rejectModalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="bg-rose-700 px-5 py-4 text-white flex justify-between items-center">
              <h3 className="text-sm font-bold">Reject Request ({rejectModalReq.requestNumber})</h3>
              <button type="button" onClick={() => setRejectModalReq(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminRejectOutOfStationAction({
                      requestId: rejectModalReq.id,
                      rejectionReason: formReason,
                      adminRemarks: formRemarks || undefined,
                    }),
                  () => setRejectModalReq(null),
                  `Rejected ${rejectModalReq.requestNumber}.`
                );
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mandatory Rejection Reason <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value)}
                  placeholder="Explain why this Out of Station request is rejected..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRejectModalReq(null)} className="px-4 py-2 rounded-lg border border-slate-300">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-rose-600 text-white font-semibold disabled:opacity-50">
                  {busy ? "Rejecting..." : "Confirm Reject"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CANCEL APPROVED REQUEST MODAL */}
      {cancelModalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="bg-rose-700 px-5 py-4 text-white flex justify-between items-center">
              <h3 className="text-sm font-bold">Cancel Out of Station ({cancelModalReq.requestNumber})</h3>
              <button type="button" onClick={() => setCancelModalReq(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminCancelOutOfStationAction({
                      requestId: cancelModalReq.id,
                      cancellationReason: formReason || undefined,
                    }),
                  () => setCancelModalReq(null),
                  `Cancelled ${cancelModalReq.requestNumber} and recalculated membership validity.`
                );
              }}
              className="p-5 space-y-4 text-xs"
            >
              <p className="text-slate-700">
                Cancelling reverses the pause extension associated with {cancelModalReq.requestNumber} and reactivates regular care scheduling.
              </p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cancellation Reason</label>
                <textarea
                  rows={2}
                  required
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCancelModalReq(null)} className="px-4 py-2 rounded-lg border border-slate-300">
                  Back
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-rose-600 text-white font-semibold disabled:opacity-50">
                  {busy ? "Cancelling..." : "Cancel Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VERIFY RETURN & RESUME SERVICES MODAL */}
      {resumeModalReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="bg-[#091329] px-5 py-4 text-white flex justify-between items-center">
              <h3 className="text-sm font-bold">Verify Return &amp; Resume Services ({resumeModalReq.requestNumber})</h3>
              <button type="button" onClick={() => setResumeModalReq(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminApproveServiceResumptionAction({
                      requestId: resumeModalReq.id,
                      actualReturnDate: formActualReturnDate || undefined,
                      adjustedPauseReturnDate: formAdjustPauseRet || undefined,
                      adminRemarks: formRemarks || undefined,
                    }),
                  () => setResumeModalReq(null),
                  `Services resumed for ${resumeModalReq.requestNumber}.`
                );
              }}
              className="p-5 space-y-4 text-xs"
            >
              {resumeModalReq.returnInstructions && (
                <div className="bg-indigo-50 border border-indigo-200 p-3 rounded-lg text-indigo-950">
                  <strong>Member Return Note:</strong> {resumeModalReq.returnInstructions}
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Actual Return Date</label>
                <input
                  type="date"
                  required
                  value={formActualReturnDate}
                  onChange={(e) => setFormActualReturnDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Approved Pause Return Date (Adjust if member returned early/late)
                </label>
                <input
                  type="date"
                  value={formAdjustPauseRet}
                  onChange={(e) => setFormAdjustPauseRet(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Admin Remarks</label>
                <textarea
                  rows={2}
                  value={formRemarks}
                  onChange={(e) => setFormRemarks(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResumeModalReq(null)} className="px-4 py-2 rounded-lg border border-slate-300">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#091329] text-white font-semibold disabled:opacity-50">
                  {busy ? "Resuming..." : "Authorize Resumption"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REVIEW ESCORT MODAL */}
      {reviewEscort && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="bg-[#091329] px-5 py-4 text-white flex justify-between items-center">
              <h3 className="text-sm font-bold">Review Home Escort ({reviewEscort.escortNumber})</h3>
              <button type="button" onClick={() => setReviewEscort(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminReviewEscortAction({
                      escortId: reviewEscort.id,
                      decision: escortDecision,
                      rejectionReason: escortDecision === "REJECT" ? formReason : undefined,
                      addOnId: escortDecision === "APPROVE" && escortAddOnId ? escortAddOnId : undefined,
                      quotedCharge:
                        escortDecision === "APPROVE" && escortQuotedCharge !== ""
                          ? Number(escortQuotedCharge)
                          : undefined,
                      confirmedPickupTime: escortDecision === "APPROVE" ? escortPickupTime : undefined,
                      confirmedPickupLocation: escortDecision === "APPROVE" ? escortPickupLoc : undefined,
                      adminRemarks: formRemarks || undefined,
                    }),
                  () => setReviewEscort(null),
                  `Home Escort ${reviewEscort.escortNumber} updated.`
                );
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEscortDecision("APPROVE")}
                  className={`flex-1 py-2 rounded-lg font-semibold border ${
                    escortDecision === "APPROVE"
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-white text-slate-700 border-slate-300"
                  }`}
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => setEscortDecision("REJECT")}
                  className={`flex-1 py-2 rounded-lg font-semibold border ${
                    escortDecision === "REJECT"
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-white text-slate-700 border-slate-300"
                  }`}
                >
                  Reject
                </button>
              </div>

              {escortDecision === "APPROVE" ? (
                <>
                  {addOns.length > 0 && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Link Existing Add-On Service (Optional)
                      </label>
                      <select
                        value={escortAddOnId}
                        onChange={(e) => setEscortAddOnId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                      >
                        <option value="">None (Manual Quote)</option>
                        {addOns.map((a: any) => (
                          <option key={a.id} value={a.id}>
                            {a.name} (&#8377;{a.price})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Quoted Charge (INR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={escortQuotedCharge}
                        onChange={(e) => setEscortQuotedCharge(e.target.value)}
                        placeholder="Optional / 0 if waived"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Confirmed Pickup Time
                      </label>
                      <input
                        type="text"
                        value={escortPickupTime}
                        onChange={(e) => setEscortPickupTime(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Confirmed Pickup Location
                    </label>
                    <input
                      type="text"
                      value={escortPickupLoc}
                      onChange={(e) => setEscortPickupLoc(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Rejection Reason <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={formReason}
                    onChange={(e) => setFormReason(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Admin Remarks</label>
                <textarea
                  rows={2}
                  value={formRemarks}
                  onChange={(e) => setFormRemarks(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setReviewEscort(null)} className="px-4 py-2 rounded-lg border border-slate-300">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#091329] text-white font-semibold disabled:opacity-50">
                  {busy ? "Saving..." : "Submit Decision"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN EMPLOYEE TO ESCORT MODAL */}
      {assignEscort && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="bg-[#091329] px-5 py-4 text-white flex justify-between items-center">
              <h3 className="text-sm font-bold">Assign Escort Staff ({assignEscort.escortNumber})</h3>
              <button type="button" onClick={() => setAssignEscort(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminAssignEscortEmployeeAction({
                      escortId: assignEscort.id,
                      employeeId: escortEmployeeId,
                      confirmedPickupTime: escortPickupTime || undefined,
                      confirmedPickupLocation: escortPickupLoc || undefined,
                      adminRemarks: formRemarks || undefined,
                    }),
                  () => setAssignEscort(null),
                  `Assigned employee to ${assignEscort.escortNumber}.`
                );
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Select Employee <span className="text-rose-600">*</span>
                </label>
                <select
                  required
                  value={escortEmployeeId}
                  onChange={(e) => setEscortEmployeeId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="">Choose an active staff member...</option>
                  {employees.map((emp: any) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.firstName} {emp.lastName} ({emp.employeeId} — {emp.designation})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pickup Time</label>
                  <input
                    type="text"
                    value={escortPickupTime}
                    onChange={(e) => setEscortPickupTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pickup Location</label>
                  <input
                    type="text"
                    value={escortPickupLoc}
                    onChange={(e) => setEscortPickupLoc(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAssignEscort(null)} className="px-4 py-2 rounded-lg border border-slate-300">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#091329] text-white font-semibold disabled:opacity-50">
                  {busy ? "Assigning..." : "Confirm Assignment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN ESCORT PROGRESS MODAL */}
      {progressEscort && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="bg-[#091329] px-5 py-4 text-white flex justify-between items-center">
              <h3 className="text-sm font-bold">Update Escort Progress ({progressEscort.escortNumber})</h3>
              <button type="button" onClick={() => setProgressEscort(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminUpdateEscortStatusAction({
                      escortId: progressEscort.id,
                      status: escortNextStatus,
                      completionRemarks: escortCompletionNotes || undefined,
                    }),
                  () => setProgressEscort(null),
                  `Updated ${progressEscort.escortNumber} to ${escortNextStatus}.`
                );
              }}
              className="p-5 space-y-4 text-xs"
            >
              <div>
                <label className="block font-semibold text-slate-700 mb-1">New Status</label>
                <select
                  value={escortNextStatus}
                  onChange={(e) => setEscortNextStatus(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white"
                >
                  <option value="CONFIRMED">Confirmed</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Completion / Status Remarks</label>
                <textarea
                  rows={2}
                  value={escortCompletionNotes}
                  onChange={(e) => setEscortCompletionNotes(e.target.value)}
                  placeholder="Safely dropped home / remarks..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setProgressEscort(null)} className="px-4 py-2 rounded-lg border border-slate-300">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold disabled:opacity-50">
                  {busy ? "Updating..." : "Update Status"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN MANUAL OUT OF STATION REQUEST CREATION MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-xl overflow-hidden my-8">
            <div className="bg-[#091329] px-5 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Plane className="h-4 w-4 text-[#B08A4A]" />
                  Create Out of Station Request (Admin Manual)
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Create a temporary suspension request on behalf of an eligible active member.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="p-1 hover:bg-white/10 rounded"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleAdminManualCreate}
              className="p-5 space-y-5 max-h-[82vh] overflow-y-auto text-xs"
            >
              {createModalError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-900 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{createModalError}</span>
                </div>
              )}

              {/* STEP 1: MEMBER SEARCH & SELECTION */}
              <div className="space-y-3">
                <label className="block font-bold text-[#091329] text-sm">
                  1. Select Eligible Member <span className="text-rose-600">*</span>
                </label>

                {selectedMember ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#091329] bg-white px-2 py-0.5 rounded border border-emerald-200">
                            {selectedMember.memberId || "NO-MID"}
                          </span>
                          <span className="text-sm font-bold text-slate-900">
                            {selectedMember.displayName}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            {selectedMember.subscription?.status}
                          </span>
                        </div>
                        <p className="text-slate-600 mt-1 flex flex-wrap items-center gap-3">
                          {selectedMember.mobileNumber && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="h-3 w-3" /> {selectedMember.mobileNumber}
                            </span>
                          )}
                          <span>
                            Plan:{" "}
                            <strong>
                              {selectedMember.subscription?.planName}{" "}
                              {selectedMember.subscription?.variantType
                                ? `(${selectedMember.subscription.variantType})`
                                : ""}
                            </strong>
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMember(null);
                          setCreateModalError(null);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50"
                      >
                        Change Member
                      </button>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-2 pt-2 border-t border-emerald-200/70">
                      <div>
                        <span className="text-slate-500 block">Current Effective Expiry Date</span>
                        <strong className="text-[#091329] text-sm">
                          {fmtDate(selectedMember.subscription?.endDate)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Original Baseline Expiry</span>
                        <strong className="text-slate-700">
                          {fmtDate(selectedMember.subscription?.originalEndDate)}
                        </strong>
                      </div>
                    </div>

                    {selectedMember.activeOrPendingOosCount > 0 && (
                      <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 font-medium">
                        Note: This member currently has {selectedMember.activeOrPendingOosCount} pending/active Out of Station request(s). Overlapping dates will be blocked automatically.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="relative">
                      <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={memberSearchTerm}
                        onChange={(e) => setMemberSearchTerm(e.target.value)}
                        placeholder="Search by Member ID (e.g., SECD1017SOYA), Name, or Mobile Number..."
                        className="w-full pl-9 pr-9 py-2 rounded-lg border border-slate-300 text-xs focus:border-[#091329] focus:outline-none"
                      />
                      {searchingMembers && (
                        <Loader2 className="h-4 w-4 text-slate-400 animate-spin absolute right-3 top-2.5" />
                      )}
                    </div>

                    <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-slate-50/40">
                      {memberResults.length === 0 ? (
                        <div className="p-4 text-center text-slate-500">
                          {searchingMembers
                            ? "Searching active members..."
                            : "No matching active members found."}
                        </div>
                      ) : (
                        memberResults.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            disabled={!m.isEligible}
                            onClick={() => {
                              setSelectedMember(m);
                              setCreateEmergencyPhone(m.mobileNumber || "");
                              setCreateModalError(null);
                            }}
                            className={`w-full text-left p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
                              m.isEligible
                                ? "hover:bg-sky-50/80 cursor-pointer bg-white"
                                : "bg-slate-100/80 opacity-60 cursor-not-allowed"
                            }`}
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono font-bold text-[#091329]">
                                  {m.memberId || "—"}
                                </span>
                                <span className="font-semibold text-slate-900">
                                  {m.displayName}
                                </span>
                                {m.mobileNumber && (
                                  <span className="text-slate-500">• {m.mobileNumber}</span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {m.isEligible
                                  ? `${m.subscription?.planName} (${m.subscription?.variantType || "—"}) • Effective Expiry: ${fmtDate(m.subscription?.endDate)}`
                                  : m.ineligibleReason}
                              </p>
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 self-start sm:self-center ${
                                m.isEligible
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : "bg-slate-200 text-slate-600 border-slate-300"
                              }`}
                            >
                              {m.isEligible ? "Select" : "Ineligible"}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* STEP 2: REQUEST DETAILS */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <label className="block font-bold text-[#091329] text-sm">
                  2. Suspension Dates &amp; Details
                </label>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Departure Date <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={createDepDate}
                      onChange={(e) => setCreateDepDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Expected Return Date <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      min={createDepDate || undefined}
                      value={createRetDate}
                      onChange={(e) => setCreateRetDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                </div>

                {createPreviewDays !== null && (
                  <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 text-sky-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span>
                      Inclusive pause duration: <strong>{createPreviewDays} calendar day(s)</strong>
                    </span>
                    {selectedMember?.subscription?.endDate && createMode === "CREATE_AND_APPROVE" && projectedNewExpiry && (
                      <span className="text-emerald-800 font-semibold">
                        Projected Revised Expiry: {fmtDate(selectedMember.subscription.endDate)} &rarr;{" "}
                        {fmtDate(projectedNewExpiry)}
                      </span>
                    )}
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Reason for Travel (Optional)
                    </label>
                    <input
                      type="text"
                      value={createTravelReason}
                      onChange={(e) => setCreateTravelReason(e.target.value)}
                      placeholder="Family visit, medical travel, etc."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Emergency Contact While Away (Optional)
                    </label>
                    <input
                      type="text"
                      value={createEmergencyPhone}
                      onChange={(e) => setCreateEmergencyPhone(e.target.value)}
                      placeholder="+91..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Destination / Location Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={createDestination}
                    onChange={(e) => setCreateDestination(e.target.value)}
                    placeholder="Optional destination or coordinator note"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Additional Administrative Remarks (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={createRemarks}
                    onChange={(e) => setCreateRemarks(e.target.value)}
                    placeholder="Phone call confirmation details, sponsor instructions, or operational notes..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>

              {/* STEP 3: CREATION MODE */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <label className="block font-bold text-[#091329] text-sm">
                  3. Creation Mode <span className="text-rose-600">*</span>
                </label>

                <div className="grid sm:grid-cols-2 gap-3">
                  <label
                    className={`rounded-xl border p-3.5 cursor-pointer transition-colors ${
                      createMode === "PENDING"
                        ? "border-[#091329] bg-slate-50 ring-1 ring-[#091329]"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="oosCreateMode"
                        checked={createMode === "PENDING"}
                        onChange={() => {
                          setCreateMode("PENDING");
                          setConfirmDirectApproval(false);
                        }}
                        className="mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-900 block">
                          Option A: Create as Pending Approval
                        </span>
                        <span className="text-[11px] text-slate-600 block mt-1">
                          Creates the request without suspending services or extending validity yet. Can be reviewed later.
                        </span>
                      </div>
                    </div>
                  </label>

                  <label
                    className={`rounded-xl border p-3.5 cursor-pointer transition-colors ${
                      createMode === "CREATE_AND_APPROVE"
                        ? "border-emerald-700 bg-emerald-50/50 ring-1 ring-emerald-700"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="oosCreateMode"
                        checked={createMode === "CREATE_AND_APPROVE"}
                        onChange={() => setCreateMode("CREATE_AND_APPROVE")}
                        className="mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-slate-900 block">
                          Option B: Create and Approve
                        </span>
                        <span className="text-[11px] text-slate-600 block mt-1">
                          Atomically creates, approves, pauses scheduled visits, extends membership validity, and notifies member.
                        </span>
                      </div>
                    </div>
                  </label>
                </div>

                {createMode === "CREATE_AND_APPROVE" && (
                  <label className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmDirectApproval}
                      onChange={(e) => setConfirmDirectApproval(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span className="text-amber-950">
                      <strong className="block">Explicit Confirmation Required</strong>
                      I confirm creating and immediately approving this Out of Station request
                      {createPreviewDays ? ` (${createPreviewDays} calendar day(s))` : ""}, suspending routine scheduled visits during the approved period, and extending the member&apos;s effective expiry date accordingly.
                    </span>
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    busy ||
                    !selectedMember ||
                    !createPreviewDays ||
                    (createMode === "CREATE_AND_APPROVE" && !confirmDirectApproval)
                  }
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#091329] hover:bg-[#162850] text-white font-semibold disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4 text-[#B08A4A]" />
                  {busy
                    ? "Processing..."
                    : createMode === "CREATE_AND_APPROVE"
                    ? "Confirm, Create & Approve"
                    : "Create Pending Request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
