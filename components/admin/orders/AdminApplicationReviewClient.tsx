"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  CheckCircle2,
  XCircle,
  Clock,
  Edit3,
  MessageSquarePlus,
  Loader2,
  User,
  Sparkles,
  History,
} from "lucide-react"
import {
  adminMarkApplicationUnderReviewAction,
  adminRequestAdditionalInfoAction,
  adminModifyApplicationPackageAction,
  adminApproveApplicationAction,
  adminRejectApplicationAction,
} from "@/app/actions/applications"
import { APPLICATION_STATUS_LABELS } from "@/lib/services/applications/constants"

export interface AdminApplicationDetailData {
  id: string
  applicationNumber: string
  status: string
  carePlanSlug: string
  planNameSnapshot: string
  variantType: "SINGLE" | "COUPLE"
  durationMonths: number
  proposedPlanTotal: number
  proposedAddOnsTotal: number
  proposedTotal: number
  approvedTotal: number | null
  applicantNotes: string | null
  adminNotes: string | null
  additionalInfoRequest: string | null
  additionalInfoResponse: string | null
  rejectionReason: string | null
  modifiedAfterApproval: boolean
  customerAcknowledgedAt: string | null
  approvalExpiresAt: string | null
  submittedAt: string | null
  approvedAt: string | null
  paidAt: string | null
  applicant: {
    userId: string
    name: string
    email: string
    memberId: string | null
    phone: string | null
    alternatePhone: string | null
    dob: string | null
    gender: string | null
    idProofType: string | null
    idProofNumber: string | null
    serviceAddress: string | null
    nearestLandmark: string | null
    medicalConditions: string | null
    emergencyContactName: string | null
    emergencyContactPhone: string | null
  }
  addOns: Array<{
    id: string
    addOnId: string
    addOnNameSnapshot: string
    billingModel: string
    durationMonths: number | null
    quantity: number
    totalHoursPurchased: number | null
    baseAmount: number
    taxRate: number
    taxAmount: number
    totalAmount: number
  }>
  carePlanCatalog: Array<{
    slug: string
    name: string
    variants: Array<{
      variantType: "SINGLE" | "COUPLE"
      durations: Array<{ months: number; documentedTotal: number }>
    }>
  }>
  addOnCatalog: Array<{
    id: string
    slug: string | null
    name: string
    billingModel: string
    options: Array<{ durationMonths: number; hoursIncluded: number | null; totalAmount: number }>
  }>
  auditLogs: Array<{
    id: string
    action: string
    actorName: string
    createdAt: string
    metadata: any
  }>
}

