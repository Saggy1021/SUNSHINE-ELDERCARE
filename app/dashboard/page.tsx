import { db } from "@/lib/db"
import { getUserSubscription, getUserRenewalState } from "@/app/actions/membership"
import { auth } from "@/auth"
import Link from "next/link"
import { Shield, Clock, CalendarDays, CheckCircle2, Receipt, AlertCircle, Fingerprint, Plane, PackagePlus } from "lucide-react"
import { initiateRenewalCheckout } from "@/app/actions/checkout"
import { getMemberOutOfStationStateCore } from "@/lib/services/out-of-station"
import { formatDisplayDate, parseCalendarDateKey } from "@/lib/services/out-of-station/date-utils"
import { APPLICATION_STATUS_LABELS } from "@/lib/services/applications"

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ renewal?: string }>
}) {
  const [params, session] = await Promise.all([
    searchParams ? searchParams.then((v) => v || {}).catch(() => ({} as { renewal?: string })) : Promise.resolve({} as { renewal?: string }),
    auth(),
  ])

  const userId = session?.user?.id
  const [
    subscription,
    renewalState,
    memberProfile,
    oosState,
    memberAddOnPurchases,
    latestApplication,
  ] = userId
    ? await Promise.all([
        getUserSubscription(),
        getUserRenewalState(),
        db.memberProfile.findUnique({ where: { userId }, select: { memberId: true } }),
        getMemberOutOfStationStateCore(userId, db).catch(() => null),
        db.addOnPurchase.findMany({
          where: { userId },
          orderBy: { createdAt: "desc" },
          take: 20,
          select: {
            id: true,
            purchaseNumber: true,
            addOnNameSnapshot: true,
            billingModel: true,
            status: true,
            paymentStatus: true,
            approvalStatus: true,
            serviceStartDate: true,
            expiresAt: true,
            totalHoursPurchased: true,
            hoursRemaining: true,
          },
        }),
        db.membershipApplication.findFirst({
          where: {
            userId,
            status: { notIn: ["PAYMENT_SUCCESSFUL", "CANCELLED"] },
          },
          orderBy: { createdAt: "desc" },
          include: {
            addOns: true,
            invoice: { select: { id: true, paymentStatus: true } },
          },
        }),
      ])
    : [null, null, null, null, [], null]

  const activeAddOns = memberAddOnPurchases.filter((p) => p.status === "ACTIVE")
  const pendingApprovalAddOns = memberAddOnPurchases.filter(
    (p) => p.paymentStatus === "PAID" && (p.status === "PENDING_APPROVAL" || p.approvalStatus === "PENDING_APPROVAL")
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/55 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">Overview</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">
            Welcome, {session?.user?.name || "Member"}
          </h1>
          <p className="text-sm font-serif text-foreground/70 mt-0.5">
            Manage your Sunshine Eldercare care plan, family profiles, and membership perks.
          </p>
        </div>
        <div className="bg-card rounded-sm p-3 px-4 flex items-center gap-3 border-2 border-primary/20 shadow-[3px_3px_0_#162850]">
          <div className="bg-gold/15 p-2 rounded-sm text-gold border-2 border-gold/40">
            <Fingerprint className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[10px] font-bold text-foreground/50 uppercase tracking-wider">Member ID</p>
            <p className="font-mono font-bold text-primary text-sm">{memberProfile?.memberId || "UNASSIGNED"}</p>
          </div>
        </div>
      </div>

      {params.renewal === "success" && (
        <div className="bg-emerald-50 border-2 border-emerald-600/30 text-emerald-900 rounded-sm p-4 flex items-center gap-3 text-sm font-semibold shadow-[3px_3px_0_#162850]">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>Your membership renewal request has been submitted and is now awaiting admin approval.</span>
        </div>
      )}

      {latestApplication && (
        <div className="rounded-sm border-2 border-primary/25 bg-card p-5 shadow-[4px_4px_0_#162850] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-primary">
                {latestApplication.applicationNumber}
              </span>
              <span className="px-2.5 py-0.5 rounded-sm text-[11px] font-bold bg-gold/15 text-primary border border-gold/40">
                {APPLICATION_STATUS_LABELS[latestApplication.status] || latestApplication.status}
              </span>
            </div>
            <p className="font-bold text-sm text-primary">
              Membership Application: {latestApplication.planNameSnapshot} ({latestApplication.variantType} · {latestApplication.durationMonths}M)
              {latestApplication.addOns.length > 0 ? ` + ${latestApplication.addOns.length} Add-On(s)` : ""}
            </p>
            <p className="text-xs text-foreground/70">
              {latestApplication.status === "APPROVED_PENDING_PAYMENT"
                ? `Approved for ₹${Number(latestApplication.approvedTotal ?? latestApplication.proposedTotal).toLocaleString("en-IN")}. Secure payment is now unlocked.`
                : latestApplication.status === "ADDITIONAL_INFO_REQUIRED"
                ? "Administrator requested additional details before approval."
                : latestApplication.status === "MODIFIED_PENDING_ACKNOWLEDGEMENT"
                ? "Package updated by administrator — please review and acknowledge."
                : "Under review by Sunshine Eldercare administration. Payment unlocks upon approval."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {latestApplication.status === "APPROVED_PENDING_PAYMENT" &&
              latestApplication.invoice?.id &&
              latestApplication.paymentToken &&
              !latestApplication.modifiedAfterApproval &&
              (!latestApplication.approvalExpiresAt ||
                new Date(latestApplication.approvalExpiresAt) > new Date()) && (
                <Link
                  href={`/checkout/${encodeURIComponent(latestApplication.invoice.id)}?token=${encodeURIComponent(latestApplication.paymentToken)}`}
                  className="inline-flex items-center rounded-sm bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-[2px_2px_0_#162850] hover:bg-emerald-800"
                >
                  Proceed to Payment
                </Link>
              )}
            <Link
              href={`/dashboard/applications/${encodeURIComponent(latestApplication.id)}`}
              className="inline-flex items-center rounded-sm glass-button-primary px-4 py-2 text-xs font-bold"
            >
              Track Application
            </Link>
          </div>
        </div>
      )}

      {oosState?.activeOutOfStation && (
        <div className={`rounded-sm border-2 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[4px_4px_0_#162850] ${
          oosState.returnPromptDue
            ? "bg-amber-50 border-amber-500/40 text-amber-950"
            : "bg-sky-50 border-primary/25 text-primary"
        }`}>
          <div className="flex items-start gap-3">
            <div className={`p-2 rounded-lg shrink-0 ${oosState.returnPromptDue ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800"}`}>
              <Plane className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-sm">
                  {oosState.activeOutOfStation.status === "RETURN_NOTIFIED"
                    ? "Return Notification Submitted — Pending Admin Resumption Approval"
                    : oosState.returnPromptDue
                    ? "Your Expected Return to Kolkata Is Approaching"
                    : "Out of Station — Regular Care Services Temporarily Paused"}
                </p>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/80 border border-current/20">
                  {oosState.activeOutOfStation.requestNumber}
                </span>
              </div>
              <p className="text-xs mt-1 opacity-90">
                Approved Pause: {formatDisplayDate(oosState.activeOutOfStation.approvedDepartureDate)} to{" "}
                {formatDisplayDate(oosState.activeOutOfStation.approvedReturnDate)} (
                {oosState.activeOutOfStation.approvedPauseDays || 0} days added to validity)
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/out-of-station"
            className="inline-flex items-center justify-center rounded-lg bg-[#091329] hover:bg-[#162850] text-white text-xs font-semibold px-4 py-2.5 shrink-0 transition-colors"
          >
            {oosState.activeOutOfStation.status === "APPROVED_OUT_OF_STATION"
              ? "Notify Return / Resume Services"
              : "View Status & Home Escort"}
          </Link>
        </div>
      )}

      {!subscription ? (
        <div className="bg-card p-10 rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] text-center max-w-xl mx-auto">
          <div className="h-14 w-14 rounded-sm bg-gold/15 text-gold flex items-center justify-center mx-auto mb-4 border-2 border-gold/40">
            <Shield className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-serif font-bold text-primary mb-2">No Active Membership</h2>
          <p className="text-sm text-foreground/70 mb-6">Your eldercare membership has not been activated yet. Choose a care plan to begin services.</p>
          <Link 
            href="/dashboard/renew" 
            className="inline-flex justify-center rounded-sm glass-button-gold px-6 py-3 text-sm font-bold text-white transition-all duration-200"
          >
            Choose Membership
          </Link>
        </div>
      ) : (
        <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
          <div className="bg-primary px-6 py-4 flex justify-between items-center text-white border-b-2 border-gold/40">
            <h2 className="text-base font-serif font-bold text-white flex items-center gap-2 tracking-wide">
              <Shield className="h-4 w-4 text-gold" />
              {subscription.carePlan?.name || "Care Plan"}
            </h2>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium tracking-wide
              ${subscription.status === 'ACTIVE' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                subscription.status === 'PENDING' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                subscription.status === 'SCHEDULED' ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30' :
                subscription.status === 'EXPIRED' ? 'bg-red-500/20 text-red-300 border border-red-500/30' :
                'bg-slate-500/20 text-slate-300 border border-slate-500/30'}`}
            >
              {subscription.status === "PENDING" && subscription.approvalStatus === "PENDING_APPROVAL"
                ? "PAID · PENDING APPROVAL"
                : subscription.status}
            </span>
          </div>

          <div className="p-6">
            <div className="grid sm:grid-cols-2 gap-6 mb-8">
              <div>
                <p className="text-sm font-medium text-slate-500 mb-1">Variant</p>
                <p className="text-slate-900 font-semibold">{subscription.variantType}</p>
              </div>
              <div>
                <p className="text-sm font-medium text-slate-500 mb-1">Duration</p>
                <p className="text-slate-900 font-semibold">{subscription.durationMonths} Months</p>
              </div>
              
              {subscription.startDate && (
                <div>
                  <p className="text-sm font-medium text-slate-500 mb-1 flex items-center gap-1">
                    <CalendarDays className="h-4 w-4" /> Start Date
                  </p>
                  <p className="text-slate-900 font-semibold">
                    {subscription.startDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })}
                  </p>
                </div>
              )}

              {subscription.endDate && (
                <div>
                  <p className="text-sm font-medium text-slate-500 mb-1 flex items-center gap-1">
                    <Clock className="h-4 w-4" /> Effective End Date
                  </p>
                  <p className="text-slate-900 font-semibold">
                    {subscription.endDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })}
                  </p>
                  {subscription.originalEndDate &&
                    parseCalendarDateKey(subscription.originalEndDate) !== parseCalendarDateKey(subscription.endDate) && (
                      <p className="text-xs text-emerald-700 font-medium mt-1">
                        Extended from original expiry:{" "}
                        {subscription.originalEndDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })}
                      </p>
                    )}
                </div>
              )}
            </div>

            {subscription.addOns.length > 0 && (
              <div className="border-t border-slate-100 pt-6">
                <h3 className="text-sm font-medium text-slate-900 mb-3">Selected Add-ons</h3>
                <ul className="space-y-2">
                  {subscription.addOns.map(sa => (
                    <li key={sa.id} className="flex items-start gap-2 text-sm text-slate-600">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
                      {sa.addOn.name}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          
          {subscription.status === "PENDING" && subscription.approvalStatus === "PENDING_APPROVAL" && (
            <div className="bg-amber-50 px-6 py-4 border-t border-amber-200 text-xs text-amber-900 flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-700 shrink-0" />
              <span>
                Your payment has been received. Our care coordination team is reviewing and activating your membership shortly.
              </span>
            </div>
          )}

          {subscription.status === 'EXPIRED' && !renewalState && (
            <div className="bg-red-500/10 px-6 py-4 border-t border-red-500/20 flex justify-between items-center">
              <p className="text-sm text-red-800 dark:text-red-300 font-medium">Your membership has expired.</p>
              <Link 
                href="/dashboard/renew"
                className="text-xs font-semibold text-white bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg transition-colors shadow-xs"
              >
                Renew Membership
              </Link>
            </div>
          )}

          {['ACTIVE', 'EXPIRING'].includes(subscription.status) && !renewalState && (
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 flex flex-wrap justify-between items-center gap-3">
              <p className="text-xs text-slate-600">Want to extend your plan, pause services while travelling, or request a home escort?</p>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/dashboard/out-of-station"
                  className="text-xs font-semibold text-[#091329] bg-white border border-slate-300 hover:bg-slate-100 px-3.5 py-2 rounded-lg transition-colors shadow-xs"
                >
                  Out of Station / Pause
                </Link>
                <Link
                  href={`/dashboard/renew?subscriptionId=${encodeURIComponent(subscription.id)}`}
                  className="text-xs font-semibold text-white bg-[#091329] hover:bg-[#162850] px-4 py-2 rounded-lg transition-colors shadow-xs"
                >
                  Renew Membership
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Active Add-On Services Summary */}
      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5 text-gold" />
            <h2 className="text-base font-serif font-bold text-primary">
              Add-On Services ({activeAddOns.length} Active{pendingApprovalAddOns.length > 0 ? ` · ${pendingApprovalAddOns.length} Pending Approval` : ""})
            </h2>
          </div>
          <Link
            href="/dashboard/add-ons"
            className="text-xs font-bold text-primary border-2 border-primary/20 bg-background hover:border-gold px-3 py-1.5 rounded-sm transition-colors"
          >
            Browse / Purchase Add-Ons →
          </Link>
        </div>
        {activeAddOns.length === 0 && pendingApprovalAddOns.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No active add-on services. You can add OHA Lite, OHA, 10-Hour OHA, or Adhoc OHA hours anytime.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {pendingApprovalAddOns.map((a) => (
              <div key={a.id} className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs space-y-1">
                <div className="flex justify-between font-semibold text-amber-950">
                  <span>{a.addOnNameSnapshot}</span>
                  <span className="font-mono text-amber-800">{a.purchaseNumber}</span>
                </div>
                <p className="text-amber-900 font-medium">
                  Payment Verified · Pending Admin Approval
                </p>
              </div>
            ))}
            {activeAddOns.map((a) => (
              <div key={a.id} className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 text-xs space-y-1">
                <div className="flex justify-between font-semibold text-slate-900">
                  <span>{a.addOnNameSnapshot}</span>
                  <span className="font-mono text-emerald-700">{a.purchaseNumber}</span>
                </div>
                <p className="text-slate-600">
                  {a.billingModel === "RECURRING_DURATION"
                    ? `${a.serviceStartDate ? `Valid ${formatDisplayDate(a.serviceStartDate)} – ` : "Independent Expiry: "}${a.expiresAt ? formatDisplayDate(a.expiresAt) : "Active"}`
                    : a.totalHoursPurchased !== null
                    ? `Balance: ${a.hoursRemaining ?? 0} / ${a.totalHoursPurchased} hrs remaining${a.expiresAt ? ` · Valid until ${formatDisplayDate(a.expiresAt)}` : ""}`
                    : "Active"}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {renewalState && (
        <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6">
          <h2 className="text-base font-serif font-bold text-primary mb-4 flex items-center gap-2">
            <Receipt className="h-5 w-5 text-gold" />
            Membership Renewal Status
          </h2>
          
          <div className="bg-muted/30 border border-border/40 rounded-xl p-5">
            <p className="font-semibold text-foreground text-base">{renewalState.renewal.planName}</p>
            <p className="text-xs text-muted-foreground mb-4">{renewalState.renewal.durationMonths} Months • {renewalState.renewal.variantType}</p>
            
            {!renewalState.payment && renewalState.renewal.status === 'SUBMITTED' && (
              <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 bg-amber-500/10 px-3.5 py-2.5 rounded-lg font-medium text-xs border border-amber-500/20">
                <Clock className="h-4 w-4" /> Awaiting Admin Approval
              </div>
            )}

            {!renewalState.payment && renewalState.renewal.status === 'APPROVED' && (
              <div>
                <div className="flex items-center gap-2 text-blue-800 dark:text-blue-300 bg-blue-500/10 px-3.5 py-2.5 rounded-lg font-medium text-xs border border-blue-500/20 mb-4">
                  <AlertCircle className="h-4 w-4" /> Payment Required
                </div>
                <form action={async () => {
                  "use server"
                  await initiateRenewalCheckout(renewalState.renewal.id)
                }}>
                  <button type="submit" className="bg-[#091329] text-white hover:bg-[#162850] px-4 py-2 rounded-lg font-medium text-xs shadow-xs transition-colors">
                    Proceed to Checkout
                  </button>
                </form>
              </div>
            )}

            {renewalState.payment && renewalState.payment.status === 'VERIFICATION_PENDING' && (
              <div className="flex items-center gap-2 text-indigo-800 dark:text-indigo-300 bg-indigo-500/10 px-3.5 py-2.5 rounded-lg font-medium text-xs border border-indigo-500/20">
                <Clock className="h-4 w-4" /> Payment Pending Verification
              </div>
            )}

            {renewalState.payment && renewalState.payment.status === 'VERIFIED' && (
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 bg-emerald-500/10 px-3.5 py-2.5 rounded-lg font-medium text-xs border border-emerald-500/20">
                <CheckCircle2 className="h-4 w-4" /> Payment Verified
              </div>
            )}

            {renewalState.payment && renewalState.payment.status === 'REJECTED' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300 bg-rose-500/10 px-3.5 py-2.5 rounded-lg font-medium text-xs border border-rose-500/20">
                  <AlertCircle className="h-4 w-4" /> Payment Verification Rejected
                </div>
                {renewalState.payment.notes && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 ml-1">Reason: {renewalState.payment.notes}</p>
                )}
                <form action={async () => {
                  "use server"
                  await initiateRenewalCheckout(renewalState.renewal.id)
                }} className="mt-2">
                  <button type="submit" className="bg-[#091329] text-white hover:bg-[#162850] px-4 py-2 rounded-lg font-medium text-xs shadow-xs transition-colors">
                    Retry Payment
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
