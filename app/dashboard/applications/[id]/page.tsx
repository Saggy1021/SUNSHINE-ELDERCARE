import { auth } from "@/auth"
import { db } from "@/lib/db"
import { notFound, redirect } from "next/navigation"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import {
  MemberApplicationDetailClient,
  type SerializedMemberApplication,
} from "@/components/member/MemberApplicationDetailClient"

export const dynamic = "force-dynamic"

export default async function MemberApplicationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ submitted?: string }>
}) {
  const [{ id }, query, session] = await Promise.all([params, searchParams, auth()])
  if (!session?.user?.id) {
    redirect(`/login?callbackUrl=${encodeURIComponent(`/dashboard/applications/${id}`)}`)
  }

  const app = await db.membershipApplication.findUnique({
    where: { id },
    include: {
      addOns: true,
      invoice: {
        include: {
          receipts: { orderBy: { createdAt: "desc" }, take: 1 },
        },
      },
    },
  })

  if (!app || app.userId !== session.user.id) {
    notFound()
  }

  const serialized: SerializedMemberApplication = {
    id: app.id,
    applicationNumber: app.applicationNumber,
    planNameSnapshot: app.planNameSnapshot,
    carePlanSlug: app.carePlanSlug,
    variantType: app.variantType,
    durationMonths: app.durationMonths,
    proposedPlanTotal: Number(app.proposedPlanTotal),
    proposedAddOnsTotal: Number(app.proposedAddOnsTotal),
    proposedTotal: Number(app.proposedTotal),
    approvedTotal: app.approvedTotal !== null ? Number(app.approvedTotal) : null,
    status: app.status,
    applicantNotes: app.applicantNotes || null,
    adminNotes: app.adminNotes || null,
    additionalInfoRequest: app.additionalInfoRequest || null,
    additionalInfoResponse: app.additionalInfoResponse || null,
    rejectionReason: app.rejectionReason || null,
    modifiedAfterApproval: Boolean(app.modifiedAfterApproval),
    customerAcknowledgedAt: app.customerAcknowledgedAt
      ? app.customerAcknowledgedAt.toISOString()
      : null,
    approvalExpiresAt: app.approvalExpiresAt ? app.approvalExpiresAt.toISOString() : null,
    paymentToken: app.paymentToken || null,
    submittedAt: app.submittedAt ? app.submittedAt.toISOString() : null,
    approvedAt: app.approvedAt ? app.approvedAt.toISOString() : null,
    paidAt: app.paidAt ? app.paidAt.toISOString() : null,
    invoice: app.invoice
      ? {
          id: app.invoice.id,
          invoiceNumber: app.invoice.invoiceNumber || null,
          referenceNumber: app.invoice.referenceNumber,
          paymentStatus: app.invoice.paymentStatus,
          receiptId: app.invoice.receipts?.[0]?.id || null,
          receiptNumber: app.invoice.receipts?.[0]?.receiptNumber || null,
        }
      : null,
    addOns: app.addOns.map((a) => ({
      id: a.id,
      addOnNameSnapshot: a.addOnNameSnapshot,
      billingModel: a.billingModel,
      durationMonths: a.durationMonths ?? null,
      quantity: a.quantity,
      totalHoursPurchased: a.totalHoursPurchased ?? null,
      baseAmount: Number(a.baseAmount),
      taxRate: Number(a.taxRate),
      taxAmount: Number(a.taxAmount),
      totalAmount: Number(a.totalAmount),
    })),
  }

  return (
    <div className="space-y-4">
      <Link
        href="/dashboard/applications"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#091329]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to My Applications
      </Link>
      <MemberApplicationDetailClient
        application={serialized}
        justSubmitted={query.submitted === "1"}
      />
    </div>
  )
}
