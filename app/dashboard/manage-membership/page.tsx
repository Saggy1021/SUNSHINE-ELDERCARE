import { getUserSubscription } from "@/app/actions/membership"
import Link from "next/link"
import { ArrowRight, RefreshCw, PlusCircle } from "lucide-react"

export default async function ManageMembershipPage() {
  const subscription = await getUserSubscription()

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/50 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">Manage Membership</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">Manage Membership</h1>
          <p className="text-sm text-foreground/70 mt-0.5">Update your eldercare preferences, adjust package duration, and manage renewals.</p>
        </div>
      </div>

      {!subscription ? (
        <div className="bg-card p-8 rounded-sm border-2 border-primary/20 text-center max-w-lg mx-auto shadow-[4px_4px_0_#162850]">
          <p className="text-sm text-foreground/60 mb-4">You do not currently have an active membership to manage.</p>
          <Link href="/dashboard/renew" className="inline-flex items-center gap-2 text-xs font-bold glass-button-gold px-5 py-2.5 rounded-sm transition-all">
            Choose a Membership <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4 max-w-3xl">
          <Link href="/dashboard/renew" className="block group">
            <div className="bg-card p-6 rounded-sm border-2 border-primary/20 hover:border-gold/60 shadow-[4px_4px_0_#162850] transition-transform hover:-translate-y-0.5 h-full">
              <RefreshCw className="h-7 w-7 text-gold mb-3 group-hover:rotate-180 transition-transform duration-500" />
              <h2 className="text-base font-serif font-bold text-primary mb-1.5">Renew Membership</h2>
              <p className="text-xs text-foreground/65 leading-relaxed">Extend your membership duration or transition seamlessly to another Care Plan.</p>
            </div>
          </Link>
          
          <div className="bg-muted/40 p-6 rounded-sm border-2 border-primary/10 opacity-75 cursor-not-allowed">
            <PlusCircle className="h-7 w-7 text-foreground/40 mb-3" />
            <h2 className="text-base font-serif font-bold text-foreground/60 mb-1.5">Manage Add-ons</h2>
            <p className="text-xs text-foreground/50 leading-relaxed">Modify your customized ancillary care perks. (Coming soon)</p>
          </div>
        </div>
      )}
    </div>
  )
}
