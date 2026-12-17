"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileText,
  CreditCard,
  XCircle,
  Loader2,
  Sparkles,
  Send,
  Receipt,
} from "lucide-react"
import {
  submitDraftApplicationAction,
  submitAdditionalInfoAction,
  acknowledgeModifiedApplicationAction,
  cancelApplicationAction,
} from "@/app/actions/applications"
import { APPLICATION_STATUS_LABELS } from "@/lib/services/applications/constants"

export interface SerializedMemberApplication {
  id: string
  applicationNumber: string
  planNameSnapshot: string
  carePlanSlug: string
  variantType: string
  durationMonths: number
  proposedPlanTotal: number
  proposedAddOnsTotal: number
  proposedTotal: number
  approvedTotal: number | null
  status: string
  applicantNotes: string | null
  adminNotes: string | null
  additionalInfoRequest: string | null
  additionalInfoResponse: string | null
  rejectionReason: string | null
  modifiedAfterApproval: boolean
  customerAcknowledgedAt: string | null
  approvalExpiresAt: string | null
  paymentToken: string | null
  submittedAt: string | null
  approvedAt: string | null
  paidAt: string | null
  invoice: {
    id: string
    invoiceNumber: string | null
    referenceNumber: string
    paymentStatus: string
    receiptId: string | null
    receiptNumber: string | null
  } | null
  addOns: Array<{
    id: string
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
}

function formatINR(v: number) {
  return `₹${Number(v || 0).toLocaleString("en-IN", {
    minimumFractionDigits: v % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

function getStatusPillStyle(status: string) {
  switch (status) {
    case "PAYMENT_SUCCESSFUL":
      return "bg-emerald-50 text-emerald-800 border-emerald-200"
    case "APPROVED_PENDING_PAYMENT":
    case "PAYMENT_PROCESSING":
      return "bg-sky-50 text-sky-800 border-sky-200"
    case "ADDITIONAL_INFO_REQUIRED":
    case "MODIFIED_PENDING_ACKNOWLEDGEMENT":
      return "bg-amber-50 text-amber-900 border-amber-300"
    case "REJECTED":
    case "CANCELLED":
      return "bg-rose-50 text-rose-800 border-rose-200"
    default:
      return "bg-slate-100 text-slate-800 border-slate-200"
  }
}

export function MemberApplicationDetailClient({
  application: initialApp,
  justSubmitted,
}: {
  application: SerializedMemberApplication
  justSubmitted: boolean
}) {
  const router = useRouter()
  const [app, setApp] = useState(initialApp)
  const [infoResponse, setInfoResponse] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const statusLabel = APPLICATION_STATUS_LABELS[app.status] || app.status
  const approvalExpired =
    Boolean(app.approvalExpiresAt) && new Date(app.approvalExpiresAt!) <= new Date()
  const canPay =
    (app.status === "APPROVED_PENDING_PAYMENT" || app.status === "PAYMENT_PROCESSING") &&
    !app.modifiedAfterApproval &&
    !approvalExpired &&
    Boolean(app.invoice?.id) &&
    Boolean(app.paymentToken)

  const handleSubmitDraft = async () => {
    setBusy(true)
    setError(null)
    const res = await submitDraftApplicationAction(app.id)
    setBusy(false)
    if (!res.success) {
      setError(res.error || "Unable to submit application.")
      return
    }
    setApp((prev) => ({ ...prev, status: "SUBMITTED", submittedAt: new Date().toISOString() }))
    setMessage(
      "Your application has been submitted successfully. Our team will review your details. Once approved, you will receive access to secure payment."
    )
    router.refresh()
  }

  const handleSendAdditionalInfo = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!infoResponse.trim()) return
    setBusy(true)
    setError(null)
    const res = await submitAdditionalInfoAction(app.id, infoResponse)
    setBusy(false)
    if (!res.success) {
      setError(res.error || "Unable to submit response.")
      return
    }
    setApp((prev) => ({
      ...prev,
      status: "UNDER_REVIEW",
      additionalInfoResponse: infoResponse.trim(),
    }))
    setInfoResponse("")
    setMessage("Your additional details have been submitted for review.")
    router.refresh()
  }

  const handleAcknowledgeModification = async () => {
    setBusy(true)
    setError(null)
    const res = await acknowledgeModifiedApplicationAction(app.id)
    setBusy(false)
    if (!res.success) {
      setError(res.error || "Unable to record acknowledgement.")
      return
    }
    setApp((prev) => ({
      ...prev,
      status: "UNDER_REVIEW",
      modifiedAfterApproval: false,
      customerAcknowledgedAt: new Date().toISOString(),
    }))
    setMessage(
      "Thank you. You have acknowledged the updated package. Our team will complete final approval shortly."
    )
    router.refresh()
  }

  const handleCancel = async () => {
    setBusy(true)
    setError(null)
    const res = await cancelApplicationAction(app.id)
    setBusy(false)
    if (!res.success) {
      setError(res.error || "Unable to cancel application.")
      return
    }
    setApp((prev) => ({ ...prev, status: "CANCELLED", paymentToken: null }))
    setMessage("Your membership application has been cancelled.")
    router.refresh()
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {(justSubmitted || app.status === "SUBMITTED") && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950 flex items-start gap-3 shadow-xs">
          <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <p className="font-bold">Application Submitted ({app.applicationNumber})</p>
            <p>
              Your application has been submitted successfully. Our team will review your details. Once approved, you will receive access to secure payment.
            </p>
          </div>
        </div>
      )}

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Header & Status */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-slate-500">{app.applicationNumber}</p>
          <h1 className="text-2xl font-bold text-[#091329] mt-0.5">
            {app.planNameSnapshot} ({app.variantType} · {app.durationMonths} Months)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {app.submittedAt
              ? `Submitted on ${new Date(app.submittedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`
              : "Saved as Draft — not yet submitted"}
          </p>
        </div>
        <div className="flex flex-col sm:items-end gap-2">
          <span className={`px-3 py-1 rounded-full text-xs font-bold border ${getStatusPillStyle(app.status)}`}>
            {statusLabel}
          </span>
          <p className="text-lg font-bold text-[#091329]">
            {formatINR(app.approvedTotal ?? app.proposedTotal)}
          </p>
        </div>
      </div>

      {/* Action Panels by Status */}
      {app.status === "DRAFT" && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-slate-700">
            This application is currently saved as a <strong>Draft</strong>. Submit it when ready for admin review.
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleSubmitDraft}
              className="inline-flex items-center gap-2 rounded-lg bg-[#091329] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#162850]"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Submit Application for Review
            </button>
          </div>
        </div>
      )}

      {app.status === "ADDITIONAL_INFO_REQUIRED" && (
        <form
          onSubmit={handleSendAdditionalInfo}
          className="rounded-xl border border-amber-300 bg-amber-50 p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm text-amber-950">
              <p className="font-bold">Additional Information Requested by Administrator</p>
              <p>{app.additionalInfoRequest}</p>
            </div>
          </div>
          <textarea
            required
            rows={3}
            value={infoResponse}
            onChange={(e) => setInfoResponse(e.target.value)}
            placeholder="Enter the requested details here..."
            className="w-full rounded-lg border border-amber-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#091329]"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-[#091329] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#162850]"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Submit Requested Information
          </button>
        </form>
      )}

      {app.status === "MODIFIED_PENDING_ACKNOWLEDGEMENT" && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-950 space-y-1">
              <p className="font-bold">Package Updated by Administrator — Your Acknowledgement Required</p>
              <p>
                An administrator updated your selected plan or add-ons. Please review the updated summary below and acknowledge before payment approval can be re-issued.
              </p>
              {app.adminNotes && <p className="text-xs italic">Admin note: {app.adminNotes}</p>}
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleAcknowledgeModification}
            className="inline-flex items-center gap-2 rounded-lg bg-[#091329] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#162850]"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Acknowledge Updated Package &amp; Request Approval
          </button>
        </div>
      )}

      {canPay && (
        <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50/70 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div className="space-y-1 text-emerald-950">
            <p className="font-bold text-base flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Approved — Secure Payment Unlocked
            </p>
            <p className="text-xs">
              Approved Payable Amount: <strong>{formatINR(app.approvedTotal ?? app.proposedTotal)}</strong>
              {app.approvalExpiresAt
                ? ` · Approval valid until ${new Date(app.approvalExpiresAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`
                : ""}
            </p>
          </div>
          <Link
            href={`/checkout/${encodeURIComponent(app.invoice!.id)}?token=${encodeURIComponent(app.paymentToken!)}`}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#091329] px-6 py-3 text-sm font-bold text-white hover:bg-[#162850] shrink-0 shadow-sm"
          >
            <CreditCard className="h-4 w-4 text-amber-400" />
            Proceed to Secure Payment ({formatINR(app.approvedTotal ?? app.proposedTotal)})
          </Link>
        </div>
      )}

      {approvalExpired && app.status === "APPROVED_PENDING_PAYMENT" && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
          Your approval validity window expired on{" "}
          {new Date(app.approvalExpiresAt!).toLocaleDateString("en-GB")}. Please contact Sunshine Eldercare administration to renew approval before paying.
        </div>
      )}

      {app.status === "REJECTED" && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 flex items-start gap-3 text-rose-950">
          <XCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <p className="font-bold">Application Rejected</p>
            <p className="text-xs">Reason: {app.rejectionReason || "Please contact administration for details."}</p>
          </div>
        </div>
      )}

      {app.status === "PAYMENT_SUCCESSFUL" && app.invoice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-emerald-950">
            <p className="font-bold">Payment Successful — Membership &amp; Add-Ons Activated</p>
            <p className="text-xs mt-0.5">
              Invoice: {app.invoice.invoiceNumber || app.invoice.referenceNumber}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/checkout/${encodeURIComponent(app.invoice.id)}/confirmation`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#091329] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162850]"
            >
              View Confirmation
            </Link>
            <a
              href={`/api/invoices/${app.invoice.id}/download`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-900"
            >
              <FileText className="h-3.5 w-3.5" /> Invoice PDF
            </a>
            {app.invoice.receiptId && (
              <a
                href={`/api/receipts/${app.invoice.receiptId}/download`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-900"
              >
                <Receipt className="h-3.5 w-3.5" /> Receipt PDF
              </a>
            )}
          </div>
        </div>
      )}

      {/* Breakdown Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-xs">
        <h2 className="text-base font-bold text-[#091329] border-b border-slate-100 pb-3">
          Proposed / Approved Package Breakdown
        </h2>
        <div className="flex justify-between text-sm">
          <div>
            <p className="font-semibold text-slate-900">{app.planNameSnapshot}</p>
            <p className="text-xs text-slate-500">
              {app.variantType} · {app.durationMonths} Month(s)
            </p>
          </div>
          <p className="font-bold">{formatINR(app.proposedPlanTotal)}</p>
        </div>

        {app.addOns.length > 0 && (
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#B08A4A]" /> Selected Add-Ons ({app.addOns.length})
            </p>
            {app.addOns.map((a) => (
              <div key={a.id} className="flex justify-between text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
                <div>
                  <p className="font-semibold text-slate-800">{a.addOnNameSnapshot}</p>
                  <p className="text-slate-500">
                    {a.durationMonths ? `${a.durationMonths}M` : a.totalHoursPurchased ? `${a.totalHoursPurchased} hrs` : `Qty ${a.quantity}`} · Base {formatINR(a.baseAmount)} + GST {formatINR(a.taxAmount)}
                  </p>
                </div>
                <p className="font-bold text-slate-900">{formatINR(a.totalAmount)}</p>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-slate-200 pt-4 flex justify-between items-baseline">
          <span className="font-bold text-sm text-slate-700">Total Payable Amount</span>
          <span className="text-xl font-bold text-[#091329]">
            {formatINR(app.approvedTotal ?? app.proposedTotal)}
          </span>
        </div>

        {!["PAYMENT_SUCCESSFUL", "REJECTED", "CANCELLED"].includes(app.status) && (
          <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-xs">
            <span className="text-slate-500 flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" /> Need to change your mind before payment?
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={handleCancel}
              className="text-rose-600 hover:underline font-semibold"
            >
              Cancel Application
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
