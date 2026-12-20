import { getNeedsAttentionQueue } from "@/app/actions/admin"
import Link from "next/link"
import { AlertCircle, ArrowRight, MessageSquare } from "lucide-react"

export function NeedsAttentionSkeleton() {
  return (
    <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden flex flex-col h-full">
      <div className="px-6 py-4 border-b-2 border-primary/10 flex items-center justify-between bg-muted/40">
        <div className="flex items-center gap-2">
          <div className="h-4 w-4 skeleton-shimmer rounded" />
          <div className="h-4 w-28 skeleton-shimmer rounded" />
        </div>
        <div className="h-5 w-14 skeleton-shimmer rounded-full" />
      </div>
      <div className="p-6 flex-1 space-y-6">
        <div>
          <div className="h-3 w-32 skeleton-shimmer rounded mb-3" />
          <div className="h-12 skeleton-shimmer rounded-sm" />
        </div>
        <div>
          <div className="h-3 w-32 skeleton-shimmer rounded mb-3" />
          <div className="h-12 skeleton-shimmer rounded-sm" />
        </div>
        <div>
          <div className="h-3 w-32 skeleton-shimmer rounded mb-3" />
          <div className="h-12 skeleton-shimmer rounded-sm" />
        </div>
      </div>
    </div>
  );
}

export async function NeedsAttentionWidget() {
  const queue = await getNeedsAttentionQueue();
  const pendingOrderCount = (queue as any).pendingOrderApprovals || 0;
  const pendingAppCount = (queue as any).pendingApplications || 0;
  const totalActionItems =
    queue.pendingRenewals.length +
    queue.pendingPayments.length +
    queue.unresolvedFeedback.length +
    queue.newInquiries.length +
    pendingOrderCount +
    pendingAppCount;

  return (
    <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden flex flex-col h-full">
      <div className="px-6 py-4 border-b-2 border-primary/10 flex items-center justify-between bg-muted/40">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-amber-600" />
          <h2 className="text-xs font-bold text-primary font-serif uppercase tracking-wider">Needs Attention</h2>
        </div>
        <span className="text-xs font-bold font-mono tabular-nums px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 border border-amber-500/30">
          {totalActionItems} items
        </span>
      </div>

      <div className="p-6 flex-1 space-y-6">
        {pendingAppCount > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-amber-950">
                {pendingAppCount} Membership Application(s) Pending Review
              </p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Admin review &amp; approval required before applicant can pay.
              </p>
            </div>
            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-1 rounded-md bg-[#091329] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162850] shrink-0"
            >
              Review <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        )}
        {pendingOrderCount > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-amber-900">
                {pendingOrderCount} Paid Add-On Order(s) Awaiting Approval
              </p>
              <p className="text-[11px] text-amber-800 mt-0.5">
                Payment verified — review &amp; approve service activation.
              </p>
            </div>
            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-1 rounded-md bg-[#091329] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162850] shrink-0"
            >
              Review <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        )}
        {/* Pending Renewals */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pending Renewals ({queue.pendingRenewals.length})
            </h3>
            <Link href="/admin/renewals" className="text-xs text-[#B08A4A] hover:underline font-medium">
              View all
            </Link>
          </div>
          {queue.pendingRenewals.length === 0 ? (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-500 text-center">
              No pending renewal requests.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {queue.pendingRenewals.map((req: any) => (
                <li
                  key={req.id}
                  className="flex justify-between items-center bg-white p-3.5 rounded-lg border border-slate-200/70 hover:border-slate-300 transition-colors shadow-xs"
                >
                  <div>
                    <p className="font-medium text-slate-900 text-sm">{req.user.name || req.user.email}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {req.planName} · {req.durationMonths}m
                    </p>
                  </div>
                  <Link
                    href="/admin/renewals"
                    className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200/60 px-2.5 py-1.5 rounded-md transition-colors"
                  >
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
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pending Payments ({queue.pendingPayments.length})
            </h3>
            <Link href="/admin/payments" className="text-xs text-[#B08A4A] hover:underline font-medium">
              View all
            </Link>
          </div>
          {queue.pendingPayments.length === 0 ? (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-500 text-center">
              No pending payments.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {queue.pendingPayments.map((payment: any) => (
                <li
                  key={payment.id}
                  className="flex justify-between items-center bg-white p-3.5 rounded-lg border border-slate-200/70 hover:border-slate-300 transition-colors shadow-xs"
                >
                  <div>
                    <p className="font-medium text-slate-900 text-sm">{payment.user.name || payment.user.email}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      ₹{payment.amount?.toString()} · {payment.paymentMethod}
                    </p>
                  </div>
                  <Link
                    href="/admin/payments"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#091329] bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2.5 py-1.5 rounded-md transition-colors"
                  >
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
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Unresolved Feedback ({queue.unresolvedFeedback.length})
            </h3>
            <Link href="/admin/feedback" className="text-xs text-[#B08A4A] hover:underline font-medium">
              View all
            </Link>
          </div>
          {queue.unresolvedFeedback.length === 0 ? (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-500 text-center">
              No unresolved feedback.
            </div>
          ) : (
            <ul className="space-y-2.5">
              {queue.unresolvedFeedback.map((fb: any) => (
                <li
                  key={fb.id}
                  className="flex justify-between items-center bg-white p-3.5 rounded-lg border border-slate-200/70 hover:border-slate-300 transition-colors shadow-xs"
                >
                  <div className="min-w-0 pr-2">
                    <p className="font-medium text-slate-900 text-sm truncate">{fb.user.name || fb.user.email}</p>
                    <p className="text-xs text-slate-500 truncate max-w-xs mt-0.5">{fb.message}</p>
                  </div>
                  <Link
                    href="/admin/feedback"
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-md transition-colors shrink-0"
                  >
                    View <ArrowRight className="h-3 w-3" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function InquiriesSkeleton() {
  return (
    <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="h-4 w-32 skeleton-shimmer rounded" />
        <div className="h-3 w-12 skeleton-shimmer rounded" />
      </div>
      <div className="h-16 skeleton-shimmer rounded-sm" />
    </div>
  );
}

export async function InquiriesWidget() {
  const queue = await getNeedsAttentionQueue();

  return (
    <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-bold text-primary font-serif uppercase tracking-wider flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-gold" /> New Inquiries ({queue.newInquiries.length})
        </h3>
        <Link href="/admin/inquiries" className="text-xs text-gold hover:underline font-bold">
          View all
        </Link>
      </div>
      {queue.newInquiries.length === 0 ? (
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-500 text-center">
          No new inquiries.
        </div>
      ) : (
        <ul className="space-y-2.5">
          {queue.newInquiries.map((inq: any) => (
            <li
              key={inq.id}
              className="flex justify-between items-center bg-white p-3.5 rounded-lg border border-slate-200/70 hover:border-slate-300 transition-colors shadow-xs"
            >
              <div className="min-w-0 pr-2">
                <p className="font-medium text-slate-900 text-sm truncate">{inq.fullName}</p>
                <p className="text-xs text-slate-500 truncate max-w-xs mt-0.5">{inq.message}</p>
              </div>
              <Link
                href="/admin/inquiries"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-md transition-colors shrink-0"
              >
                View <ArrowRight className="h-3 w-3" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
