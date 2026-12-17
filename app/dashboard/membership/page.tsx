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
      <div className="bg-white p-8 rounded-xl border border-slate-200 text-center">
        <h2 className="text-xl font-semibold text-slate-900 mb-2">No Membership Found</h2>
        <p className="text-slate-600 mb-6">You don't currently have an active membership to view.</p>
        <Link href="/dashboard/renew" className="text-amber-600 font-semibold hover:text-amber-700">
          Choose a Membership &rarr;
        </Link>
      </div>
    )
  }

  const variant = subscription.carePlan?.variants[0]

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-[#091329] dark:text-amber-300 font-medium">My Membership</span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] dark:text-white">Membership Details</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Detailed view of your current membership inclusions and services.</p>
        </div>
      </div>

      <div className="bg-card rounded-xl border border-border/60 shadow-xs overflow-hidden">
        <div className="p-6 border-b border-border/40 bg-muted/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#091329] dark:text-white">{subscription.carePlan?.name}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">{subscription.variantType} • {subscription.durationMonths} Months</p>
            {subscription.endDate && (
              <p className="text-xs text-slate-600 mt-2">
                Effective Expiry:{" "}
                <strong className="text-[#091329]">
                  {subscription.endDate.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}
                </strong>
                {subscription.originalEndDate &&
                  parseCalendarDateKey(subscription.originalEndDate) !== parseCalendarDateKey(subscription.endDate) && (
                    <span className="ml-2 text-emerald-700 font-medium">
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
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#091329] hover:bg-slate-50 shrink-0"
          >
            <Plane className="h-3.5 w-3.5 text-[#B08A4A]" />
            Out of Station & Pause Services
          </Link>
        </div>

        {variant && variant.services.length > 0 ? (
          <div className="p-6">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-4">Included Services</h3>
            <ul className="grid sm:grid-cols-2 gap-y-4 gap-x-8">
              {variant.services.map(service => (
                <li key={service.id} className="flex gap-3 text-sm p-3 rounded-lg bg-muted/20 border border-border/40">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-medium text-foreground block">{service.serviceName}</span>
                    {service.serviceNote && (
                      <span className="text-muted-foreground text-xs mt-0.5 block">{service.serviceNote}</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="p-8 flex items-center justify-center text-muted-foreground text-sm">
            No specific services listed for this plan.
          </div>
        )}
      </div>

      {/* Independent Add-On Services Card */}
      <div className="bg-card rounded-xl border border-border/60 shadow-xs p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5 text-[#B08A4A]" />
            <div>
              <h2 className="text-base font-semibold text-[#091329] dark:text-white">
                Add-On Services &amp; Hour Balances
              </h2>
              <p className="text-xs text-muted-foreground">
                Add-on expiries and hourly packages operate independently of your main membership dates.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/add-ons"
            className="text-xs font-semibold text-[#091329] border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 rounded-lg shrink-0"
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
