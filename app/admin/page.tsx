import { Suspense } from "react"
import { getAdminDashboardMetrics } from "@/app/actions/admin"
import Link from "next/link"
import { Users, Activity, RefreshCw, ClipboardList } from "lucide-react"
import {
  NeedsAttentionWidget,
  NeedsAttentionSkeleton,
  InquiriesWidget,
  InquiriesSkeleton,
} from "@/components/admin/dashboard-widgets"

export const dynamic = "force-dynamic"
export const revalidate = 0
export const maxDuration = 60

export default async function AdminDashboardPage() {
  const metrics = await getAdminDashboardMetrics()

  const statCards = [
    { name: "Total Members", value: metrics.totalMembers, icon: Users, iconColor: "text-primary", iconBg: "bg-primary/10 border-primary/20" },
    { name: "Active Memberships", value: metrics.activeMembers, icon: Activity, iconColor: "text-emerald-700", iconBg: "bg-emerald-50 border-emerald-200" },
    { name: "Pending Renewals", value: metrics.pendingRenewals, icon: RefreshCw, iconColor: "text-amber-700", iconBg: "bg-amber-50 border-amber-200" },
    { name: "Pending Payments", value: metrics.pendingPayments, icon: ClipboardList, iconColor: "text-gold", iconBg: "bg-gold/15 border-gold/30" },
  ]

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
          <div
            key={stat.name}
            className="bg-card p-5 rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] hover:-translate-y-0.5 transition-transform duration-200 flex items-center justify-between"
          >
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
        {/* Needs Attention Queue - Streamed via Suspense */}
        <Suspense fallback={<NeedsAttentionSkeleton />}>
          <NeedsAttentionWidget />
        </Suspense>

        {/* Secondary Metrics / Status Overview */}
        <div className="space-y-6">
          <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6">
            <h2 className="text-xs font-bold text-primary font-serif uppercase tracking-wider mb-4">
              Membership Lifecycle Status
            </h2>
            <div className="divide-y divide-primary/10">
              <div className="flex justify-between items-center py-3">
                <span className="text-sm text-foreground/75">Scheduled (Future Activation)</span>
                <span className="text-xs font-bold font-mono tabular-nums px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                  {metrics.scheduledMemberships}
                </span>
              </div>
              <div className="flex justify-between items-center py-3">
                <span className="text-sm text-foreground/75">Expiring Soon</span>
                <span className="text-xs font-bold font-mono tabular-nums px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  {metrics.expiringMemberships}
                </span>
              </div>
              <div className="flex justify-between items-center py-3">
                <span className="text-sm text-foreground/75">Expired</span>
                <span className="text-xs font-bold font-mono tabular-nums px-2.5 py-0.5 rounded-full bg-muted text-foreground/70 border border-border">
                  {metrics.expiredMemberships}
                </span>
              </div>
            </div>
          </div>

          {/* New Inquiries - Streamed via Suspense */}
          <Suspense fallback={<InquiriesSkeleton />}>
            <InquiriesWidget />
          </Suspense>
        </div>
      </div>
    </div>
  )
}
