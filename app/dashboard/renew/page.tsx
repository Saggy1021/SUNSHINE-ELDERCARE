import { getCarePlanCatalog } from "@/app/actions/care-plans"
import { getActiveAddOns } from "@/app/actions/membership"
import RenewalWorkflow from "@/components/yoga/member/renewal-workflow"

export default async function RenewMembershipPage() {
  const plansResult = await getCarePlanCatalog()
  const plans = plansResult.success && plansResult.data ? plansResult.data : []
  const addOns = await getActiveAddOns()

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/50 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">Renew Membership</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">Renew Membership</h1>
          <p className="text-sm text-foreground/70 mt-0.5">Select your preferred package, duration, and start date.</p>
        </div>
      </div>

      <div className="bg-card p-6 sm:p-8 rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850]">
        <RenewalWorkflow plans={plans} addOns={addOns} />
      </div>
    </div>
  )
}
