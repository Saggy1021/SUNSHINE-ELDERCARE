import { getRenewalRequests } from "@/app/actions/admin"
import RenewalActions from "@/components/yoga/admin/renewal-actions"
import { RefreshCw, CalendarDays } from "lucide-react"

export default async function AdminRenewalsPage() {
  const requests = await getRenewalRequests()

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end pb-2 border-b border-primary/10">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary flex items-center gap-2">
            <RefreshCw className="h-6 w-6 text-gold" /> Renewal Requests
          </h1>
          <p className="text-sm text-foreground/60 mt-1">Review and approve membership renewal applications.</p>
        </div>
      </div>

      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-primary/5 border-b border-primary/10 text-primary text-xs font-bold uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Member</th>
                <th className="px-5 py-3.5">Requested Plan</th>
                <th className="px-5 py-3.5">Duration</th>
                <th className="px-5 py-3.5">Total</th>
                <th className="px-5 py-3.5">Start Date</th>
                <th className="px-5 py-3.5">Submitted</th>
                <th className="px-5 py-3.5">Type</th>
                <th className="px-5 py-3.5 text-right">Action / Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-primary/10">
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-foreground/60">
                    No renewal requests found.
                  </td>
                </tr>
              ) : requests.map((req) => (
                <tr key={req.id} className="hover:bg-primary/[0.03] transition-colors">
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-primary">{req.user.name || "Unknown"}</p>
                    <p className="text-xs text-foreground/60 mt-0.5">{req.user.email}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-primary">{req.planName}</p>
                    <p className="text-xs text-foreground/50 uppercase font-mono mt-0.5">{req.variantType}</p>
                  </td>
                  <td className="px-5 py-3.5 text-foreground/80 font-medium">{req.durationMonths} Months</td>
                  <td className="px-5 py-3.5 font-bold font-mono tabular-nums text-primary">₹{req.documentedTotal.toString()}</td>
                  <td className="px-5 py-3.5 text-foreground/80">
                    <div className="flex items-center gap-1.5 text-xs font-mono">
                      <CalendarDays className="h-3.5 w-3.5 text-gold" />
                      {req.requestedStartDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-foreground/60 text-xs font-mono">
                    {req.createdAt.toLocaleDateString('en-GB')}
                  </td>
                  <td className="px-5 py-3.5">
                    <span className={`inline-flex items-center px-2.5 py-0.5 text-xs font-bold rounded-full ${
                      req.requestType === 'UPGRADE' ? 'bg-purple-500/10 text-purple-800 border border-purple-500/30' : 'bg-sky-500/10 text-sky-800 border border-sky-500/30'
                    }`}>
                      {req.requestType}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 flex justify-end">
                    <RenewalActions requestId={req.id} status={req.status} requestType={req.requestType} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
