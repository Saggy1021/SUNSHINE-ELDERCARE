import { notFound, redirect } from 'next/navigation'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { Reveal } from '@/components/yoga/reveal'
import { Eyebrow } from '@/components/yoga/ornaments'
import Link from 'next/link'
import { initiatePaymentAction } from '@/app/actions/checkout'
import { RazorpayCheckoutButton } from '@/components/yoga/member/razorpay-checkout-button'
import {
  verifyApplicationPaymentEligibility,
  APPLICATION_STATUS_LABELS,
} from '@/lib/services/applications'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ invoiceId: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

function formatINR(amount: any): string {
  if (amount === null || amount === undefined) return '—'
  return `₹${Number(amount).toLocaleString('en-IN')}`
}

export default async function InvoiceReviewPage({ params, searchParams }: Props) {
  const { invoiceId } = await params
  const { renewal, token } = await searchParams
  const renewalId = typeof renewal === 'string' ? renewal : ''
  const urlToken = typeof token === 'string' ? token : ''
  const session = await auth()

  if (!session?.user?.id) {
    const cb = urlToken
      ? `/checkout/${invoiceId}?token=${encodeURIComponent(urlToken)}`
      : `/checkout/${invoiceId}`
    redirect(`/login?callbackUrl=${encodeURIComponent(cb)}`)
  }

  const invoice = await db.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      lineItems: true,
      application: { include: { addOns: true } },
      addOnPurchases: {
        select: {
          id: true,
          purchaseNumber: true,
          addOnNameSnapshot: true,
          billingModel: true,
          durationMonths: true,
          quantity: true,
          totalHoursPurchased: true,
          baseAmount: true,
          taxRate: true,
          taxAmount: true,
          totalAmount: true,
          gstRegisteredAtPurchase: true,
        },
      },
    },
  })

  if (!invoice) notFound()

  // Strict ownership check
  if (invoice.userId !== session.user.id && session.user.role !== 'ADMIN') {
    notFound()
  }

  // Redirect if already paid to dedicated confirmation page
  if (invoice.status === 'PAID' || invoice.paymentStatus === 'PAID') {
    redirect(`/checkout/${encodeURIComponent(invoiceId)}/confirmation`)
  }

  // MANDATORY APPROVAL CHECK BEFORE SHOWING PAYMENT CONTROLS
  let applicationApprovalError: string | null = null
  let effectivePaymentToken: string | undefined = undefined

  if (
    invoice.applicationId ||
    invoice.application ||
    invoice.source === 'APPLICATION_APPROVED' ||
    invoice.source === 'PUBLIC_CHECKOUT'
  ) {
    const tokenToValidate = urlToken || invoice.application?.paymentToken || ''
    const eligibility = await verifyApplicationPaymentEligibility(
      {
        invoice,
        userId: session.user.id,
        paymentToken: tokenToValidate,
        requireTokenMatch: true,
      },
      db
    )
    if (!eligibility.allowed) {
      applicationApprovalError = eligibility.error
    } else {
      effectivePaymentToken = eligibility.application.paymentToken || undefined
    }
  } else if (renewalId || invoice.source === 'RENEWAL_CHECKOUT') {
    const rId = renewalId || invoice.idempotencyKey || ''
    const ren = rId ? await db.renewalRequest.findUnique({ where: { id: rId } }) : null
    if (!ren || ren.status !== 'APPROVED') {
      applicationApprovalError =
        'Your renewal request must be approved by an administrator before payment is enabled.'
    }
  }

  const item = invoice.lineItems[0]
  const displayAddOns =
    invoice.addOnPurchases?.length > 0
      ? invoice.addOnPurchases
      : (invoice.application?.addOns || []).map((a) => ({
          id: a.id,
          purchaseNumber: invoice.application?.applicationNumber || 'PENDING-PAYMENT',
          addOnNameSnapshot: a.addOnNameSnapshot,
          billingModel: a.billingModel,
          durationMonths: a.durationMonths,
          quantity: a.quantity,
          totalHoursPurchased: a.totalHoursPurchased,
          baseAmount: a.baseAmount,
          taxRate: a.taxRate,
          taxAmount: a.taxAmount,
          totalAmount: a.totalAmount,
          gstRegisteredAtPurchase: a.gstRegisteredAtQuote,
        }))

  return (
    <main className="relative overflow-x-clip min-h-screen pt-24">
      <section className="py-20 sm:py-28">
        <div className="mx-auto max-w-3xl px-5 sm:px-8">
          <Reveal>
            <Link
              href="/membership"
              className="inline-flex items-center gap-2 text-sm text-foreground/60 hover:text-gold transition-colors mb-8"
            >
              ← Back to Membership
            </Link>
            <Eyebrow>Order Review</Eyebrow>
            <h1 className="mt-4 font-display text-4xl font-bold">Review Your Subscription</h1>
            <p className="mt-2 text-foreground/70">Please review your invoice details before proceeding to payment.</p>
          </Reveal>

          <Reveal delay={100}>
            <div className="mt-10 rounded-2xl border border-gold/30 bg-card shadow-xl overflow-hidden">
              <div className="bg-gold/10 p-6 border-b border-gold/20">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div>
                    <p className="text-sm text-foreground/60 uppercase tracking-wider font-semibold">Invoice Number</p>
                    <p className="font-display text-xl font-bold">{invoice.invoiceNumber || invoice.referenceNumber}</p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-sm text-foreground/60 uppercase tracking-wider font-semibold">Status</p>
                    <span className="inline-block rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-800 border border-orange-200 mt-1">
                      {invoice.paymentStatus}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-6 sm:p-8 space-y-6">
                {(!displayAddOns.length || Boolean(invoice.planId)) && (
                  <div>
                    <h3 className="font-semibold text-lg border-b border-border pb-2 mb-4">Package Details</h3>
                    <div className="grid grid-cols-2 gap-y-4 text-sm">
                      <div className="text-foreground/60">Plan Name</div>
                      <div className="font-medium text-right">{item?.planName || '—'}</div>
                      
                      <div className="text-foreground/60">Variant</div>
                      <div className="font-medium text-right capitalize">{item?.variantType?.toLowerCase() || '—'}</div>
                      
                      <div className="text-foreground/60">Duration</div>
                      <div className="font-medium text-right">{item?.durationMonths} Month{item?.durationMonths !== 1 ? 's' : ''}</div>
                    </div>
                  </div>
                )}

                {Boolean(displayAddOns.length) && (
                  <div>
                    <h3 className="font-semibold text-lg border-b border-border pb-2 mb-4">Add-On Service Details</h3>
                    <div className="space-y-3 text-sm">
                      {displayAddOns.map((addon) => (
                        <div key={addon.id} className="grid grid-cols-2 gap-y-2 pb-3 border-b border-border/50 last:border-b-0 last:pb-0">
                          <div className="text-foreground/60">Service Name</div>
                          <div className="font-medium text-right">{addon.addOnNameSnapshot}</div>

                          <div className="text-foreground/60">Reference</div>
                          <div className="font-mono text-xs text-right">{addon.purchaseNumber}</div>

                          {addon.durationMonths ? (
                            <>
                              <div className="text-foreground/60">Duration</div>
                              <div className="font-medium text-right">{addon.durationMonths} Month{addon.durationMonths !== 1 ? 's' : ''}</div>
                            </>
                          ) : null}

                          {addon.totalHoursPurchased ? (
                            <>
                              <div className="text-foreground/60">Service Hours</div>
                              <div className="font-medium text-right">{addon.totalHoursPurchased} Hour{addon.totalHoursPurchased !== 1 ? 's' : ''}</div>
                            </>
                          ) : null}

                          {addon.quantity > 1 ? (
                            <>
                              <div className="text-foreground/60">Quantity</div>
                              <div className="font-medium text-right">{addon.quantity}</div>
                            </>
                          ) : null}

                          <div className="text-foreground/60">Add-On Total</div>
                          <div className="font-medium text-right">
                            {formatINR(addon.totalAmount)}
                            {Number(addon.taxAmount) > 0 ? ` (incl. ${formatINR(addon.taxAmount)} GST)` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="font-semibold text-lg border-b border-border pb-2 mb-4">Pricing</h3>
                  <div className="space-y-3 text-sm">
                    {invoice.lineItems.length > 1 && (
                      <div className="space-y-2 pb-3 border-b border-border/60">
                        {invoice.lineItems.map((li) => (
                          <div key={li.id} className="flex justify-between gap-2 text-xs">
                            <span className="text-foreground/75">{li.description}</span>
                            <span className="font-medium shrink-0">{formatINR(li.lineTotal)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {invoice.subtotal !== null && invoice.taxAmount !== null && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-foreground/60">Base Amount</span>
                          <span className="font-medium">{formatINR(invoice.subtotal)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-foreground/60">
                            {invoice.isGstTaxInvoice
                              ? 'GST (18%)'
                              : invoice.addOnPurchases?.length
                              ? 'Applicable GST (₹0 — Not GST Registered)'
                              : 'Inclusive of all applicable taxes/charges'}
                          </span>
                          <span className="font-medium">{formatINR(invoice.taxAmount)}</span>
                        </div>
                      </>
                    )}
                    {invoice.taxTreatmentNote && (
                      <p className="text-xs text-foreground/60 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                        {invoice.taxTreatmentNote}
                      </p>
                    )}
                    
                    {item?.discountNote && (
                      <div className="flex justify-between text-gold">
                        <span className="text-sm">{item.discountNote}</span>
                      </div>
                    )}
                    
                    <div className="flex justify-between border-t border-border pt-3 mt-3">
                      <span className="font-bold text-lg">Total Amount</span>
                      <span className="font-display font-bold text-2xl">{formatINR(invoice.total)}</span>
                    </div>
                  </div>
                </div>

                {applicationApprovalError ? (
                  <div className="pt-6">
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950 space-y-3">
                      <p className="font-bold text-sm">Payment Access Locked — Admin Approval Required</p>
                      <p className="text-xs leading-relaxed">{applicationApprovalError}</p>
                      <div className="pt-1 flex flex-wrap gap-2">
                        {invoice.applicationId && (
                          <Link
                            href={`/dashboard/applications/${encodeURIComponent(invoice.applicationId)}`}
                            className="inline-flex items-center rounded-lg bg-[#091329] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162850]"
                          >
                            View Application Status ({APPLICATION_STATUS_LABELS[invoice.application?.status || ''] || 'Pending'})
                          </Link>
                        )}
                        <Link
                          href="/dashboard/applications"
                          className="inline-flex items-center rounded-lg border border-amber-300 bg-white px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100/50"
                        >
                          Go to My Applications
                        </Link>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="pt-6 space-y-4">
                  <div className="bg-primary/5 border border-primary/20 p-4 rounded-xl mb-6">
                    <p className="text-sm font-serif text-foreground/80 leading-relaxed text-center">
                      We accept online payments including UPI, cards and net banking, as well as offline bank transfers. <span className="font-bold text-red-700">Direct cash payments are not accepted.</span>
                    </p>
                  </div>
                  
                  {/* Online Payment via Razorpay */}
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                    <h4 className="font-semibold text-slate-900 mb-1">Online Payment</h4>
                    <p className="text-xs text-slate-600 mb-4">
                      Pay instantly with UPI, Credit/Debit Cards, or Net Banking. Membership activates upon verified settlement.
                    </p>
                    <RazorpayCheckoutButton
                      invoiceId={invoice.id}
                      renewalId={renewalId || undefined}
                      paymentToken={effectivePaymentToken}
                      amountFormatted={formatINR(invoice.total)}
                    />
                  </div>

                  {/* Offline Payment */}
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mt-4">
                    <h4 className="font-semibold text-slate-900 mb-2">Offline Transfer (NEFT/RTGS)</h4>
                    <p className="text-xs text-slate-600 mb-4">
                      Transfer the amount to our bank account and provide the UTR/Reference number below. 
                      Your membership will be activated after admin verification.
                    </p>
                    <form action={async (formData) => {
                      "use server"
                      const { processOfflinePayment } = await import('@/app/actions/payment')
                      
                      const ref = formData.get("reference") as string
                      const reqId = formData.get("renewalId") as string
                      const invId = formData.get("invoiceId") as string
                      const amt = Number(formData.get("amount"))
                      
                      if (invId && amt) {
                        await processOfflinePayment(invId, reqId || null, amt, ref)
                      }
                    }} className="space-y-3">
                      <input type="hidden" name="renewalId" value={renewalId} />
                      <input type="hidden" name="invoiceId" value={invoice.id} />
                      <input type="hidden" name="amount" value={invoice.total.toString()} />
                      
                      <input 
                        type="text" 
                        name="reference" 
                        placeholder="Enter UTR or Reference Number" 
                        required
                        className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                      />
                      <button 
                        type="submit"
                        className="w-full rounded-md bg-slate-900 px-4 py-2 text-center text-sm font-semibold text-white transition-opacity hover:opacity-90 shadow-sm"
                      >
                        Submit Verification Request
                      </button>
                    </form>
                  </div>

                  <p className="text-center text-xs text-foreground/50 mt-4">
                    By proceeding, you agree to our Terms of Service and Privacy Policy.
                  </p>
                </div>
                )}
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </main>
  )
}
