'use client'

import { useState, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  ArrowLeft,
  Loader2,
  UserCheck,
  ClipboardCheck,
  AlertCircle,
  Clock,
} from 'lucide-react'
import { signIn } from 'next-auth/react'
import { submitMembershipApplicationAction } from '@/app/actions/applications'
import type { CarePlanLookupResult } from '@/lib/services/care-plans'
import type { PublicAddOnItemSummary } from '@/components/yoga/price-calculator'
import { encodeAddOnConfigParam } from '@/lib/services/add-ons/selection-helpers'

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
  const [confirmedApplication, setConfirmedApplication] = useState(false)
  const [applicantNotes, setApplicantNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [existingAppId, setExistingAppId] = useState<string | null>(null)
  const [submittedApp, setSubmittedApp] = useState<{
    applicationId: string
    applicationNumber: string
    status: string
  } | null>(null)

  const idempotencyRef = useRef<string>(
    `pubapp_${plan.planSlug}_${plan.variantType}_${plan.months}_${encodeAddOnConfigParam(
      addOns.map((a) => ({
        addOnId: a.addOnId,
        durationMonths: a.durationMonths,
        quantity: a.quantity,
      }))
    )}_${Date.now().toString(36)}`
  )
  const correlationRef = useRef<string>(
    `app_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  )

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
      window.location.assign(callbackCheckoutUrl)
    } catch {
      setLoginError('Unable to sign in right now. Please try again.')
      setLoggingIn(false)
    }
  }

  const handleSubmitApplication = async (saveAsDraft = false) => {
    if (!isAuthenticated || submitting || submittedApp) return
    if (!saveAsDraft && !confirmedApplication) {
      setError('Please confirm the selected package details before submitting your application.')
      return
    }

    setError(null)
    setExistingAppId(null)
    setSubmitting(true)

    try {
      const res = await submitMembershipApplicationAction({
        planSlug: plan.planSlug,
        variantType: plan.variantType,
        months: plan.months,
        addOns: addOns.map((a) => ({
          addOnIdOrSlug: a.addOnId,
          durationMonths: a.durationMonths,
          quantity: a.quantity,
        })),
        applicantNotes: applicantNotes.trim() || null,
        saveAsDraft,
        idempotencyKey: `${idempotencyRef.current}${saveAsDraft ? '_draft' : ''}`,
        correlationId: correlationRef.current,
      })

      if (!res.success) {
        setError(res.error || 'Unable to submit application.')
        if ('existingApplicationId' in res && res.existingApplicationId) {
          setExistingAppId(String(res.existingApplicationId))
        }
        setSubmitting(false)
        return
      }

      setSubmittedApp({
        applicationId: res.applicationId,
        applicationNumber: res.applicationNumber,
        status: res.status,
      })
      router.push(
        `/dashboard/applications/${encodeURIComponent(res.applicationId)}?submitted=1`
      )
    } catch (err: any) {
      setError(err?.message || 'Unexpected error submitting application.')
      setSubmitting(false)
    }
  }

  if (submittedApp) {
    return (
      <div className="rounded-3xl border border-emerald-200 bg-white p-8 sm:p-10 shadow-xl text-center space-y-5 max-w-2xl mx-auto">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <p className="text-xs font-bold uppercase tracking-widest text-gold">
          Application Ref: {submittedApp.applicationNumber}
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
          Application Submitted
        </h1>
        <p className="text-sm sm:text-base text-foreground/80 leading-relaxed">
          Your application has been submitted successfully. Our team will review your details. Once approved, you will receive access to secure payment.
        </p>
        <div className="pt-2">
          <Link
            href={`/dashboard/applications/${encodeURIComponent(submittedApp.applicationId)}`}
            className="inline-flex items-center justify-center rounded-xl bg-[#091329] px-6 py-3 text-sm font-semibold text-white hover:bg-[#162850]"
          >
            Track Application in Member Portal
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      {/* Progress Steps */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border-2 border-primary bg-card px-5 py-3.5 text-xs font-bold shadow-[4px_4px_0_#162850]">
        <span className="flex items-center gap-1.5 text-emerald-700 font-semibold">
          <CheckCircle2 className="h-4 w-4" /> 1. Package Selected
        </span>
        <span className="text-gold/50">→</span>
        <span className="flex items-center gap-1.5 text-[#091329] font-bold">
          <CheckCircle2 className="h-4 w-4 text-gold" /> 2. Proposed Summary
        </span>
        <span className="text-gold/50">→</span>
        <span
          className={`flex items-center gap-1.5 ${
            isAuthenticated ? 'text-emerald-700 font-semibold' : 'text-[#091329] font-bold'
          }`}
        >
          <UserCheck className="h-4 w-4" /> 3. Account &amp; Submit Application
        </span>
        <span className="text-gold/50">→</span>
        <span className="flex items-center gap-1.5 text-foreground/65">
          <Clock className="h-4 w-4" /> 4. Admin Review → Payment Opens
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
            Membership Application Review
          </h1>
          <p className="mt-1 text-sm text-foreground/70">
            Review your proposed membership pricing before submitting for administrative approval. Payment opens only after approval.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <div>{error}</div>
          </div>
          {existingAppId && (
            <div className="pl-8">
              <Link
                href={`/dashboard/applications/${encodeURIComponent(existingAppId)}`}
                className="inline-flex items-center rounded-lg bg-[#091329] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#162850]"
              >
                Open Existing Application
              </Link>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12 items-start">
        {/* Left: Proposed Package & Add-Ons Breakdown */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-md border-2 border-primary bg-card p-6 sm:p-8 shadow-[6px_6px_0_#162850] space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-border/60 pb-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-gold">
                  Proposed Membership Plan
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
                            }${
                              item.hoursIncluded
                                ? ` · ${item.hoursIncluded} dedicated service hours included`
                                : ''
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

            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-foreground/75">
                <span>Proposed Membership Total</span>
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
                <span>Proposed Total (Payable Upon Approval)</span>
                <span className="text-2xl font-display text-[#091329]">
                  {formatINR(combinedTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Step 3 Authentication OR Step 4 Application Submission (NO Razorpay before Admin Approval!) */}
        <div className="lg:col-span-5">
          {!isAuthenticated ? (
            <div className="rounded-md border-2 border-primary bg-card p-6 sm:p-7 shadow-[6px_6px_0_#162850] space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-gold">
                  Step 3 · Account Required
                </p>
                <h2 className="font-display text-xl font-bold text-foreground mt-1">
                  Sign In or Register to Apply
                </h2>
                <p className="text-xs text-foreground/70 mt-1">
                  Your selected package and add-ons stay preserved. After registering or signing in, you will return here to submit your application.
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
                    Email Address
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
                  className="w-full rounded-md bg-primary px-4 py-3 text-sm font-bold text-white shadow-[3px_3px_0_#B08A4A] hover:bg-primary/90 disabled:opacity-60 transition-all"
                >
                  {loggingIn ? 'Signing In...' : 'Sign In & Continue Application'}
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
                className="block w-full rounded-md bg-gold px-5 py-3 text-center text-sm font-bold text-primary shadow-[3px_3px_0_#162850] hover:bg-gold/90 transition-all"
              >
                Create Account &amp; Submit Application
              </Link>
            </div>
          ) : (
            <div className="rounded-md border-2 border-primary bg-card p-6 sm:p-7 shadow-[6px_6px_0_#162850] space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-gold">
                  Step 4 · Submit for Admin Review
                </p>
                <h2 className="font-display text-xl font-bold text-foreground mt-1">
                  Submit Membership Application
                </h2>
                <p className="text-xs text-foreground/70 mt-1">
                  No payment is taken now. Our team will verify your details first and unlock Razorpay payment once approved.
                </p>
              </div>

              <div className="rounded-xl bg-secondary/40 border border-border/60 p-3.5 text-xs space-y-1">
                <p className="text-foreground/60">Applicant Account</p>
                <p className="font-semibold text-foreground">{userName || 'Applicant'}</p>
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
                  before submitting your application.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-foreground/75 mb-1">
                  Care Requirements or Remarks (Optional)
                </label>
                <textarea
                  rows={3}
                  value={applicantNotes}
                  onChange={(e) => setApplicantNotes(e.target.value)}
                  placeholder="Preferred start timing, specific medical support notes, or scheduling preferences..."
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-xs outline-none focus:border-gold"
                />
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border border-border p-3.5 text-xs text-foreground/80 bg-background">
                <input
                  type="checkbox"
                  checked={confirmedApplication}
                  onChange={(e) => setConfirmedApplication(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#091329]"
                />
                <span>
                  I confirm the proposed membership plan ({plan.planName}, {plan.variantType},{' '}
                  {plan.months}M){addOns.length > 0 ? ` with ${addOns.length} add-on(s)` : ''} for{' '}
                  <strong>{formatINR(combinedTotal)}</strong> and understand payment will open only
                  after administrator approval.
                </span>
              </label>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submitting || (userStatus ? userStatus !== 'ACTIVE' : false)}
                  onClick={() => handleSubmitApplication(false)}
                  className="w-full rounded-md bg-gold px-6 py-4 text-sm font-bold text-primary shadow-[4px_4px_0_#162850] hover:bg-gold/90 disabled:opacity-60 transition-all flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Submitting Application...
                    </>
                  ) : (
                    <>
                      <ClipboardCheck className="h-4 w-4 text-gold" />
                      Submit Application for Approval
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={submitting || (userStatus ? userStatus !== 'ACTIVE' : false)}
                  onClick={() => handleSubmitApplication(true)}
                  className="w-full rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-foreground/75 hover:bg-muted disabled:opacity-60 transition-colors"
                >
                  Save as Draft
                </button>
              </div>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-foreground/55">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                Zero charge at application step · Admin approval required prior to payment
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
