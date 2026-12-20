import { getUserSubscription } from "@/app/actions/membership"
import { auth } from "@/auth"
import Link from "next/link"
import { CheckCircle2, Plane, PackagePlus } from "lucide-react"
import { parseCalendarDateKey } from "@/lib/services/out-of-station/date-utils"
import { db } from "@/lib/db"
import { getMemberAddOnsStateCore } from "@/lib/services/add-ons/purchases"

export default async function MembershipDetailsPage() {
  const session = await auth()
  const [subscription, addOnsState] = await Promise.all([
    getUserSubscription(),
    session?.user?.id ? getMemberAddOnsStateCore(session.user.id, db) : Promise.resolve(null),
  ])

  if (!subscription) {
    return (
      <div className="bg-card p-8 rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] text-center">
        <h2 className="text-xl font-serif font-bold text-primary mb-2">No Membership Found</h2>
        <p className="text-foreground/70 mb-6">You don&apos;t currently have an active membership to view.</p>
        <Link href="/dashboard/renew" className="text-gold font-bold hover:underline">
          Choose a Membership &rarr;
        </Link>
      </div>
    )
  }

  const variant = subscription.variantType
    ? subscription.carePlan?.variants.find((v) => v.variantType === subscription.variantType)
    : subscription.carePlan?.variants[0]

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/55 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">My Membership</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">Membership Details</h1>
          <p className="text-sm font-serif text-foreground/70 mt-0.5">Detailed view of your current membership inclusions and services.</p>
        </div>
      </div>

      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
        <div className="p-6 border-b-2 border-gold/40 bg-primary text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-serif font-bold text-white">{subscription.carePlan?.name}</h2>
            <p className="text-xs font-mono text-gold/90 mt-0.5">{subscription.variantType} • {subscription.durationMonths} Months</p>
            {subscription.endDate && (
              <p className="text-xs text-white/80 mt-2">
                Effective Expiry:{" "}
                <strong className="text-gold font-mono">
                  {subscription.endDate.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}
                </strong>
                {subscription.originalEndDate &&
                  parseCalendarDateKey(subscription.originalEndDate) !== parseCalendarDateKey(subscription.endDate) && (
                    <span className="ml-2 text-emerald-300 font-medium">
                      (Original:{" "}
                      {subscription.originalEndDate.toLocaleDateString("en-GB", {
                        day: "2-digit",
                        month: "long",
                        year: "numeric",
                      })}
                      )
                    </span>
                  )}
              </p>
            )}
          </div>
          <Link
            href="/dashboard/out-of-station"
            className="inline-flex items-center gap-2 rounded-sm border-2 border-gold/50 bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-gold hover:text-primary transition-colors shrink-0"
          >
            <Plane className="h-3.5 w-3.5 text-gold" />
            Out of Station &amp; Pause Services
          </Link>
        </div>

        {variant && variant.services.length > 0 ? (
          <div className="p-6">
            <h3 className="text-xs font-bold text-primary uppercase tracking-wider mb-4">Included Services</h3>
            <ul className="grid sm:grid-cols-2 gap-y-4 gap-x-8">
              {variant.services.map(service => (
                <li key={service.id} className="flex gap-3 text-sm p-3.5 rounded-sm bg-background border-2 border-primary/10">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-primary block">{service.serviceName}</span>
                    {service.serviceNote && (
                      <span className="text-foreground/65 text-xs mt-0.5 block">{service.serviceNote}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="p-8 flex items-center justify-center text-foreground/60 text-sm">
            No specific services listed for this plan.
          </div>
        )}
      </div>

      {/* Independent Add-On Services Card */}
      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5 text-gold" />
            <div>
              <h2 className="text-base font-serif font-bold text-primary">
                Add-On Services &amp; Hour Balances
              </h2>
              <p className="text-xs text-foreground/65">
                Add-on expiries and hourly packages operate independently of your main membership dates.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/add-ons"
            className="text-xs font-bold text-primary border-2 border-primary/20 bg-background hover:border-gold px-3 py-1.5 rounded-sm shrink-0 transition-colors"
          >
            Manage / Buy Add-Ons →
          </Link>
        </div>

        {!addOnsState?.activeAddOns?.length ? (
          <p className="text-xs text-muted-foreground">No active add-on packages on your account.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {addOnsState.activeAddOns.map((a: any) => (
              <div key={a.id} className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 text-xs space-y-1">
                <div className="flex justify-between font-semibold text-slate-900">
                  <span>{a.addOnNameSnapshot}</span>
                  <span className="font-mono text-emerald-700">{a.purchaseNumber}</span>
                </div>
                <p className="text-slate-600">
                  {a.billingModel === "RECURRING_DURATION"
                    ? `Expires ${a.expiresAt ? new Date(a.expiresAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "Active"}`
                    : a.totalHoursPurchased !== null
                    ? `${a.hoursRemaining ?? 0} / ${a.totalHoursPurchased} hrs remaining`
                    : "Active"}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
