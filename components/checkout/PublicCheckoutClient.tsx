'use client'

import { useState, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  ArrowLeft,
  Lock,
  Loader2,
  UserCheck,
  CreditCard,
  AlertCircle,
} from 'lucide-react'
import { signIn } from 'next-auth/react'
import {
  createCombinedCheckoutOrderAction,
  createRazorpayOrderAction,
  verifyRazorpayCheckoutAction,
} from '@/app/actions/checkout'
import type { CarePlanLookupResult } from '@/lib/services/care-plans'
import type { PublicAddOnItemSummary } from '@/components/yoga/price-calculator'
import { encodeAddOnConfigParam } from '@/lib/services/add-ons/selection-helpers'

declare global {
  interface Window {
    Razorpay?: any
  }
}

interface Props {
  plan: CarePlanLookupResult
  addOns: PublicAddOnItemSummary[]
  addOnsBaseTotal: number
  addOnsTaxTotal: number
  addOnsGrandTotal: number
  combinedTotal: number
  gstRegistered: boolean
  isAuthenticated: boolean
  userEmail?: string | null
  userName?: string | null
  userStatus?: string | null
  callbackCheckoutUrl: string
  modifySelectionUrl: string
}

function formatINR(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

export function PublicCheckoutClient({
  plan,
  addOns,
  addOnsBaseTotal,
  addOnsTaxTotal,
  addOnsGrandTotal,
  combinedTotal,
  gstRegistered,
  isAuthenticated,
  userEmail,
  userName,
  userStatus,
  callbackCheckoutUrl,
  modifySelectionUrl,
}: Props) {
  const router = useRouter()
  const [confirmedOrder, setConfirmedOrder] = useState(false)
  const [paying, setPaying] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Stable per-visit checkout idempotency + correlation IDs across retries
  const idempotencyRef = useRef<string>(
    `pubchk_${plan.planSlug}_${plan.variantType}_${plan.months}_${encodeAddOnConfigParam(
      addOns.map((a) => ({
        addOnId: a.addOnId,
        durationMonths: a.durationMonths,
        quantity: a.quantity,
      }))
    )}_${Date.now().toString(36)}`
  )
  const correlationRef = useRef<string>(
    `chk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  )
  const createdInvoiceIdRef = useRef<string | null>(null)

  // Inline Quick Login state for returning members (preserves zero redirection loss)
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)

  const handleInlineLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoggingIn(true)
    setLoginError(null)
    try {
      let res = await signIn('credentials', {
        redirect: false,
        email: loginEmail,
        password: loginPassword,
        authType: 'password',
      })
      if (res?.error === 'MissingCSRF' || (res as any)?.code === 'MissingCSRF') {
        await fetch('/api/auth/csrf', { cache: 'no-store' }).catch(() => null)
        res = await signIn('credentials', {
          redirect: false,
          email: loginEmail,
          password: loginPassword,
          authType: 'password',
        })
      }
      if (res?.error || !res?.ok) {
        setLoginError('Invalid email or password. Please verify and try again.')
        setLoggingIn(false)
        return
      }
      // Refresh exact same /checkout?... URL with authenticated session
      window.location.assign(callbackCheckoutUrl)
    } catch {
      setLoginError('Unable to sign in right now. Please try again.')
      setLoggingIn(false)
    }
  }

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && typeof window.Razorpay !== 'undefined') {
        resolve(true)
        return
      }
      const script = document.createElement('script')
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.onload = () => resolve(true)
      script.onerror = () => resolve(false)
      document.body.appendChild(script)
    })
  }

  const handleConfirmAndPay = async () => {
    if (!isAuthenticated || paying || verifying) return
    if (!confirmedOrder) {
      setError('Please confirm your order summary before proceeding to payment.')
      return
    }

    setError(null)
    setPaying(true)

    try {
      // 1. Create or reuse authoritative server-side Invoice + AddOnPurchases
      let invoiceId = createdInvoiceIdRef.current
      if (!invoiceId) {
        const orderRes = await createCombinedCheckoutOrderAction({
          planSlug: plan.planSlug,
          variantType: plan.variantType,
          months: plan.months,
          addOns: addOns.map((a) => ({
            addOnIdOrSlug: a.addOnId,
            durationMonths: a.durationMonths,
            quantity: a.quantity,
          })),
          idempotencyKey: idempotencyRef.current,
          correlationId: correlationRef.current,
        })

        if (!orderRes.success) {
          setError(orderRes.error || 'Unable to prepare checkout order.')
          setPaying(false)
          return
        }

        invoiceId = orderRes.invoiceId
        createdInvoiceIdRef.current = invoiceId

        if (orderRes.alreadyPaid) {
          router.push(`/checkout/${encodeURIComponent(invoiceId)}/confirmation`)
          return
        }
      }

      // 2. Load Razorpay SDK & Create Razorpay Order on backend
      const [loaded, rzpOrder] = await Promise.all([
        loadRazorpayScript(),
        createRazorpayOrderAction(invoiceId),
      ])

      if (!loaded) {
        // Fallback smoothly to invoice review page if third-party SDK fails to load
        router.push(`/checkout/${encodeURIComponent(invoiceId)}`)
        return
      }

      if (!rzpOrder.success || !rzpOrder.orderId) {
        setError(rzpOrder.error || 'Unable to initialize Razorpay payment session.')
        setPaying(false)
        return
      }

      const options = {
        key: rzpOrder.keyId || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || '',
        amount: rzpOrder.amount,
        currency: rzpOrder.currency || 'INR',
        name: 'Sunshine Eldercare',
        description: `${plan.planName} (${plan.variantType} · ${plan.months}M)${
          addOns.length > 0 ? ` + ${addOns.length} Add-On(s)` : ''
        }`,
        order_id: rzpOrder.orderId,
        prefill: {
          name: rzpOrder.customer?.name || userName || '',
          email: rzpOrder.customer?.email || userEmail || '',
          contact: rzpOrder.customer?.contact || '',
        },
        notes: {
          invoiceId,
          reference: rzpOrder.invoiceReference,
          correlationId: correlationRef.current,
        },
        theme: { color: '#091329' },
        modal: {
          ondismiss: () => {
            setPaying(false)
          },
        },
        handler: async function (response: any) {
          setVerifying(true)
          try {
            const verifyRes = await verifyRazorpayCheckoutAction({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              invoiceId: invoiceId!,
            })

            if (verifyRes.success) {
              window.location.href = `/checkout/${encodeURIComponent(invoiceId!)}/confirmation`
            } else {
              setError(verifyRes.error || 'Payment verification failed.')
              setVerifying(false)
              setPaying(false)
            }
          } catch {
            setError('Error verifying payment. Please contact support if amount was debited.')
            setVerifying(false)
            setPaying(false)
          }
        },
      }

      const rzp = new window.Razorpay(options)
      rzp.on('payment.failed', function (resp: any) {
        setError(
          resp?.error?.description || 'Payment was declined or cancelled. You may safely retry.'
        )
        setPaying(false)
      })
      rzp.open()
    } catch (err: any) {
      setError(err?.message || 'Unexpected error starting Razorpay checkout.')
      setPaying(false)
    }
  }

  return (
    <div className="space-y-8">
      {/* Progress Steps */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gold/25 bg-white px-5 py-3.5 text-xs font-medium shadow-xs">
        <span className="flex items-center gap-1.5 text-emerald-700 font-semibold">
          <CheckCircle2 className="h-4 w-4" /> 1. Package Selected
        </span>
        <span className="text-gold/50">→</span>
        <span className="flex items-center gap-1.5 text-[#091329] font-bold">
          <CheckCircle2 className="h-4 w-4 text-gold" /> 2. Order Summary
        </span>
        <span className="text-gold/50">→</span>
        <span
          className={`flex items-center gap-1.5 ${
            isAuthenticated ? 'text-emerald-700 font-semibold' : 'text-[#091329] font-bold'
          }`}
        >
          <UserCheck className="h-4 w-4" /> 3. Account
        </span>
        <span className="text-gold/50">→</span>
        <span className="flex items-center gap-1.5 text-foreground/65">
          <CreditCard className="h-4 w-4" /> 4. Razorpay &amp; Confirmation
        </span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            href={modifySelectionUrl}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground/70 hover:text-gold transition-colors mb-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Modify Membership &amp; Add-On Selection
          </Link>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-foreground">
            Checkout Order Summary
          </h1>
          <p className="mt-1 text-sm text-foreground/70">
            Review every selected service, charge, and applicable tax before payment.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 flex items-start gap-3"
        >
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <div>{error}</div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12 items-start">
        {/* Left: Complete Authoritative Order Summary */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-gold/30 bg-white p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-border/60 pb-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-gold">
                  Primary Membership Plan
                </p>
                <h2 className="font-display text-2xl font-bold text-foreground mt-1">
                  {plan.planName}
                </h2>
                <p className="text-sm text-foreground/70 mt-1">
                  Plan Type:{' '}
                  <strong className="capitalize">{plan.variantType.toLowerCase()}</strong> ·
                  Duration:{' '}
                  <strong>
                    {plan.months} Month{plan.months > 1 ? 's' : ''}
                  </strong>
                </p>
                {plan.discountNote && (
                  <span className="mt-2 inline-block rounded-full bg-gold/15 px-3 py-0.5 text-xs font-semibold text-brown">
                    {plan.discountNote}
                  </span>
                )}
              </div>
              <div className="text-right shrink-0">
                <p className="text-xl font-bold text-foreground">
                  {formatINR(plan.documentedTotal)}
                </p>
                {plan.months === 1 ? (
                  <p className="text-[11px] text-foreground/55 mt-1">
                    Base {formatINR(plan.monthlyBasePrice)} + GST {formatINR(plan.monthlyGst)}
                  </p>
                ) : (
                  <p className="text-[11px] text-foreground/55 mt-1">
                    Inclusive of all applicable taxes
                  </p>
                )}
              </div>
            </div>

            {/* Selected Optional Add-Ons */}
            {addOns.length > 0 ? (
              <div className="space-y-3 border-b border-border/60 pb-5">
                <p className="text-xs font-bold uppercase tracking-widest text-gold flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" /> Selected Add-On Services ({addOns.length})
                </p>
                {addOns.map((item) => (
                  <div
                    key={item.addOnId}
                    className="flex items-start justify-between gap-4 rounded-xl border border-gold/20 bg-secondary/20 p-4 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-foreground">{item.name}</p>
                      <p className="text-xs text-foreground/65 mt-0.5">
                        {item.billingModel === 'RECURRING_DURATION'
                          ? `${item.durationMonths} Month${
                              (item.durationMonths || 1) > 1 ? 's' : ''
                            }`
                          : item.billingModel === 'ADHOC_HOURLY'
                          ? `${item.quantity} Hour${item.quantity > 1 ? 's' : ''}`
                          : `${item.hoursIncluded || 10} Hours Package`}
                      </p>
                      <p className="text-[11px] text-foreground/55 mt-1">
                        Base: {formatINR(item.baseAmount)} ·{' '}
                        {gstRegistered && item.taxAmount > 0
                          ? `GST (${item.taxRate}%): ${formatINR(item.taxAmount)}`
                          : 'GST: ₹0 (Non-GST Billing)'}
                      </p>
                    </div>
                    <p className="font-bold text-foreground shrink-0">
                      {formatINR(item.totalAmount)}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-4 text-xs text-foreground/60 flex items-center justify-between">
                <span>No optional OHA add-on services selected.</span>
                <Link href={modifySelectionUrl} className="font-semibold text-gold hover:underline">
                  Add OHA Services
                </Link>
              </div>
            )}

            {/* Financial Totals */}
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-foreground/75">
                <span>Membership Total</span>
                <span className="font-medium">{formatINR(plan.documentedTotal)}</span>
              </div>
              {addOns.length > 0 && (
                <>
                  <div className="flex justify-between text-foreground/75">
                    <span>Add-Ons Base Subtotal</span>
                    <span className="font-medium">{formatINR(addOnsBaseTotal)}</span>
                  </div>
                  <div className="flex justify-between text-foreground/75">
                    <span>Add-Ons Applicable GST</span>
                    <span className="font-medium">{formatINR(addOnsTaxTotal)}</span>
                  </div>
                  <div className="flex justify-between text-foreground/75">
                    <span>Add-Ons Subtotal</span>
                    <span className="font-medium">{formatINR(addOnsGrandTotal)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between items-baseline pt-3 border-t border-gold/30 text-lg font-bold text-foreground">
                <span>Final Payable Amount</span>
                <span className="text-2xl font-display text-[#091329]">
                  {formatINR(combinedTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Step 3 Authentication OR Step 4 Final Confirmation & Razorpay */}
        <div className="lg:col-span-5">
          {!isAuthenticated ? (
            <div className="rounded-2xl border border-gold/35 bg-white p-6 sm:p-7 shadow-lg space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-gold">
                  Step 3 · Account Required
                </p>
                <h2 className="font-display text-xl font-bold text-foreground mt-1">
                  Sign In or Register to Continue
                </h2>
                <p className="text-xs text-foreground/70 mt-1">
                  Your selected membership and add-ons stay locked in and will return directly here for payment.
                </p>
              </div>

              {loginError && (
                <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                  {loginError}
                </div>
              )}

              <form onSubmit={handleInlineLogin} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-foreground/75 mb-1">
                    Member Email
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm outline-none focus:border-gold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground/75 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm outline-none focus:border-gold"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loggingIn}
                  className="w-full rounded-xl bg-[#091329] px-4 py-3 text-sm font-semibold text-white hover:bg-[#162850] disabled:opacity-60 transition-colors"
                >
                  {loggingIn ? 'Signing In...' : 'Sign In & Continue Checkout'}
                </button>
              </form>

              <div className="flex items-center justify-between text-xs text-foreground/65 pt-1">
                <Link
                  href={`/login?callbackUrl=${encodeURIComponent(callbackCheckoutUrl)}`}
                  className="hover:underline text-[#091329] font-medium"
                >
                  Use Email OTP Login instead
                </Link>
              </div>

              <div className="relative py-2">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-white px-3 text-foreground/50">New to Sunshine Eldercare?</span>
                </div>
              </div>

              <Link
                href={`/signup?callbackUrl=${encodeURIComponent(callbackCheckoutUrl)}`}
                className="block w-full rounded-xl bg-gold px-5 py-3 text-center text-sm font-semibold text-brown hover:opacity-90 shadow-xs transition-opacity"
              >
                Create Account &amp; Return to Checkout
              </Link>
            </div>
          ) : (
            <div className="rounded-2xl border border-gold/35 bg-white p-6 sm:p-7 shadow-lg space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-gold">
                  Step 4 · Final Confirmation
                </p>
                <h2 className="font-display text-xl font-bold text-foreground mt-1">
                  Confirm &amp; Pay Securely
                </h2>
              </div>

              <div className="rounded-xl bg-secondary/40 border border-border/60 p-3.5 text-xs space-y-1">
                <p className="text-foreground/60">Ordering as Verified Account</p>
                <p className="font-semibold text-foreground">{userName || 'Member'}</p>
                <p className="font-mono text-foreground/75">{userEmail}</p>
              </div>

              {userStatus && userStatus !== 'ACTIVE' && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900">
                  Your email verification is still pending. Please{' '}
                  <Link
                    href={`/verify-email?email=${encodeURIComponent(userEmail || '')}&callbackUrl=${encodeURIComponent(callbackCheckoutUrl)}`}
                    className="font-bold underline"
                  >
                    verify your email
                  </Link>{' '}
                  before completing payment.
                </div>
              )}

              <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border border-border p-3.5 text-xs text-foreground/80 bg-background">
                <input
                  type="checkbox"
                  checked={confirmedOrder}
                  onChange={(e) => setConfirmedOrder(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#091329]"
                />
                <span>
                  I confirm the selected membership plan ({plan.planName}, {plan.variantType},{' '}
                  {plan.months}M)
                  {addOns.length > 0 ? ` and ${addOns.length} add-on service(s)` : ''} for a total
                  payable of <strong>{formatINR(combinedTotal)}</strong>. Administrative care approval
                  will follow successful payment.
                </span>
              </label>

              <button
                type="button"
                disabled={paying || verifying || (userStatus ? userStatus !== 'ACTIVE' : false)}
                onClick={handleConfirmAndPay}
                className="w-full rounded-xl bg-[#091329] px-6 py-4 text-sm font-bold text-white shadow-md hover:bg-[#162850] disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
              >
                {verifying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying Payment...
                  </>
                ) : paying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Opening Razorpay...
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4 text-gold" />
                    Confirm &amp; Pay {formatINR(combinedTotal)}
                  </>
                )}
              </button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-foreground/55">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Secured 256-bit checkout via Razorpay · Server-verified totals
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
