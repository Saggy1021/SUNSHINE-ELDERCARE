import { getUserSubscription } from "@/app/actions/membership"
import { auth } from "@/auth"
import Link from "next/link"
import { CheckCircle2, ShieldAlert } from "lucide-react"

export default async function MembershipDetailsPage() {
  const session = await auth()
  const subscription = await getUserSubscription()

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

  // Select variant matching subscription.variantType; do not silently fallback to another variant
  const variant = subscription.variantType
    ? subscription.carePlan?.variants.find(v => v.variantType === subscription.variantType)
    : subscription.carePlan?.variants[0]

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/50 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">My Membership</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">Membership Details</h1>
          <p className="text-sm text-foreground/70 mt-0.5">Detailed view of your current membership inclusions and services.</p>
        </div>
      </div>

      <div className="rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden bg-card">
        <div className="p-6 border-b-2 border-gold/40 bg-primary text-white">
          <h2 className="text-lg font-serif font-bold text-white tracking-wide">{subscription.carePlan?.name}</h2>
          <p className="text-xs text-gold/90 mt-1 font-mono">{subscription.variantType || "Standard"} • {subscription.durationMonths || 1} Months</p>
        </div>

        {variant ? (
          variant.services.length > 0 ? (
            <div className="p-6 bg-card">
              <h3 className="text-xs font-bold text-primary uppercase tracking-wider mb-4">Included Services</h3>
              <ul className="grid sm:grid-cols-2 gap-y-4 gap-x-8">
                {variant.services.map(service => (
                  <li key={service.id} className="flex gap-3 text-sm p-3.5 rounded-sm bg-card border-2 border-primary/10">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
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
            <div className="p-8 flex items-center justify-center text-foreground/60 text-sm bg-card/85 backdrop-blur-xl">
              No specific services listed for this plan.
            </div>
          )
        ) : (
          <div className="p-8 flex items-center justify-center text-foreground/60 text-sm bg-card/85 backdrop-blur-xl">
            Inclusions for this variant ({subscription.variantType || "Custom"}) are not currently available.
          </div>
        )}
      </div>
    </div>
  )
}
