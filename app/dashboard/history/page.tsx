import { getMembershipHistory } from "@/app/actions/membership"
import { auth } from "@/auth"
import { Shield, CalendarDays } from "lucide-react"

export default async function MembershipHistoryPage() {
  const history = await getMembershipHistory()

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/50 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">History</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">Membership History</h1>
          <p className="text-sm text-foreground/70 mt-0.5">Review all your past and current memberships and subscriptions.</p>
        </div>
      </div>

      <div className="space-y-3.5">
        {history.length === 0 ? (
          <div className="bg-card p-10 rounded-sm border-2 border-primary/20 text-center text-foreground/60 text-sm max-w-lg mx-auto shadow-[4px_4px_0_#162850]">
            <Shield className="w-8 h-8 mx-auto mb-2 opacity-50 text-gold" />
            No membership history found.
          </div>
        ) : (
          history.map((sub) => {
            const planName = sub.customPlan ? sub.customPlan.name : (sub.carePlan?.name || "Care Plan")
            const isCustom = !!sub.customPlan

            return (
              <div key={sub.id} className="bg-card p-5 rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] flex flex-col md:flex-row justify-between md:items-center gap-4 transition-transform hover:-translate-y-0.5">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Shield className="h-4 w-4 text-gold" />
                    <h3 className="font-serif font-bold text-primary text-base">{planName}</h3>
                    {isCustom && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gold/15 text-gold border border-gold/30 uppercase tracking-wider">
                        Custom Plan
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-foreground/60">
                    {sub.durationMonths} Months • {sub.variantType || 'Custom Variant'}
                  </p>
                </div>
                
                <div className="flex flex-col gap-2 md:items-end">
                  <span className={`px-3 py-1 rounded-full text-xs font-mono font-bold tracking-wide w-fit backdrop-blur-xs
                    ${sub.status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-800 border border-emerald-500/30' :
                      sub.status === 'PENDING' ? 'bg-amber-500/10 text-amber-800 border border-amber-500/30' :
                      sub.status === 'SCHEDULED' ? 'bg-sky-500/10 text-sky-800 border border-sky-500/30' :
                      sub.status === 'EXPIRED' ? 'bg-rose-500/10 text-rose-800 border border-rose-500/30' :
                      'bg-muted text-foreground/70 border border-border'}`}
                  >
                    {sub.status}
                  </span>
                  
                  {(sub.startDate || sub.endDate) && (
                    <div className="text-xs text-foreground/60 flex items-center gap-1.5 font-mono">
                      <CalendarDays className="h-3.5 w-3.5 text-gold" />
                      {sub.startDate ? sub.startDate.toLocaleDateString('en-GB') : '?'} → {sub.endDate ? sub.endDate.toLocaleDateString('en-GB') : '?'}
                    </div>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
