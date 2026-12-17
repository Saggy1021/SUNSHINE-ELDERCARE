import { auth } from "@/auth"
import { db } from "@/lib/db"
import { AuthorizationService } from "@/lib/services/authorization"
import { PERMISSIONS } from "@/lib/auth/permissions"
import { notFound, redirect } from "next/navigation"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { carePricingService } from "@/lib/services/care-plans"
import { getAddOnCatalogCore } from "@/lib/services/add-ons/catalog"
import {
  AdminApplicationReviewClient,
  type AdminApplicationDetailData,
} from "@/components/admin/orders/AdminApplicationReviewClient"

export const dynamic = "force-dynamic"
export const maxDuration = 60

export default async function AdminApplicationReviewPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const [{ id }, session] = await Promise.all([params, auth()])
  if (!session?.user?.id) {
    redirect(`/login?callbackUrl=/admin/applications/${encodeURIComponent(id)}`)
  }

  const isOwner = session.user.email === "info.sunshineeldercare@gmail.com"
  const perms = isOwner
    ? null
    : await AuthorizationService.getUserPermissions(session.user.id)

  const canView =
    isOwner ||
    Boolean(
      perms?.has(PERMISSIONS.PAYMENT_VIEW) ||
        perms?.has(PERMISSIONS.RENEWAL_VIEW) ||
        perms?.has(PERMISSIONS.RENEWAL_APPROVE)
    )
  if (!canView) {
    redirect("/admin")
  }

  const canApprove = isOwner || Boolean(perms?.has(PERMISSIONS.RENEWAL_APPROVE))

  const [app, catalog, addOnRes, auditLogs] = await Promise.all([
    db.membershipApplication.findUnique({
      where: { id },
      include: {
        user: {
          include: {
            memberProfile: true,
            emergencyContact: true,
          },
        },
        addOns: true,
        invoice: true,
      },
    }),
    carePricingService.getCatalog(),
    getAddOnCatalogCore({ includeInactive: false }, db),
    db.auditLog.findMany({
      where: { entityType: "MembershipApplication", entityId: id },
      include: { actor: { select: { name: true, email: true } } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ])

  if (!app) notFound()

  const mp = app.user?.memberProfile
  const applicantName = mp?.firstName
    ? [mp.salutation, mp.firstName, mp.lastName].filter(Boolean).join(" ").trim()
    : app.user?.name || app.user?.email || "Applicant"

  const serialized: AdminApplicationDetailData = {
    id: app.id,
    applicationNumber: app.applicationNumber,
    status: app.status,
    carePlanSlug: app.carePlanSlug,
    planNameSnapshot: app.planNameSnapshot,
    variantType: app.variantType === "COUPLE" ? "COUPLE" : "SINGLE",
    durationMonths: app.durationMonths,
    proposedPlanTotal: Number(app.proposedPlanTotal),
    proposedAddOnsTotal: Number(app.proposedAddOnsTotal),
    proposedTotal: Number(app.proposedTotal),
    approvedTotal: app.approvedTotal !== null ? Number(app.approvedTotal) : null,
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
    submittedAt: app.submittedAt ? app.submittedAt.toISOString() : null,
    approvedAt: app.approvedAt ? app.approvedAt.toISOString() : null,
    paidAt: app.paidAt ? app.paidAt.toISOString() : null,
    applicant: {
      userId: app.userId,
      name: applicantName,
      email: app.user?.email || "",
      memberId: mp?.memberId || null,
      phone: mp?.mobileNumber || null,
      alternatePhone: mp?.alternateNumber || null,
      dob: mp?.dateOfBirth ? mp.dateOfBirth.toISOString() : null,
      gender: mp?.gender || null,
      idProofType: mp?.idProofType || null,
      idProofNumber: mp?.idProofNumber || null,
      serviceAddress: mp?.serviceAddress || null,
      nearestLandmark: mp?.nearestLandmark || null,
      medicalConditions: mp?.medicalConditions || null,
      emergencyContactName: app.user?.emergencyContact?.fullName || null,
      emergencyContactPhone: app.user?.emergencyContact?.phone || null,
    },
    addOns: app.addOns.map((a) => ({
      id: a.id,
      addOnId: a.addOnId,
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
    carePlanCatalog: catalog.map((c) => ({
      slug: c.slug,
      name: c.name,
      variants: c.variants.map((v) => ({
        variantType: v.variantType,
        durations: v.durations.map((d) => ({
          months: d.months,
          documentedTotal: d.documentedTotal,
        })),
      })),
    })),
    addOnCatalog: addOnRes.addOns.map((a) => ({
      id: a.id,
      slug: a.slug,
      name: a.name,
      billingModel: a.billingModel,
      options: (a.options || []).map((o) => ({
        durationMonths: o.durationMonths,
        hoursIncluded: o.hoursIncluded ?? null,
        totalAmount: Number(o.storedTotalAmount ?? 0),
      })),
    })),
    auditLogs: auditLogs.map((l) => ({
      id: l.id,
      action: l.action,
      actorName: l.actor?.name || l.actor?.email || "System",
      createdAt: l.createdAt.toISOString(),
      metadata: l.metadata,
    })),
  }

  return (
    <div className="space-y-4">
      <Link
        href="/admin/orders"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#091329]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Applications &amp; Orders
      </Link>
      <AdminApplicationReviewClient data={serialized} canApprove={canApprove} />
    </div>
  )
}
