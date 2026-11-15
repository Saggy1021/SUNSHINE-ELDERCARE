import { db } from "@/lib/db"
import { getUserSubscription, getUserRenewalState } from "@/app/actions/membership"
import { auth } from "@/auth"
import Link from "next/link"
import Image from "next/image"
import { Shield, Clock, CalendarDays, CheckCircle2, Receipt, AlertCircle, Fingerprint } from "lucide-react"
import { initiateRenewalCheckout } from "@/app/actions/checkout"

function formatDateIST(date: Date | string | null | undefined): string {
  if (!date) return "—"
  try {
    const d = typeof date === "string" ? new Date(date) : date
    if (isNaN(d.getTime())) return "—"
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(d)
  } catch {
    return "—"
  }
}

export default async function DashboardPage() {
  const session = await auth()
  const userId = session?.user?.id

  const [subscription, renewalState, memberProfile] = await Promise.all([
    getUserSubscription(),
    getUserRenewalState(),
    userId
      ? db.memberProfile.findUnique({
          where: { userId },
          select: { memberId: true, firstName: true, lastName: true },
        })
      : null,
  ])

  return (
    <div className="space-y-6">
      {/* Member Sunrise Welcome Stage Banner */}
      <div className="relative overflow-hidden rounded-md border-2 border-primary/25 bg-card p-6 sm:p-8 shadow-[6px_6px_0_#162850]">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 opacity-20 pointer-events-none select-none hidden md:block">
          <Image
            src="/images/Warm Apartment Arrival.png"
            alt="Atmosphere"
            fill
            className="object-cover object-right"
          />
        </div>
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <nav className="flex items-center gap-1.5 text-xs text-foreground/50 mb-1 font-mono uppercase tracking-wider">
              <span>Member</span>
              <span>/</span>
              <span className="text-primary font-bold">Overview</span>
            </nav>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-primary">
              Welcome, {session?.user?.name || "Member"}
            </h1>
            <p className="text-sm font-serif text-foreground/75 mt-1 max-w-xl">
              Manage your Sunshine Eldercare care plan, family profiles, and membership perks.
            </p>
          </div>
          <div className="bg-background/90 backdrop-blur-xs border-2 border-primary/20 rounded-md p-3 px-4 flex items-center gap-3 shadow-[2px_2px_0_#162850] shrink-0">
            <div className="bg-gold/15 p-2 rounded-md text-gold border border-gold/40">
              <Fingerprint className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[10px] font-mono font-bold text-foreground/60 uppercase tracking-wider">Member ID</p>
              <p className="font-mono font-bold text-primary text-sm">{memberProfile?.memberId || "UNASSIGNED"}</p>
            </div>
          </div>
        </div>
      </div>

      {!subscription ? (
        <div className="bg-card p-10 rounded-md border-2 border-primary/20 shadow-[4px_4px_0_#162850] text-center max-w-xl mx-auto">
          <div className="h-14 w-14 rounded-md bg-gold/15 text-gold flex items-center justify-center mx-auto mb-4 border-2 border-gold/40 shadow-xs">
            <Shield className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-display font-bold text-primary mb-2">No Active Membership</h2>
          <p className="text-sm text-foreground/70 mb-6">Your eldercare membership has not been activated yet. Choose a care plan to begin services.</p>
          <Link 
            href="/dashboard/renew" 
            className="inline-flex justify-center rounded-md bg-gold px-6 py-3 text-sm font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150"
          >
            Choose Care Plan
          </Link>
        </div>
      ) : (
        <div className="bg-card rounded-md border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
          <div className="bg-primary px-6 py-4 flex justify-between items-center text-primary-foreground border-b-2 border-primary/20">
            <h2 className="text-base font-display font-bold text-white flex items-center gap-2">
              <Shield className="h-4 w-4 text-gold" />
              {subscription.carePlan?.name || "Care Plan"}
            </h2>
            <span className={`px-2.5 py-0.5 rounded-xs text-xs font-mono font-bold tracking-wide
              ${subscription.status === 'ACTIVE' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' :
                subscription.status === 'PENDING' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' :
                subscription.status === 'SCHEDULED' ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40' :
                subscription.status === 'EXPIRED' ? 'bg-red-500/20 text-red-300 border border-red-500/40' :
                'bg-slate-500/20 text-slate-300 border border-slate-500/40'}`}
            >
              {subscription.status}
            </span>
          </div>

          <div className="p-6">
            <div className="grid sm:grid-cols-2 gap-6 mb-8">
              <div>
                <p className="text-xs uppercase tracking-wider font-bold text-foreground/50 mb-1">Variant</p>
                <p className="text-primary font-bold text-base">{subscription.variantType}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider font-bold text-foreground/50 mb-1">Duration</p>
                <p className="text-primary font-bold text-base">{subscription.durationMonths} Months</p>
              </div>
              
              {subscription.startDate && (
                <div>
                  <p className="text-xs uppercase tracking-wider font-bold text-foreground/50 mb-1 flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5 text-gold" /> Start Date
                  </p>
                  <p className="text-primary font-mono font-semibold">
                    {formatDateIST(subscription.startDate)}
                  </p>
                </div>
              )}

              {subscription.endDate && (
                <div>
                  <p className="text-xs uppercase tracking-wider font-bold text-foreground/50 mb-1 flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-gold" /> End Date
                  </p>
                  <p className="text-primary font-mono font-semibold">
                    {formatDateIST(subscription.endDate)}
                  </p>
                </div>
              )}
            </div>

            {subscription.addOns.length > 0 && (
              <div className="border-t-2 border-primary/10 pt-6">
                <h3 className="text-xs uppercase tracking-wider font-bold text-primary mb-3">Selected Add-ons</h3>
                <ul className="space-y-2">
                  {subscription.addOns.map(sa => (
                    <li key={sa.id} className="flex items-start gap-2 text-sm text-foreground/80">
                      <CheckCircle2 className="h-4 w-4 text-gold mt-0.5 shrink-0" />
                      <span className="font-semibold text-primary">{sa.addOn.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          
          {subscription.status === 'EXPIRED' && !renewalState && (
            <div className="bg-red-500/10 px-6 py-4 border-t-2 border-red-500/20 flex justify-between items-center">
              <p className="text-sm text-red-800 font-bold">Your membership has expired.</p>
              <Link 
                href="/dashboard/renew"
                className="text-xs font-bold text-primary bg-gold hover:bg-gold/90 px-4 py-2 rounded-md shadow-xs transition-colors"
              >
                Renew Membership
              </Link>
            </div>
          )}
        </div>
      )}

      {renewalState && (
        <div className="bg-card rounded-md border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6">
          <h2 className="text-base font-display font-bold text-primary mb-4 flex items-center gap-2">
            <Receipt className="h-5 w-5 text-gold" />
            Membership Renewal Status
          </h2>
          
          <div className="bg-primary/5 border border-primary/15 rounded-md p-5">
            <p className="font-display font-bold text-primary text-base">{renewalState.renewal.planName}</p>
            <p className="text-xs text-foreground/60 mb-4">{renewalState.renewal.durationMonths} Months • {renewalState.renewal.variantType}</p>
            
            {!renewalState.payment && renewalState.renewal.status === 'SUBMITTED' && (
              <div className="flex items-center gap-2 text-amber-900 bg-amber-100 px-3.5 py-2.5 rounded-md font-bold text-xs border border-amber-300">
                <Clock className="h-4 w-4 text-amber-800" /> Awaiting Admin Approval
              </div>
            )}

            {!renewalState.payment && renewalState.renewal.status === 'APPROVED' && (
              <div>
                <div className="flex items-center gap-2 text-sky-900 bg-sky-100 px-3.5 py-2.5 rounded-md font-bold text-xs border border-sky-300 mb-4">
                  <AlertCircle className="h-4 w-4 text-sky-800" /> Payment Required
                </div>
                <form action={async () => {
                  "use server"
                  await initiateRenewalCheckout(renewalState.renewal.id)
                }}>
                  <button type="submit" className="bg-gold text-primary font-bold hover:bg-gold/90 px-5 py-2.5 rounded-md text-xs shadow-[2px_2px_0_#162850] transition-all">
                    Proceed to Checkout
                  </button>
                </form>
              </div>
            )}

            {renewalState.payment && renewalState.payment.status === 'VERIFICATION_PENDING' && (
              <div className="flex items-center gap-2 text-indigo-900 bg-indigo-100 px-3.5 py-2.5 rounded-md font-bold text-xs border border-indigo-300">
                <Clock className="h-4 w-4 text-indigo-800" /> Payment Pending Verification
              </div>
            )}

            {renewalState.payment && renewalState.payment.status === 'VERIFIED' && (
              <div className="flex items-center gap-2 text-emerald-900 bg-emerald-100 px-3.5 py-2.5 rounded-md font-bold text-xs border border-emerald-300">
                <CheckCircle2 className="h-4 w-4 text-emerald-800" /> Payment Verified
              </div>
            )}

            {renewalState.payment && renewalState.payment.status === 'REJECTED' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-rose-900 bg-rose-100 px-3.5 py-2.5 rounded-md font-bold text-xs border border-rose-300">
                  <AlertCircle className="h-4 w-4 text-rose-800" /> Payment Verification Rejected
                </div>
                {renewalState.payment.notes && (
                  <p className="text-xs text-rose-700 ml-1">Reason: {renewalState.payment.notes}</p>
                )}
                <form action={async () => {
                  "use server"
                  await initiateRenewalCheckout(renewalState.renewal.id)
                }} className="mt-2">
                  <button type="submit" className="bg-gold text-primary font-bold hover:bg-gold/90 px-5 py-2.5 rounded-md text-xs shadow-[2px_2px_0_#162850] transition-all">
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
