import { notFound, redirect } from 'next/navigation'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import Link from 'next/link'
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Receipt as ReceiptIcon,
} from 'lucide-react'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ invoiceId: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

function formatINR(val: any) {
  const num = Number(val || 0)
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

export default async function CheckoutConfirmationPage({ params, searchParams }: Props) {
  const [{ invoiceId }, query] = await Promise.all([params, searchParams])
  const session = await auth()

  if (!session?.user?.id) {
    redirect(`/login?callbackUrl=${encodeURIComponent(`/checkout/${invoiceId}/confirmation`)}`)
  }

  const invoice = await db.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      lineItems: true,
      payments: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      receipts: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
      addOnPurchases: {
        orderBy: { createdAt: 'asc' },
      },
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          memberProfile: {
            select: { memberId: true, firstName: true, lastName: true, salutation: true },
          },
          subscriptions: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: { carePlan: { select: { name: true, slug: true } } },
          },
        },
      },
    },
  })

  if (!invoice) notFound()
  if (invoice.userId !== session.user.id && session.user.role !== 'ADMIN') {
    notFound()
  }

  const latestPayment = invoice.payments[0] || null
  const latestReceipt = invoice.receipts[0] || null
  const isPaid =
    invoice.paymentStatus === 'PAID' ||
    invoice.status === 'PAID' ||
    latestPayment?.status === 'VERIFIED'
  const isOfflinePending =
    !isPaid && (query.mode === 'offline' || latestPayment?.status === 'VERIFICATION_PENDING')

  if (!isPaid && !isOfflinePending) {
    redirect(`/checkout/${encodeURIComponent(invoiceId)}`)
  }

  const membershipItem = invoice.lineItems.find(
    (li) => li.taxClassification === 'CARE_PLAN_GST' || Boolean(invoice.planId && !li.description.startsWith('Add-on Service:'))
  )
  const latestSub = invoice.user?.subscriptions?.[0] || null
  const isApplicationApprovedOrder = Boolean(invoice.applicationId || invoice.source === 'APPLICATION_APPROVED')
  const membershipAwaitingApproval = isApplicationApprovedOrder
    ? false
    : Boolean(
        latestSub &&
          latestSub.checkoutOrderRef === (invoice.invoiceNumber || invoice.referenceNumber) &&
          latestSub.approvalStatus === 'PENDING_APPROVAL'
      ) || Boolean(
        invoice.source === 'PUBLIC_CHECKOUT' && invoice.planId && latestSub?.approvalStatus === 'PENDING_APPROVAL'
      )
  const addOnsAwaitingApproval = isApplicationApprovedOrder
    ? false
    : invoice.addOnPurchases.some(
        (p) => p.approvalStatus === 'PENDING_APPROVAL' || p.status === 'PENDING_APPROVAL'
      )
  const anyApprovalPending = membershipAwaitingApproval || addOnsAwaitingApproval || isOfflinePending

  const memberName = invoice.user?.memberProfile?.firstName
    ? [
        invoice.user.memberProfile.salutation,
        invoice.user.memberProfile.firstName,
        invoice.user.memberProfile.lastName,
      ]
        .filter(Boolean)
        .join(' ')
        .trim()
    : invoice.customerName || invoice.user?.name || 'Valued Member'

  return (
    <main className="min-h-screen bg-gradient-to-b from-secondary/30 to-background pt-28 pb-20 px-5 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Status Banner */}
        <div className="rounded-3xl border border-gold/35 bg-card p-8 sm:p-10 shadow-xl text-center">
          <div
            className={`mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full ${
              isPaid
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}
          >
            {isPaid ? <CheckCircle2 className="h-9 w-9" /> : <Clock className="h-9 w-9" />}
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-gold">
            Sunshine Eldercare · Order Confirmation
          </p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-foreground">
            {isPaid ? 'Payment Successful' : 'Payment Submitted for Verification'}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-foreground/75 max-w-xl mx-auto">
            {isPaid
              ? `Thank you, ${memberName}. Your payment has been verified and recorded cleanly against your Sunshine Eldercare account.`
              : `Thank you, ${memberName}. Your payment reference has been submitted and is currently awaiting administrative verification.`}
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-left rounded-2xl bg-secondary/40 border border-border/60 p-4">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-foreground/55 font-semibold">Order / Invoice Ref</p>
              <p className="font-mono text-sm font-bold text-foreground mt-0.5">
                {invoice.invoiceNumber || invoice.referenceNumber}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-foreground/55 font-semibold">Payment Reference</p>
              <p className="font-mono text-xs font-semibold text-foreground mt-0.5 break-all">
                {latestPayment?.reference || invoice.paymentReference || 'Recorded'}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-foreground/55 font-semibold">Amount Paid</p>
              <p className="text-lg font-bold text-emerald-700 mt-0.5">{formatINR(invoice.total)}</p>
            </div>
          </div>

          {invoice.user?.memberProfile?.memberId && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#091329] px-4 py-1.5 text-xs font-medium text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-gold" />
              Member ID: <span className="font-mono font-bold">{invoice.user.memberProfile.memberId}</span>
            </div>
          )}
        </div>

        {/* Administrative Approval & Next Steps Card */}
        <div
          className={`rounded-2xl border p-6 shadow-sm ${
            anyApprovalPending
              ? 'border-amber-200 bg-amber-50/70 text-amber-950'
              : 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
          }`}
        >
          <div className="flex items-start gap-3">
            <Clock className="h-5 w-5 shrink-0 mt-0.5 text-amber-700" />
            <div className="space-y-1.5 text-sm">
              <h2 className="font-bold text-base">
                {anyApprovalPending
                  ? 'Next Steps: Pending Care Team Review & Approval'
                  : 'Next Steps: Your Services Are Active'}
              </h2>
              <p className="leading-relaxed opacity-90">
                {anyApprovalPending
                  ? 'Your payment is complete. Our administrative & care coordination team will verify member onboarding details, approve your membership and add-on services, and assign your dedicated care staff. You will receive an email notification as soon as activation completes.'
                  : 'Your membership and add-on services have been approved and activated on your account. You can inspect validity dates, service hours, and schedule updates inside your Member Portal.'}
              </p>
            </div>
          </div>
        </div>

        {/* Order Breakdown */}
        <div className="rounded-2xl border border-gold/25 bg-card p-6 sm:p-8 shadow-sm space-y-6">
          <h2 className="font-display text-xl font-bold border-b border-border pb-3">
            Order &amp; Approval Summary
          </h2>

          {membershipItem && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-secondary/30 border border-border/60">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-gold">Membership Plan</p>
                <p className="font-semibold text-base text-foreground mt-0.5">
                  {membershipItem.planName || membershipItem.description}
                </p>
                <p className="text-xs text-foreground/65 mt-0.5">
                  {membershipItem.variantType || invoice.variantType || 'SINGLE'} ·{' '}
                  {membershipItem.durationMonths || invoice.durationMonths || 1} Month(s)
                </p>
              </div>
              <div className="sm:text-right space-y-1">
                <p className="font-bold text-base">{formatINR(membershipItem.lineTotal)}</p>
                <span
                  className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    membershipAwaitingApproval || isOfflinePending
                      ? 'bg-amber-100 text-amber-800 border border-amber-200'
                      : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  {membershipAwaitingApproval
                    ? 'Pending Admin Approval'
                    : isOfflinePending
                    ? 'Payment Verification Pending'
                    : 'Approved & Active'}
                </span>
              </div>
            </div>
          )}

          {invoice.addOnPurchases.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground/60 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-gold" /> Purchased Add-On Services ({invoice.addOnPurchases.length})
              </p>
              {invoice.addOnPurchases.map((addon) => (
                <div
                  key={addon.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-border/70 bg-background"
                >
                  <div>
                    <p className="font-semibold text-sm text-foreground">{addon.addOnNameSnapshot}</p>
                    <p className="text-xs text-foreground/60 font-mono mt-0.5">
                      Ref: {addon.purchaseNumber}
                      {addon.durationMonths ? ` · ${addon.durationMonths} Month(s)` : ''}
                      {addon.totalHoursPurchased ? ` · ${addon.totalHoursPurchased} Hours` : ''}
                      {addon.quantity > 1 ? ` · Qty ${addon.quantity}` : ''}
                    </p>
                  </div>
                  <div className="sm:text-right space-y-1">
                    <p className="font-bold text-sm">{formatINR(addon.totalAmount)}</p>
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        addon.approvalStatus === 'PENDING_APPROVAL' || addon.status === 'PENDING_APPROVAL'
                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                          : addon.status === 'ACTIVE'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {addon.approvalStatus === 'PENDING_APPROVAL' || addon.status === 'PENDING_APPROVAL'
                        ? 'Paid · Pending Admin Approval'
                        : addon.status === 'ACTIVE'
                        ? 'Approved & Active'
                        : addon.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Documents & Portal Navigation */}
          <div className="pt-4 border-t border-border flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2.5">
              {isPaid && (
                <a
                  href={`/api/invoices/${invoice.id}/download`}
                  className="inline-flex items-center gap-2 rounded-xl border border-gold/40 bg-background px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-gold/10 transition-colors"
                >
                  <FileText className="h-4 w-4 text-gold" />
                  Download Invoice
                </a>
              )}
              {latestReceipt && (
                <a
                  href={`/api/receipts/${latestReceipt.id}/download`}
                  className="inline-flex items-center gap-2 rounded-xl border border-gold/40 bg-background px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-gold/10 transition-colors"
                >
                  <ReceiptIcon className="h-4 w-4 text-gold" />
                  Download Receipt ({latestReceipt.receiptNumber})
                </a>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5">
              {invoice.addOnPurchases.length > 0 && (
                <Link
                  href="/dashboard/add-ons"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors"
                >
                  <Download className="h-3.5 w-3.5 hidden" />
                  View Add-Ons
                </Link>
              )}
              <Link
                href="/dashboard"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#091329] px-6 py-3 text-sm font-semibold text-white hover:bg-[#162850] shadow-sm transition-colors"
              >
                Go to Member Portal
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
