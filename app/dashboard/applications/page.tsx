import { auth } from "@/auth"
import { db } from "@/lib/db"
import { redirect } from "next/navigation"
import Link from "next/link"
import { FileText, Clock, CheckCircle2, ArrowRight, Plus } from "lucide-react"
import { APPLICATION_STATUS_LABELS } from "@/lib/services/applications"

export const dynamic = "force-dynamic"

export default async function MemberApplicationsPage() {
  const session = await auth()
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/dashboard/applications")
  }

  const applications = await db.membershipApplication.findMany({
    where: { userId: session.user.id },
    include: {
      addOns: true,
      invoice: { select: { id: true, invoiceNumber: true, referenceNumber: true, paymentStatus: true } },
    },
    orderBy: { createdAt: "desc" },
  })

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-primary/10 pb-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-primary flex items-center gap-2">
            <FileText className="h-6 w-6 text-gold" /> My Membership Applications
          </h1>
          <p className="text-sm font-serif text-foreground/70 mt-1">
            Track review progress, respond to information requests, and complete approved payments.
          </p>
        </div>
        <Link
          href="/membership"
          className="inline-flex items-center gap-1.5 rounded-md glass-button-gold px-4 py-2 text-xs font-bold"
        >
          <Plus className="h-3.5 w-3.5" /> Apply for Membership
        </Link>
      </div>

      {applications.length === 0 ? (
        <div className="rounded-sm border-2 border-primary/20 bg-card p-10 text-center space-y-3 shadow-[4px_4px_0_#162850]">
          <Clock className="h-8 w-8 text-gold mx-auto" />
          <h2 className="font-serif font-bold text-lg text-primary">No Applications Found</h2>
          <p className="text-xs text-foreground/70">
            Select a care package to submit an application for administrator approval.
          </p>
          <Link
            href="/membership"
            className="inline-flex items-center rounded-md glass-button-primary px-5 py-2.5 text-xs font-bold"
          >
            Explore Care Plans
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {applications.map((app) => {
            const label = APPLICATION_STATUS_LABELS[app.status] || app.status
            const canPay =
              (app.status === "APPROVED_PENDING_PAYMENT" || app.status === "PAYMENT_PROCESSING") &&
              !app.modifiedAfterApproval &&
              Boolean(app.invoice?.id) &&
              Boolean(app.paymentToken) &&
              (!app.approvalExpiresAt || new Date(app.approvalExpiresAt) > new Date())

            return (
              <div
                key={app.id}
                className="rounded-sm border-2 border-primary/20 bg-card p-5 shadow-[4px_4px_0_#162850] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#091329]">
                      {app.applicationNumber}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-800 border border-slate-200">
                      {label}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-900">
                    {app.planNameSnapshot} ({app.variantType} · {app.durationMonths} Month{app.durationMonths > 1 ? "s" : ""})
                  </p>
                  <p className="text-xs text-slate-500">
                    {app.addOns.length > 0 ? `${app.addOns.length} Add-On(s) included · ` : ""}
                    Amount: <strong>₹{Number(app.approvedTotal ?? app.proposedTotal).toLocaleString("en-IN")}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canPay && (
                    <Link
                      href={`/checkout/${encodeURIComponent(app.invoice!.id)}?token=${encodeURIComponent(app.paymentToken!)}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Pay Now
                    </Link>
                  )}
                  <Link
                    href={`/dashboard/applications/${encodeURIComponent(app.id)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View Details <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
