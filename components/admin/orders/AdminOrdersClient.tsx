"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Package,
  RefreshCw,
  ExternalLink,
  CalendarDays,
} from "lucide-react";
import type {
  UnifiedAdminOrderRow,
  AdminApplicationRow,
} from "@/lib/services/orders/approval";
import {
  adminApproveMembershipOrderAction,
  adminRejectMembershipOrderAction,
  adminApproveAddOnOrderAction,
  adminRejectAddOnOrderAction,
} from "@/app/actions/orders";
import {
  adminApproveApplicationAction,
  adminRejectApplicationAction,
} from "@/app/actions/applications";
import { APPLICATION_STATUS_LABELS } from "@/lib/services/applications/constants";

function formatINR(amount: number) {
  return `₹${Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function StatusBadge({ label, variant }: { label: string; variant: "emerald" | "amber" | "rose" | "slate" | "blue" }) {
  const styles = {
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    amber: "bg-amber-50 text-amber-800 border-amber-200",
    rose: "bg-rose-50 text-rose-700 border-rose-200",
    slate: "bg-slate-100 text-slate-700 border-slate-200",
    blue: "bg-sky-50 text-sky-700 border-sky-200",
  }[variant];

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${styles}`}>
      {label}
    </span>
  );
}

function mapApprovalBadge(status: string) {
  if (status === "APPROVED") return <StatusBadge label="Approved" variant="emerald" />;
  if (status === "PENDING_APPROVAL") return <StatusBadge label="Pending Approval" variant="amber" />;
  if (status === "PARTIAL_PENDING") return <StatusBadge label="Partial Approval Pending" variant="amber" />;
  if (status === "REJECTED") return <StatusBadge label="Rejected" variant="rose" />;
  if (status === "AWAITING_PAYMENT") return <StatusBadge label="Awaiting Payment" variant="slate" />;
  return <StatusBadge label={status} variant="slate" />;
}

