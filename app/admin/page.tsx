import { getAdminDashboardData } from "@/app/actions/admin"
import Link from "next/link"
import { Users, Activity, AlertCircle, RefreshCw, ClipboardList, MessageSquare, ArrowRight, Clock, ShieldCheck } from "lucide-react"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { AuthorizationService } from "@/lib/services/authorization"
import { PERMISSIONS } from "@/lib/auth/permissions"

export default async function AdminDashboardPage() {
  const session = await auth()
  if (session?.user?.id) {
    const canViewMembers = await AuthorizationService.can(session.user.id, "MEMBER_VIEW")
    if (!canViewMembers) {
      const canViewPayroll = await AuthorizationService.can(session.user.id, PERMISSIONS.PAYROLL_VIEW)
      if (canViewPayroll) {
        redirect("/admin/payroll/salaries")
      }
    }
  }

  const { metrics, queue } = await getAdminDashboardData();

  const statCards = [
    { name: "Total Members", value: metrics.totalMembers, icon: Users, iconColor: "text-primary", iconBg: "bg-primary/10 border-primary/20" },
    { name: "Active Memberships", value: metrics.activeMembers, icon: Activity, iconColor: "text-emerald-700", iconBg: "bg-emerald-50 border-emerald-200" },
    { name: "Pending Renewals", value: metrics.pendingRenewals, icon: RefreshCw, iconColor: "text-amber-700", iconBg: "bg-amber-50 border-amber-200" },
    { name: "Pending Payments", value: metrics.pendingPayments, icon: ClipboardList, iconColor: "text-gold", iconBg: "bg-gold/15 border-gold/30" },
  ]

  const totalActionItems =
    queue.pendingRenewals.length +
    queue.pendingPayments.length +
    queue.unresolvedFeedback.length +
    queue.newInquiries.length

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-primary/10">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">Admin Dashboard</h1>
          <p className="text-sm text-foreground/60 mt-1">Operational metrics and high-priority administrative tasks.</p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/admin/members/new"
            className="inline-flex items-center gap-2 px-5 py-2.5 glass-button-primary text-sm font-bold rounded-lg transition-all duration-200"
          >
            + Onboard Member
          </Link>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((stat) => (
          <div key={stat.name} className="bg-card p-5 rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] hover:-translate-y-0.5 transition-transform duration-200 flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-foreground/60">{stat.name}</p>
              <p className="text-3xl font-bold font-mono tabular-nums tracking-tight text-primary">{stat.value}</p>
            </div>
            <div className={`p-3 rounded-sm border-2 ${stat.iconBg}`}>
              <stat.icon className={`h-5 w-5 ${stat.iconColor}`} />
            </div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Needs Attention Queue */}
        <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden flex flex-col h-full">
          <div className="px-6 py-4 border-b-2 border-primary/10 flex items-center justify-between bg-muted/40">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600" />
              <h2 className="text-xs font-bold text-primary font-serif uppercase tracking-wider">Needs Attention</h2>
            </div>
            <span className="text-xs font-bold font-mono px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 border border-amber-500/30">
              {totalActionItems} items
            </span>
          </div>
          
          <div className="p-6 flex-1 space-y-6">
            
            {/* Pending Renewals */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/60">Pending Renewals ({queue.pendingRenewals.length})</h3>
                <Link href="/admin/renewals" className="text-xs text-gold hover:underline font-bold">View all</Link>
              </div>
              {queue.pendingRenewals.length === 0 ? (
                <div className="p-4 rounded-lg bg-card/50 border border-primary/10 text-xs text-foreground/50 text-center">
                  No pending renewal requests.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {queue.pendingRenewals.map(req => (
                    <li key={req.id} className="flex justify-between items-center bg-card/70 backdrop-blur-sm p-3.5 rounded-lg border border-primary/10 hover:border-gold/40 hover:shadow-sm transition-all">
                      <div>
                        <p className="font-semibold text-primary text-sm">{req.user.name || req.user.email}</p>
                        <p className="text-xs text-foreground/60 mt-0.5">{req.planName} · {req.durationMonths}m</p>
                      </div>
                      <Link href="/admin/renewals" className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 px-3 py-1.5 rounded-lg transition-colors">
                        Review <ArrowRight className="h-3 w-3" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Pending Payments */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/60">Pending Payments ({queue.pendingPayments.length})</h3>
                <Link href="/admin/payments" className="text-xs text-gold hover:underline font-bold">View all</Link>
              </div>
              {queue.pendingPayments.length === 0 ? (
                <div className="p-4 rounded-lg bg-card/50 border border-primary/10 text-xs text-foreground/50 text-center">
                  No pending payments.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {queue.pendingPayments.map(payment => (
                    <li key={payment.id} className="flex justify-between items-center bg-card/70 backdrop-blur-sm p-3.5 rounded-lg border border-primary/10 hover:border-gold/40 hover:shadow-sm transition-all">
                      <div>
                        <p className="font-semibold text-primary text-sm">{payment.user.name || payment.user.email}</p>
                        <p className="text-xs text-foreground/60 mt-0.5 font-mono tabular-nums">₹{payment.amount.toString()} · {payment.paymentMethod}</p>
                      </div>
                      <Link href="/admin/payments" className="inline-flex items-center gap-1 text-xs font-bold text-primary bg-primary/10 hover:bg-primary/20 border border-primary/20 px-3 py-1.5 rounded-lg transition-colors">
                        Review <ArrowRight className="h-3 w-3" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Unresolved Feedback */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/60">Unresolved Feedback ({queue.unresolvedFeedback.length})</h3>
                <Link href="/admin/feedback" className="text-xs text-gold hover:underline font-bold">View all</Link>
              </div>
              {queue.unresolvedFeedback.length === 0 ? (
                <div className="p-4 rounded-lg bg-card/50 border border-primary/10 text-xs text-foreground/50 text-center">
                  No unresolved feedback.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {queue.unresolvedFeedback.map(fb => (
                    <li key={fb.id} className="flex justify-between items-center bg-card/70 backdrop-blur-sm p-3.5 rounded-lg border border-primary/10 hover:border-gold/40 hover:shadow-sm transition-all">
                      <div className="min-w-0 pr-2">
                        <p className="font-semibold text-primary text-sm truncate">{fb.user.name || fb.user.email}</p>
                        <p className="text-xs text-foreground/60 truncate max-w-xs mt-0.5">{fb.message}</p>
                      </div>
                      <Link href="/admin/feedback" className="inline-flex items-center gap-1 text-xs font-bold text-foreground/70 bg-card hover:bg-primary/5 border border-primary/20 px-3 py-1.5 rounded-lg transition-colors shrink-0">
                        View <ArrowRight className="h-3 w-3" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

          </div>
        </div>

        {/* Secondary Metrics / Status Overview */}
        <div className="space-y-6">
          <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6">
            <h2 className="text-xs font-bold text-primary uppercase tracking-wider mb-4 border-b border-primary/10 pb-3 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-gold" />
              Membership Lifecycle Status
            </h2>
            <div className="divide-y divide-primary/10">
              <div className="flex justify-between items-center py-3">
                <span className="text-sm font-medium text-foreground/80">Scheduled (Future Activation)</span>
                <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-sky-500/10 text-sky-700 border border-sky-500/30">{metrics.scheduledMemberships}</span>
              </div>
              <div className="flex justify-between items-center py-3">
                <span className="text-sm font-medium text-foreground/80">Expiring Soon</span>
                <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-700 border border-amber-500/30">{metrics.expiringMemberships}</span>
              </div>
              <div className="flex justify-between items-center py-3">
                <span className="text-sm font-medium text-foreground/80">Expired</span>
                <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-muted text-foreground/70 border border-border">{metrics.expiredMemberships}</span>
              </div>
            </div>
          </div>
          
          <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6">
            <div className="flex items-center justify-between mb-4 border-b border-primary/10 pb-3">
              <h3 className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-gold" /> New Inquiries ({queue.newInquiries.length})
              </h3>
              <Link href="/admin/inquiries" className="text-xs text-gold hover:underline font-bold">View all</Link>
            </div>
            {queue.newInquiries.length === 0 ? (
              <div className="p-4 rounded-lg bg-card/50 border border-primary/10 text-xs text-foreground/50 text-center">
                No new inquiries.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {queue.newInquiries.map(inq => (
                  <li key={inq.id} className="flex justify-between items-center bg-card/70 backdrop-blur-sm p-3.5 rounded-lg border border-primary/10 hover:border-gold/40 hover:shadow-sm transition-all">
                    <div className="min-w-0 pr-2">
                      <p className="font-semibold text-primary text-sm truncate">{inq.fullName}</p>
                      <p className="text-xs text-foreground/60 truncate max-w-xs mt-0.5">{inq.message}</p>
                    </div>
                    <Link href="/admin/inquiries" className="inline-flex items-center gap-1 text-xs font-bold text-foreground/70 bg-card hover:bg-primary/5 border border-primary/20 px-3 py-1.5 rounded-lg transition-colors shrink-0">
                      View <ArrowRight className="h-3 w-3" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