function formatINR(val: number) {
  return `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: val % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

export function AdminApplicationReviewClient({
  data,
  canApprove,
}: {
  data: AdminApplicationDetailData
  canApprove: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null)
  const [adminNotes, setAdminNotes] = useState(data.adminNotes || "")
  const [infoPrompt, setInfoPrompt] = useState(data.additionalInfoRequest || "")
  const [rejectReason, setRejectReason] = useState("")
  const [showInfoForm, setShowInfoForm] = useState(false)
  const [showRejectForm, setShowRejectForm] = useState(false)
  const [showModifyForm, setShowModifyForm] = useState(false)

  // Modify package form state
  const [modPlanSlug, setModPlanSlug] = useState(data.carePlanSlug)
  const [modVariant, setModVariant] = useState<"SINGLE" | "COUPLE">(data.variantType)
  const [modMonths, setModMonths] = useState<number>(data.durationMonths)
  const [modAddOns, setModAddOns] = useState<
    Record<string, { selected: boolean; durationMonths: number; quantity: number }>
  >(() => {
    const map: Record<string, { selected: boolean; durationMonths: number; quantity: number }> = {}
    for (const cat of data.addOnCatalog) {
      const existing = data.addOns.find((a) => a.addOnId === cat.id)
      map[cat.id] = {
        selected: Boolean(existing),
        durationMonths:
          existing?.durationMonths || cat.options[0]?.durationMonths || 1,
        quantity: existing?.quantity || 1,
      }
    }
    return map
  })

  const statusLabel = APPLICATION_STATUS_LABELS[data.status] || data.status
  const canModify = !["PAYMENT_SUCCESSFUL", "REJECTED", "CANCELLED"].includes(data.status)
  const isWaitingExternalAction =
    data.status === "ADDITIONAL_INFO_REQUIRED" ||
    data.status === "MODIFIED_PENDING_ACKNOWLEDGEMENT" ||
    data.modifiedAfterApproval

  const handleMarkUnderReview = async () => {
    setBusy(true)
    setFeedback(null)
    const res = await adminMarkApplicationUnderReviewAction(data.id, adminNotes)
    setBusy(false)
    if (!res.success) {
      setFeedback({ type: "err", text: res.error || "Action failed." })
      return
    }
    setFeedback({ type: "ok", text: "Application marked Under Review." })
    router.refresh()
  }

  const handleApprove = async () => {
    setBusy(true)
    setFeedback(null)
    const res = await adminApproveApplicationAction(data.id, adminNotes)
    setBusy(false)
    if (!res.success) {
      setFeedback({ type: "err", text: res.error || "Approval failed." })
      return
    }
    setFeedback({
      type: "ok",
      text: "Application approved! Status is now Approved — Payment Pending and secure payment email has been sent.",
    })
    router.refresh()
  }

  const handleRequestInfo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!infoPrompt.trim()) return
    setBusy(true)
    setFeedback(null)
    const res = await adminRequestAdditionalInfoAction(data.id, infoPrompt)
    setBusy(false)
    if (!res.success) {
      setFeedback({ type: "err", text: res.error || "Failed to send request." })
      return
    }
    setShowInfoForm(false)
    setFeedback({ type: "ok", text: "Additional information request sent to applicant." })
    router.refresh()
  }

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rejectReason.trim()) return
    setBusy(true)
    setFeedback(null)
    const res = await adminRejectApplicationAction(data.id, rejectReason)
    setBusy(false)
    if (!res.success) {
      setFeedback({ type: "err", text: res.error || "Rejection failed." })
      return
    }
    setShowRejectForm(false)
    setFeedback({ type: "ok", text: "Application rejected and applicant notified." })
    router.refresh()
  }

  const handleModifySave = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setFeedback(null)
    const selectedList = Object.entries(modAddOns)
      .filter(([, v]) => v.selected)
      .map(([addOnId, v]) => {
        const cat = data.addOnCatalog.find((c) => c.id === addOnId)
        return {
          addOnIdOrSlug: addOnId,
          durationMonths:
            cat?.billingModel === "RECURRING_DURATION" ? v.durationMonths : null,
          quantity: cat?.billingModel === "ADHOC_HOURLY" ? v.quantity : 1,
        }
      })

    const res = await adminModifyApplicationPackageAction({
      applicationId: data.id,
      planSlug: modPlanSlug,
      variantType: modVariant,
      months: modMonths,
      addOns: selectedList,
      adminNotes,
    })
    setBusy(false)
    if (!res.success) {
      setFeedback({ type: "err", text: res.error || "Package modification failed." })
      return
    }
    setShowModifyForm(false)
    setFeedback({
      type: "ok",
      text: res.wasPreviouslyApproved
        ? "Package modified after prior approval. Applicant must acknowledge and admin must re-approve before payment opens."
        : "Proposed package and pricing updated from catalog.",
    })
    router.refresh()
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-slate-500">{data.applicationNumber}</p>
          <h1 className="text-2xl font-bold text-[#091329] mt-0.5">
            {data.applicant.name}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {data.applicant.email} · {data.applicant.phone || "No mobile"}
            {data.submittedAt
              ? ` · Submitted ${new Date(data.submittedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}`
              : ""}
          </p>
        </div>
        <div className="sm:text-right space-y-1">
          <span className="inline-block rounded-full px-3 py-1 text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200">
            {statusLabel}
          </span>
          <p className="text-xl font-bold text-[#091329]">
            {formatINR(data.approvedTotal ?? data.proposedTotal)}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-4 text-sm font-medium ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Applicant Details & Package */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-[#091329] flex items-center gap-2">
                <User className="h-4 w-4" /> Applicant Details
              </h2>
              <Link
                href={`/admin/members/${data.applicant.userId}`}
                className="text-xs font-semibold text-[#B08A4A] hover:underline"
              >
                Open Member Profile →
              </Link>
            </div>
            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Full Name</p>
                <p className="font-semibold text-slate-900">{data.applicant.name}</p>
              </div>
              <div>
                <p className="text-slate-500">Member ID</p>
                <p className="font-mono font-semibold text-slate-900">
                  {data.applicant.memberId || "Generated Upon Payment"}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Mobile / Alternate</p>
                <p className="font-semibold text-slate-900">
                  {data.applicant.phone || "—"}
                  {data.applicant.alternatePhone ? ` / ${data.applicant.alternatePhone}` : ""}
                </p>
              </div>
              <div>
                <p className="text-slate-500">DOB / Gender</p>
                <p className="font-semibold text-slate-900">
                  {data.applicant.dob ? new Date(data.applicant.dob).toLocaleDateString("en-GB") : "—"} ·{" "}
                  {data.applicant.gender || "—"}
                </p>
              </div>
              <div>
                <p className="text-slate-500">ID Proof</p>
                <p className="font-semibold text-slate-900">
                  {data.applicant.idProofType || "—"} {data.applicant.idProofNumber || ""}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Emergency Contact</p>
                <p className="font-semibold text-slate-900">
                  {data.applicant.emergencyContactName || "—"} ({data.applicant.emergencyContactPhone || "—"})
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-slate-500">Service Address</p>
                <p className="font-semibold text-slate-900">
                  {data.applicant.serviceAddress || "—"}
                  {data.applicant.nearestLandmark ? ` (Near ${data.applicant.nearestLandmark})` : ""}
                </p>
              </div>
              {data.applicant.medicalConditions && (
                <div className="sm:col-span-2">
                  <p className="text-slate-500">Medical Notes</p>
                  <p className="text-slate-800">{data.applicant.medicalConditions}</p>
                </div>
              )}
              {data.applicantNotes && (
                <div className="sm:col-span-2 bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <p className="text-slate-500 font-semibold">Applicant Remarks</p>
                  <p className="text-slate-800 mt-0.5">{data.applicantNotes}</p>
                </div>
              )}
              {data.additionalInfoRequest && (
                <div className="sm:col-span-2 bg-amber-50 p-3 rounded-lg border border-amber-200">
                  <p className="text-amber-900 font-semibold">Requested Additional Info</p>
                  <p className="text-amber-950 text-xs mt-0.5">{data.additionalInfoRequest}</p>
                  {data.additionalInfoResponse && (
                    <p className="text-emerald-900 font-medium mt-2">
                      Applicant Response: {data.additionalInfoResponse}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Proposed Package & Add-Ons */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-sm font-bold text-[#091329] flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#B08A4A]" /> Selected Package &amp; Pricing
              </h2>
              {canApprove && canModify && (
                <button
                  type="button"
                  onClick={() => setShowModifyForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" /> {showModifyForm ? "Close Editor" : "Modify Package"}
                </button>
              )}
            </div>

            {showModifyForm ? (
              <form onSubmit={handleModifySave} className="space-y-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="grid sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Care Plan</label>
                    <select
                      value={modPlanSlug}
                      onChange={(e) => setModPlanSlug(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                    >
                      {data.carePlanCatalog.map((cp) => (
                        <option key={cp.slug} value={cp.slug}>
                          {cp.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Variant</label>
                    <select
                      value={modVariant}
                      onChange={(e) => setModVariant(e.target.value as "SINGLE" | "COUPLE")}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                    >
                      <option value="SINGLE">Single</option>
                      <option value="COUPLE">Couple</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Duration</label>
                    <select
                      value={modMonths}
                      onChange={(e) => setModMonths(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                    >
                      {[1, 3, 6, 12].map((m) => (
                        <option key={m} value={m}>
                          {m} Month{m > 1 ? "s" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700">Add-On Services</p>
                  {data.addOnCatalog.map((cat) => {
                    const st = modAddOns[cat.id] || {
                      selected: false,
                      durationMonths: 1,
                      quantity: 1,
                    }
                    return (
                      <div key={cat.id} className="flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded-lg border border-slate-200 text-xs">
                        <label className="flex items-center gap-2 font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={st.selected}
                            onChange={(e) =>
                              setModAddOns((prev) => ({
                                ...prev,
                                [cat.id]: { ...st, selected: e.target.checked },
                              }))
                            }
                          />
                          {cat.name}
                        </label>
                        {st.selected && cat.billingModel === "RECURRING_DURATION" && (
                          <select
                            value={st.durationMonths}
                            onChange={(e) =>
                              setModAddOns((prev) => ({
                                ...prev,
                                [cat.id]: { ...st, durationMonths: Number(e.target.value) },
                              }))
                            }
                            className="rounded border border-slate-300 px-2 py-1"
                          >
                            {cat.options.map((o) => (
                              <option key={o.durationMonths} value={o.durationMonths}>
                                {o.durationMonths} Month(s) — {formatINR(o.totalAmount)}
                              </option>
                            ))}
                          </select>
                        )}
                        {st.selected && cat.billingModel === "ADHOC_HOURLY" && (
                          <div className="flex items-center gap-1.5">
                            <span>Hours:</span>
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={st.quantity}
                              onChange={(e) =>
                                setModAddOns((prev) => ({
                                  ...prev,
                                  [cat.id]: {
                                    ...st,
                                    quantity: Math.max(1, Number(e.target.value || 1)),
                                  },
                                }))
                              }
                              className="w-16 rounded border border-slate-300 px-2 py-1"
                            />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#091329] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162850]"
                >
                  Save Modified Package &amp; Recalculate
                </button>
              </form>
            ) : (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <div>
                    <p className="font-semibold text-slate-900">{data.planNameSnapshot}</p>
                    <p className="text-xs text-slate-500">
                      {data.variantType} · {data.durationMonths} Month(s)
                    </p>
                  </div>
                  <p className="font-bold">{formatINR(data.proposedPlanTotal)}</p>
                </div>

                {data.addOns.map((a) => (
                  <div key={a.id} className="flex justify-between text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
                    <div>
                      <p className="font-semibold text-slate-800">{a.addOnNameSnapshot}</p>
                      <p className="text-slate-500">
                        {a.durationMonths ? `${a.durationMonths}M` : a.totalHoursPurchased ? `${a.totalHoursPurchased} hrs` : `Qty ${a.quantity}`} · Base {formatINR(a.baseAmount)} + GST {formatINR(a.taxAmount)}
                      </p>
                    </div>
                    <p className="font-bold">{formatINR(a.totalAmount)}</p>
                  </div>
                ))}

                <div className="border-t border-slate-200 pt-3 flex justify-between font-bold text-base text-[#091329]">
                  <span>Total Payable</span>
                  <span>{formatINR(data.approvedTotal ?? data.proposedTotal)}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Admin Decision Panel & Audit Trail */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xs">
            <h2 className="text-sm font-bold text-[#091329]">Administrative Actions</h2>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Internal / Approval Notes
              </label>
              <textarea
                rows={2}
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Verification notes or remarks..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-[#091329]"
              />
            </div>

            {canApprove ? (
              <div className="space-y-2.5">
                {data.status === "SUBMITTED" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleMarkUnderReview}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center justify-center gap-2"
                  >
                    <Clock className="h-3.5 w-3.5" /> Mark Under Review
                  </button>
                )}

                {!["APPROVED_PENDING_PAYMENT", "PAYMENT_PROCESSING", "PAYMENT_SUCCESSFUL", "REJECTED", "CANCELLED"].includes(data.status) && (
                  <button
                    type="button"
                    disabled={busy || isWaitingExternalAction}
                    onClick={handleApprove}
                    className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Approve Application &amp; Unlock Payment
                  </button>
                )}

                {isWaitingExternalAction && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    Approval is paused while waiting for applicant response or modification acknowledgement.
                  </p>
                )}

                {!["PAYMENT_SUCCESSFUL", "REJECTED", "CANCELLED"].includes(data.status) && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowInfoForm((v) => !v)}
                      className="flex-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 flex items-center justify-center gap-1"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" /> Request Info
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRejectForm((v) => !v)}
                      className="flex-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 flex items-center justify-center gap-1"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">View-only permission; approval permission required for actions.</p>
            )}

            {showInfoForm && (
              <form onSubmit={handleRequestInfo} className="space-y-2 pt-2 border-t border-slate-100">
                <textarea
                  required
                  rows={2}
                  value={infoPrompt}
                  onChange={(e) => setInfoPrompt(e.target.value)}
                  placeholder="Specify missing documents or clarification needed..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Send Info Request
                </button>
              </form>
            )}

            {showRejectForm && (
              <form onSubmit={handleReject} className="space-y-2 pt-2 border-t border-slate-100">
                <textarea
                  required
                  rows={2}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Mandatory rejection reason..."
                  className="w-full rounded-lg border border-rose-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Confirm Rejection
                </button>
              </form>
            )}
          </div>

          {/* Audit Log */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3 shadow-xs">
            <h2 className="text-sm font-bold text-[#091329] flex items-center gap-2">
              <History className="h-4 w-4" /> Application Audit Trail ({data.auditLogs.length})
            </h2>
            {data.auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No audit entries yet.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {data.auditLogs.map((log) => (
                  <li key={log.id} className="border-l-2 border-[#B08A4A] pl-3 py-1">
                    <p className="font-semibold text-slate-800">{log.action}</p>
                    <p className="text-slate-500">
                      {log.actorName} ·{" "}
                      {new Date(log.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