export function AdminOrdersClient({
  initialOrders,
  initialApplications = [],
  canApprove,
}: {
  initialOrders: UnifiedAdminOrderRow[];
  initialApplications?: AdminApplicationRow[];
  canApprove: boolean;
}) {
  const router = useRouter();
  const [sectionTab, setSectionTab] = useState<"APPLICATIONS" | "ORDERS">("APPLICATIONS");
  const [orders, setOrders] = useState<UnifiedAdminOrderRow[]>(initialOrders);
  const [applications, setApplications] = useState<AdminApplicationRow[]>(initialApplications);
  const [appFilter, setAppFilter] = useState<
    "PENDING_REVIEW" | "APPROVED_PENDING_PAYMENT" | "PAYMENT_SUCCESSFUL" | "REJECTED" | "ALL"
  >("PENDING_REVIEW");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"ALL" | "PENDING_APPROVAL" | "PAID" | "ACTIVE">("ALL");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [rejectModal, setRejectModal] = useState<{
    kind: "SUBSCRIPTION" | "ADDON" | "APPLICATION";
    id: string;
    title: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const pendingReviewAppsCount = applications.filter((a) =>
    ["SUBMITTED", "UNDER_REVIEW", "ADDITIONAL_INFO_REQUIRED", "MODIFIED_PENDING_ACKNOWLEDGEMENT"].includes(
      a.status
    )
  ).length;

  const filteredApplications = applications.filter((app) => {
    if (appFilter === "PENDING_REVIEW") {
      if (
        ![
          "SUBMITTED",
          "UNDER_REVIEW",
          "ADDITIONAL_INFO_REQUIRED",
          "MODIFIED_PENDING_ACKNOWLEDGEMENT",
        ].includes(app.status)
      ) {
        return false;
      }
    } else if (appFilter === "APPROVED_PENDING_PAYMENT") {
      if (!["APPROVED_PENDING_PAYMENT", "PAYMENT_PROCESSING"].includes(app.status)) {
        return false;
      }
    } else if (appFilter !== "ALL" && app.status !== appFilter) {
      return false;
    }

    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      app.applicationNumber.toLowerCase().includes(q) ||
      app.applicantName.toLowerCase().includes(q) ||
      app.applicantEmail.toLowerCase().includes(q) ||
      (app.memberId || "").toLowerCase().includes(q) ||
      app.planName.toLowerCase().includes(q) ||
      app.addOns.some((a) => a.name.toLowerCase().includes(q))
    );
  });

  const handleQuickApproveApp = async (appId: string) => {
    setBusyKey(`app:${appId}`);
    setFeedback(null);
    const res = await adminApproveApplicationAction(appId);
    setBusyKey(null);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error || "Application approval failed." });
      return;
    }
    setApplications((prev) =>
      prev.map((a) =>
        a.id === appId
          ? { ...a, status: "APPROVED_PENDING_PAYMENT", approvedTotal: a.proposedTotal }
          : a
      )
    );
    setFeedback({
      type: "ok",
      text: "Application approved! Status set to Approved — Payment Pending and applicant notified.",
    });
    router.refresh();
  };

  const pendingApprovalsCount = orders.filter(
    (o) =>
      o.membershipApprovalStatus === "PENDING_APPROVAL" ||
      o.addOnApprovalStatus === "PENDING_APPROVAL" ||
      o.addOnApprovalStatus === "PARTIAL_PENDING"
  ).length;

  const filteredOrders = orders.filter((o) => {
    if (filter === "PENDING_APPROVAL") {
      const hasPending =
        o.membershipApprovalStatus === "PENDING_APPROVAL" ||
        o.addOnApprovalStatus === "PENDING_APPROVAL" ||
        o.addOnApprovalStatus === "PARTIAL_PENDING";
      if (!hasPending) return false;
    } else if (filter === "PAID" && o.paymentStatus !== "PAID") {
      return false;
    } else if (filter === "ACTIVE" && o.serviceActivationStatus !== "ACTIVE") {
      return false;
    }

    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      o.orderRef.toLowerCase().includes(q) ||
      o.memberName.toLowerCase().includes(q) ||
      (o.memberId || "").toLowerCase().includes(q) ||
      o.memberEmail.toLowerCase().includes(q) ||
      (o.membershipPackage || "").toLowerCase().includes(q) ||
      o.addOns.some(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.purchaseNumber.toLowerCase().includes(q)
      )
    );
  });

  const handleApproveMembership = async (subId: string) => {
    setBusyKey(`sub:${subId}`);
    setFeedback(null);
    const res = await adminApproveMembershipOrderAction(subId);
    setBusyKey(null);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error || "Approval failed." });
      return;
    }
    setOrders((prev) =>
      prev.map((row) =>
        row.subscriptionId === subId
          ? {
              ...row,
              membershipApprovalStatus: "APPROVED",
              serviceActivationStatus: "ACTIVE",
            }
          : row
      )
    );
    setFeedback({ type: "ok", text: "Membership approved, activated, and member notified." });
    router.refresh();
  };

  const handleApproveAddOn = async (purchaseId: string) => {
    setBusyKey(`addon:${purchaseId}`);
    setFeedback(null);
    const res = await adminApproveAddOnOrderAction(purchaseId);
    setBusyKey(null);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error || "Add-on approval failed." });
      return;
    }
    setOrders((prev) =>
      prev.map((row) => {
        if (!row.addOns.some((a) => a.id === purchaseId)) return row;
        const nextAddOns = row.addOns.map((a) =>
          a.id === purchaseId
            ? { ...a, approvalStatus: "APPROVED", status: "ACTIVE" }
            : a
        );
        const allApproved = nextAddOns.every((a) => a.approvalStatus === "APPROVED");
        const anyPending = nextAddOns.some((a) => a.approvalStatus === "PENDING_APPROVAL");
        return {
          ...row,
          addOns: nextAddOns,
          addOnApprovalStatus: allApproved ? "APPROVED" : anyPending ? "PARTIAL_PENDING" : "MIXED",
        };
      })
    );
    setFeedback({ type: "ok", text: "Add-on service approved, activated, and member notified." });
    router.refresh();
  };

  const submitReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModal || !rejectReason.trim()) return;
    const { kind, id } = rejectModal;
    setBusyKey(`${kind}:${id}`);
    setFeedback(null);

    const res =
      kind === "SUBSCRIPTION"
        ? await adminRejectMembershipOrderAction(id, rejectReason)
        : kind === "APPLICATION"
        ? await adminRejectApplicationAction(id, rejectReason)
        : await adminRejectAddOnOrderAction(id, rejectReason);

    setBusyKey(null);
    if (!res.success) {
      setFeedback({ type: "err", text: res.error || "Rejection failed." });
      return;
    }
    if (kind === "APPLICATION") {
      setApplications((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: "REJECTED" } : a))
      );
    }
    setRejectModal(null);
    setRejectReason("");
    setFeedback({ type: "ok", text: "Order rejection recorded and member notified." });
    router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
            <Package className="h-6 w-6 text-[#091329]" /> Orders &amp; Approval Queue
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Track Payment, Membership Approval, Add-On Approval, Service Activation, Staff Assignment, and Fulfilment independently.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/add-ons"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <CalendarDays className="h-3.5 w-3.5" /> Add-On Catalog &amp; Scheduling
          </Link>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#091329] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#162850]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-xs font-medium text-amber-800 flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" /> Applications Pending Review
          </p>
          <p className="text-2xl font-bold text-amber-900 mt-1">{pendingReviewAppsCount}</p>
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4">
          <p className="text-xs font-medium text-sky-800">Approved (Payment Pending)</p>
          <p className="text-2xl font-bold text-sky-900 mt-1">
            {applications.filter((a) => ["APPROVED_PENDING_PAYMENT", "PAYMENT_PROCESSING"].includes(a.status)).length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Order Post-Pay Approvals</p>
          <p className="text-2xl font-bold text-[#091329] mt-1">{pendingApprovalsCount}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
          <p className="text-xs font-medium text-emerald-800">Paid &amp; Active Orders</p>
          <p className="text-2xl font-bold text-emerald-900 mt-1">
            {orders.filter((o) => o.paymentStatus === "PAID").length}
          </p>
        </div>
      </div>

      {/* Primary Tabs: Applications vs Orders */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setSectionTab("APPLICATIONS")}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
            sectionTab === "APPLICATIONS"
              ? "bg-[#091329] text-white"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          Membership Applications ({applications.length})
          {pendingReviewAppsCount > 0 ? ` · ${pendingReviewAppsCount} Needs Review` : ""}
        </button>
        <button
          type="button"
          onClick={() => setSectionTab("ORDERS")}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
            sectionTab === "ORDERS"
              ? "bg-[#091329] text-white"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          Invoices &amp; Order Fulfilment ({orders.length})
        </button>
      </div>

      {sectionTab === "APPLICATIONS" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search APP-..., Applicant Name, Email, Package..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs outline-none focus:border-[#091329]"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "PENDING_REVIEW", label: `Pending Review (${pendingReviewAppsCount})` },
                  { id: "APPROVED_PENDING_PAYMENT", label: "Payment Pending" },
                  { id: "PAYMENT_SUCCESSFUL", label: "Paid" },
                  { id: "REJECTED", label: "Rejected" },
                  { id: "ALL", label: "All Applications" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAppFilter(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    appFilter === t.id
                      ? "bg-[#091329] text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-[1100px] w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Application Ref</th>
                  <th className="px-4 py-3">Applicant</th>
                  <th className="px-4 py-3">Selected Membership</th>
                  <th className="px-4 py-3">Selected Add-Ons</th>
                  <th className="px-4 py-3">Proposed / Approved Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredApplications.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No matching membership applications found.
                    </td>
                  </tr>
                ) : (
                  filteredApplications.map((app) => (
                    <tr key={app.id} className="hover:bg-slate-50/70 align-top">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <p className="font-mono font-bold text-[#091329]">{app.applicationNumber}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {app.submittedAt ? new Date(app.submittedAt).toLocaleDateString("en-GB") : "Draft"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/admin/applications/${app.id}`}
                          className="font-semibold text-[#091329] hover:underline"
                        >
                          {app.applicantName}
                        </Link>
                        <p className="text-[11px] text-slate-500">{app.applicantEmail}</p>
                        {app.applicantPhone && (
                          <p className="text-[11px] text-slate-500">{app.applicantPhone}</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">{app.planName}</p>
                        <p className="text-[11px] text-slate-500">
                          {app.variantType} · {app.durationMonths} Month(s)
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        {app.addOns.length === 0 ? (
                          <span className="text-slate-400">None</span>
                        ) : (
                          <ul className="space-y-1">
                            {app.addOns.map((ao) => (
                              <li key={ao.id} className="text-[11px] text-slate-700">
                                {ao.name} ({ao.durationMonths ? `${ao.durationMonths}M` : ao.totalHoursPurchased ? `${ao.totalHoursPurchased}h` : `Qty ${ao.quantity}`})
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap font-bold text-[#091329]">
                        {formatINR(app.approvedTotal ?? app.proposedTotal)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge
                          label={APPLICATION_STATUS_LABELS[app.status] || app.status}
                          variant={
                            app.status === "PAYMENT_SUCCESSFUL"
                              ? "emerald"
                              : app.status === "APPROVED_PENDING_PAYMENT" || app.status === "PAYMENT_PROCESSING"
                              ? "blue"
                              : app.status === "REJECTED" || app.status === "CANCELLED"
                              ? "rose"
                              : "amber"
                          }
                        />
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex flex-wrap gap-1.5">
                          <Link
                            href={`/admin/applications/${app.id}`}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                          >
                            Review Details
                          </Link>
                          {canApprove &&
                            ["SUBMITTED", "UNDER_REVIEW"].includes(app.status) && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyKey === `app:${app.id}`}
                                  onClick={() => handleQuickApproveApp(app.id)}
                                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3 w-3" /> Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRejectModal({
                                      kind: "APPLICATION",
                                      id: app.id,
                                      title: `${app.applicationNumber} (${app.applicantName})`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                                >
                                  <XCircle className="h-3 w-3" /> Reject
                                </button>
                              </>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border p-3.5 text-sm font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Search & Filters (Orders Tab) */}
      {sectionTab === "ORDERS" && (
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Order Ref, Member ID, Name, Package, or AON-..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs outline-none focus:border-[#091329]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "ALL", label: "All Orders" },
                { id: "PENDING_APPROVAL", label: `Pending Approval (${pendingApprovalsCount})` },
                { id: "PAID", label: "Paid" },
                { id: "ACTIVE", label: "Active" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  filter === tab.id
                    ? "bg-[#091329] text-white"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[1300px] w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Order Ref &amp; Dates</th>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Membership Plan</th>
                <th className="px-4 py-3">Add-On Services</th>
                <th className="px-4 py-3">Payment Status</th>
                <th className="px-4 py-3">Membership Approval</th>
                <th className="px-4 py-3">Add-On Approval</th>
                <th className="px-4 py-3">Activation &amp; Fulfilment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No matching orders found.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((row) => (
                  <tr key={row.invoiceId} className="hover:bg-slate-50/70 align-top">
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <p className="font-mono font-bold text-[#091329]">{row.orderRef}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Total: <strong>{formatINR(row.totalAmount)}</strong>
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Submitted: {new Date(row.submittedAt).toLocaleDateString("en-GB")}
                      </p>
                      {row.paidAt && (
                        <p className="text-[10px] text-emerald-700">
                          Paid: {new Date(row.paidAt).toLocaleDateString("en-GB")}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3.5">
                      <Link
                        href={`/admin/members/${row.userId}`}
                        className="font-semibold text-[#091329] hover:underline flex items-center gap-1"
                      >
                        {row.memberName} <ExternalLink className="h-3 w-3" />
                      </Link>
                      <p className="font-mono text-[11px] text-slate-500">
                        {row.memberId || "Pending MID"}
                      </p>
                      <p className="text-[11px] text-slate-500">{row.memberEmail}</p>
                    </td>

                    <td className="px-4 py-3.5">
                      {row.membershipPackage ? (
                        <>
                          <p className="font-semibold text-slate-900">{row.membershipPackage}</p>
                          <p className="text-[11px] text-slate-500">
                            {row.membershipVariant || "SINGLE"} ·{" "}
                            {row.membershipDurationMonths || 1}M
                          </p>
                        </>
                      ) : (
                        <span className="text-slate-400">Add-On Only</span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 min-w-[260px]">
                      {row.addOns.length === 0 ? (
                        <span className="text-slate-400">None</span>
                      ) : (
                        <div className="space-y-2">
                          {row.addOns.map((a) => (
                            <div
                              key={a.id}
                              className="rounded-lg border border-slate-200 bg-white p-2 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800">{a.name}</span>
                                <span className="font-mono text-[10px] text-slate-500">
                                  {a.purchaseNumber}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-[11px] text-slate-500">
                                <span>
                                  {a.durationMonths
                                    ? `${a.durationMonths}M`
                                    : a.totalHoursPurchased
                                    ? `${a.totalHoursPurchased}h`
                                    : `Qty ${a.quantity}`}{" "}
                                  · {formatINR(a.totalAmount)}
                                </span>
                                {mapApprovalBadge(a.approvalStatus)}
                              </div>
                              {canApprove &&
                                a.approvalStatus === "PENDING_APPROVAL" &&
                                a.paymentStatus === "PAID" && (
                                  <div className="flex gap-1.5 pt-1">
                                    <button
                                      type="button"
                                      disabled={busyKey === `addon:${a.id}`}
                                      onClick={() => handleApproveAddOn(a.id)}
                                      className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                    >
                                      <CheckCircle2 className="h-3 w-3" /> Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRejectModal({
                                          kind: "ADDON",
                                          id: a.id,
                                          title: `${a.name} (${a.purchaseNumber})`,
                                        })
                                      }
                                      className="inline-flex items-center justify-center gap-1 rounded border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                                    >
                                      <XCircle className="h-3 w-3" /> Reject
                                    </button>
                                  </div>
                                )}
                            </div>
                          ))}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {row.paymentStatus === "PAID" ? (
                        <StatusBadge label="PAID" variant="emerald" />
                      ) : row.paymentStatus === "VERIFICATION_PENDING" ? (
                        <StatusBadge label="Verification Pending" variant="amber" />
                      ) : (
                        <StatusBadge label={row.paymentStatus} variant="slate" />
                      )}
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap space-y-2">
                      <div>{mapApprovalBadge(row.membershipApprovalStatus)}</div>
                      {canApprove &&
                        row.subscriptionId &&
                        row.membershipApprovalStatus === "PENDING_APPROVAL" &&
                        row.paymentStatus === "PAID" && (
                          <div className="flex gap-1.5 pt-1">
                            <button
                              type="button"
                              disabled={busyKey === `sub:${row.subscriptionId}`}
                              onClick={() => handleApproveMembership(row.subscriptionId!)}
                              className="inline-flex items-center gap-1 rounded bg-[#091329] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#162850] disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setRejectModal({
                                  kind: "SUBSCRIPTION",
                                  id: row.subscriptionId!,
                                  title: `${row.membershipPackage || "Membership"} (${row.memberName})`,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-rose-200 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              <XCircle className="h-3 w-3" /> Reject
                            </button>
                          </div>
                        )}
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {mapApprovalBadge(row.addOnApprovalStatus)}
                    </td>

                    <td className="px-4 py-3.5 space-y-1.5">
                      <div>
                        <StatusBadge
                          label={`Service: ${row.serviceActivationStatus}`}
                          variant={
                            row.serviceActivationStatus === "ACTIVE"
                              ? "emerald"
                              : row.serviceActivationStatus === "PENDING" ||
                                row.serviceActivationStatus === "PENDING_APPROVAL"
                              ? "amber"
                              : "slate"
                          }
                        />
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Fulfilment: <strong>{row.serviceFulfillmentStatus}</strong>
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Staff:{" "}
                        {row.assignedEmployees.length > 0
                          ? row.assignedEmployees.join(", ")
                          : "Unassigned"}
                      </p>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={submitReject}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4 border border-slate-200"
          >
            <h3 className="text-lg font-bold text-[#091329]">Reject Order Item</h3>
            <p className="text-xs text-slate-600">{rejectModal.title}</p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mandatory Rejection Reason *
              </label>
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Provide reason for audit trail and member notification..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#091329]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRejectModal(null);
                  setRejectReason("");
                }}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busyKey)}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
