'use client'

import { useState, useEffect, useRef } from 'react'
import {
  calculatePublicPlanAndAddOnsAction,
  type PublicSelectedAddOnInput,
} from '@/app/actions/care-plans'
import type { CarePlanCatalogEntry, CarePlanLookupResult } from '@/lib/services/care-plans'
import { encodeAddOnConfigParam, type SelectedPublicAddOn } from '@/lib/services/add-ons/selection-helpers'
import Link from 'next/link'
import { CheckCircle, Sparkles, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useClientAuthStatus } from '@/components/auth/use-client-auth'

export interface PublicAddOnItemSummary {
  addOnId: string
  slug: string | null
  name: string
  billingModel: string
  durationMonths: number | null
  quantity: number
  hoursIncluded: number | null
  baseAmount: number
  taxRate: number
  taxAmount: number
  totalAmount: number
  isGstTaxInvoice: boolean
}

interface PriceCalculatorProps {
  plan: CarePlanCatalogEntry
  isAuthenticated?: boolean
  addOns?: any[]
  initialVariant?: 'SINGLE' | 'COUPLE'
  initialDuration?: number
  selectedAddOnSelections?: SelectedPublicAddOn[]
  onRemoveAddOn?: (addOnId: string) => void
  onChangeVariant?: (variant: 'SINGLE' | 'COUPLE') => void
}

function formatINR(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

export function PriceCalculator({
  plan,
  isAuthenticated: initialAuthenticated,
  addOns = [],
  initialVariant,
  initialDuration,
  selectedAddOnSelections,
  onRemoveAddOn,
  onChangeVariant,
}: PriceCalculatorProps) {
  const router = useRouter()
  const isAuthenticated = useClientAuthStatus(Boolean(initialAuthenticated))
  const initialVariantEntry =
    (initialVariant ? plan.variants.find((v) => v.variantType === initialVariant) : undefined) ??
    plan.variants.find((v) => v.variantType === 'SINGLE') ??
    plan.variants[0]
  const initialVariantType: 'SINGLE' | 'COUPLE' =
    initialVariantEntry?.variantType === 'COUPLE' ? 'COUPLE' : 'SINGLE'
  const initialDurationEntry =
    (initialDuration
      ? initialVariantEntry?.durations.find((d) => d.months === initialDuration)
      : undefined) ??
    initialVariantEntry?.durations.find((d) => d.months === 1) ??
    initialVariantEntry?.durations[0]
  const initialMonths = initialDurationEntry?.months ?? 1

  const initialLookupResult: CarePlanLookupResult | null =
    initialVariantEntry && initialDurationEntry
      ? {
          planSlug: plan.slug,
          planName: plan.name,
          variantType: initialVariantType,
          months: initialDurationEntry.months,
          monthlyBasePrice: initialVariantEntry.monthlyBasePrice,
          monthlyGst: initialVariantEntry.monthlyGst,
          monthlyTotal: initialVariantEntry.monthlyTotal,
          documentedTotal: initialDurationEntry.documentedTotal,
          hasDiscount: initialDurationEntry.hasDiscount,
          discountNote: initialDurationEntry.discountNote,
          services: initialVariantEntry.services,
        }
      : null

  const [variantType, setVariantType] = useState<'SINGLE' | 'COUPLE'>(initialVariantType)
  const [months, setMonths] = useState<number>(initialMonths)

  useEffect(() => {
    if (initialVariant && plan.variants.some((v) => v.variantType === initialVariant)) {
      setVariantType(initialVariant)
    }
  }, [initialVariant, plan.variants])

  useEffect(() => {
    if (initialDuration) {
      setMonths(initialDuration)
    }
  }, [initialDuration])
  const [localAddOns, setLocalAddOns] = useState<SelectedPublicAddOn[]>([])
  const [result, setResult] = useState<CarePlanLookupResult | null>(initialLookupResult)
  const [addOnBreakdown, setAddOnBreakdown] = useState<PublicAddOnItemSummary[]>([])
  const [addOnsBaseTotal, setAddOnsBaseTotal] = useState(0)
  const [addOnsTaxTotal, setAddOnsTaxTotal] = useState(0)
  const [addOnsGrandTotal, setAddOnsGrandTotal] = useState(0)
  const [combinedTotal, setCombinedTotal] = useState<number | null>(
    initialLookupResult ? initialLookupResult.documentedTotal : null
  )
  const [gstRegistered, setGstRegistered] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const activeSelections = selectedAddOnSelections ?? localAddOns
  const reqCounterRef = useRef(0)
  const skippedInitialFetchRef = useRef(false)

  const selectedVariant = plan.variants.find((v) => v.variantType === variantType)
  const availableDurations = selectedVariant?.durations.map((d) => d.months) ?? [1]

  const selectionSignature = JSON.stringify(
    activeSelections.map((s) => ({
      id: s.addOnId,
      d: s.durationMonths ?? 0,
      q: s.quantity ?? 1,
    }))
  )

  const runServerCalculation = async (
    targetVariant: 'SINGLE' | 'COUPLE',
    targetMonths: number,
    selections: SelectedPublicAddOn[]
  ) => {
    const reqId = ++reqCounterRef.current
    setLoading(true)
    setError(null)

    try {
      const inputs: PublicSelectedAddOnInput[] = selections.map((s) => ({
        addOnIdOrSlug: s.addOnId,
        durationMonths: s.durationMonths ?? null,
        quantity: s.quantity ?? 1,
      }))

      const response = await calculatePublicPlanAndAddOnsAction({
        planSlug: plan.slug,
        variantType: targetVariant,
        months: targetMonths,
        addOns: inputs,
      })

      if (reqId !== reqCounterRef.current) return

      if (response.success) {
        setResult(response.plan)
        setAddOnBreakdown(response.addOns)
        setAddOnsBaseTotal(response.addOnsBaseTotal)
        setAddOnsTaxTotal(response.addOnsTaxTotal)
        setAddOnsGrandTotal(response.addOnsGrandTotal)
        setCombinedTotal(response.combinedTotal)
        setGstRegistered(response.taxConfig.gstRegistered)
      } else {
        setError(response.error ?? 'Unable to retrieve pricing.')
      }
    } catch {
      if (reqId === reqCounterRef.current) {
        setError('Unable to retrieve pricing information.')
      }
    } finally {
      if (reqId === reqCounterRef.current) {
        setLoading(false)
      }
    }
  }

  // Recalculate authoritative server pricing when user modifies selections (skip redundant initial mount call when initial server quote already matches)
  useEffect(() => {
    if (
      !skippedInitialFetchRef.current &&
      variantType === initialVariantType &&
      months === initialMonths &&
      activeSelections.length === 0 &&
      initialLookupResult
    ) {
      skippedInitialFetchRef.current = true
      return
    }
    skippedInitialFetchRef.current = true
    runServerCalculation(variantType, months, activeSelections)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.slug, variantType, months, selectionSignature])

  const getCheckoutUrl = () => {
    const params = new URLSearchParams()
    params.set('plan', plan.slug)
    params.set('variant', variantType)
    params.set('duration', String(months))
    if (activeSelections.length > 0) {
      params.set('addOns', activeSelections.map((s) => s.addOnId).join(','))
      const encoded = encodeAddOnConfigParam(activeSelections)
      if (encoded) params.set('addOnConfig', encoded)
    }
    return `/checkout?${params.toString()}`
  }

  const handleSubscribe = () => {
    router.push(getCheckoutUrl())
  }

  const handleRemove = (addOnId: string) => {
    if (onRemoveAddOn) {
      onRemoveAddOn(addOnId)
    } else {
      setLocalAddOns((prev) => prev.filter((x) => x.addOnId !== addOnId))
    }
  }

  return (
    <div id="price-calculator" className="rounded-md border-2 border-primary bg-card p-5 sm:p-8 shadow-[4px_4px_0_#162850] sm:shadow-[6px_6px_0_#162850] lg:sticky lg:top-28 transition-shadow duration-300">
      <h2 className="font-display text-xl sm:text-2xl font-bold text-primary">Price Calculator</h2>
      <p className="mt-1 text-sm text-foreground/65">
        Select your options and optional add-ons for an authoritative live quote.
      </p>

      <div className="mt-6 space-y-5">
        {/* Variant Selection */}
        <div>
          <label className="block text-xs uppercase tracking-wider font-bold text-primary mb-2">Plan Type</label>
          <div className="flex gap-3">
            {(['SINGLE', 'COUPLE'] as const).map((v) => {
              const available = plan.variants.some((pv) => pv.variantType === v)
              return (
                <button
                  key={v}
                  type="button"
                  disabled={!available}
                  onClick={() => {
                    setVariantType(v)
                    onChangeVariant?.(v)
                  }}
                  className={`flex-1 rounded-md border-2 px-4 py-3 text-sm font-bold transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] ${
                    variantType === v
                      ? 'border-primary bg-primary text-primary-foreground shadow-[2px_2px_0_#B08A4A]'
                      : 'border-primary/20 bg-background text-foreground/70 hover:border-primary/60'
                  } disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  {v === 'SINGLE' ? 'Single' : 'Couple'}
                </button>
              )
            })}
          </div>
        </div>

        {/* Duration Selection */}
        <div>
          <label className="block text-xs uppercase tracking-wider font-bold text-primary mb-2">Duration</label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[1, 3, 6, 12].map((m) => {
              const available = availableDurations.includes(m)
              return (
                <button
                  key={m}
                  type="button"
                  disabled={!available}
                  onClick={() => setMonths(m)}
                  className={`rounded-md border-2 px-3 py-2.5 text-xs font-bold transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] ${
                    months === m
                      ? 'border-primary bg-primary text-primary-foreground shadow-[2px_2px_0_#B08A4A]'
                      : 'border-primary/20 bg-background text-foreground/70 hover:border-primary/60'
                  } disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  {m === 1 ? '1 Month' : `${m} Months`}
                </button>
              )
            })}
          </div>
        </div>

        {/* Fallback compact add-ons list if used standalone without external section */}
        {!selectedAddOnSelections && addOns.length > 0 && (
          <div>
            <label className="block text-sm font-semibold text-foreground/80 mb-2">Optional Add-ons</label>
            <div className="space-y-2">
              {addOns.map((addon) => {
                const isSelected = localAddOns.some((s) => s.addOnId === addon.id)
                return (
                  <label
                    key={addon.id}
                    className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                      isSelected ? 'border-gold bg-gold/5' : 'border-border hover:border-border/80'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setLocalAddOns([...localAddOns, { addOnId: addon.id, durationMonths: 1, quantity: 1 }])
                          } else {
                            setLocalAddOns(localAddOns.filter((s) => s.addOnId !== addon.id))
                          }
                        }}
                        className="rounded border-border text-gold focus:ring-gold"
                      />
                      <div>
                        <p className="text-sm font-medium text-foreground">{addon.name}</p>
                        <p className="text-xs text-foreground/50">{addon.description}</p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-gold">
                      From ₹{Number(addon.price).toLocaleString('en-IN')}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        {/* Explicit Recalculate button preserved cleanly */}
        <button
          type="button"
          onClick={() => runServerCalculation(variantType, months, activeSelections)}
          disabled={loading}
          className="w-full rounded-md border-2 border-primary/25 bg-background px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-primary transition-colors hover:border-gold hover:bg-secondary/50 disabled:opacity-50"
        >
          {loading ? 'Updating Live Quote...' : 'Refresh Server Quote'}
        </button>

        {error && (
          <p className="text-xs text-rose-500 text-center font-medium">{error}</p>
        )}
      </div>

      {/* Live Result Display */}
      {result && (
        <div className="mt-6 rounded-md border-2 border-primary/30 bg-background p-4 sm:p-6 space-y-4 transition-all duration-300">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-primary/15 pb-4">
            <div
              key={`${result.variantType}-${result.months}-${combinedTotal ?? result.documentedTotal}`}
              className="animate-price-tick"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-gold">
                Combined Total Payable
              </p>
              <p className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-primary mt-0.5">
                {formatINR(combinedTotal ?? result.documentedTotal)}
              </p>
              <p className="text-xs text-foreground/60 mt-1">
                {result.variantType === 'SINGLE' ? 'Single' : 'Couple'} · {result.months === 1 ? '1 Month' : `${result.months} Months`}
                {addOnBreakdown.length > 0 && ` + ${addOnBreakdown.length} Add-On${addOnBreakdown.length > 1 ? 's' : ''}`}
              </p>
            </div>
            {result.hasDiscount && (
              <span className="rounded-full bg-gold/20 px-3 py-1 text-xs font-semibold text-gold">
                {result.discountNote}
              </span>
            )}
          </div>

          {/* Membership Pricing Breakdown (unchanged) */}
          <div className="space-y-1.5 text-xs text-foreground/70">
            <p className="font-semibold text-foreground text-xs uppercase tracking-wider">Membership Plan</p>
            <div className="flex justify-between">
              <span>Membership Base Price</span>
              <span>{formatINR(result.monthlyBasePrice * result.months)}</span>
            </div>
            <div className="flex justify-between">
              <span>Inclusive of all applicable taxes/charges</span>
              <span>{formatINR(result.monthlyGst * result.months)}</span>
            </div>
            <div className="flex justify-between font-semibold text-foreground">
              <span>Membership Total</span>
              <span>{formatINR(result.documentedTotal)}</span>
            </div>
          </div>

          {/* Selected Add-Ons Itemized Breakdown */}
          {addOnBreakdown.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-gold/20 text-xs">
              <p className="font-semibold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-gold" />
                Selected Add-Ons ({addOnBreakdown.length})
              </p>
              <div className="space-y-2">
                {addOnBreakdown.map((item) => (
                  <div
                    key={item.addOnId}
                    className="rounded-lg border border-gold/25 bg-card/80 px-3 py-2 space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-semibold text-foreground">{item.name}</span>
                        <span className="block text-[11px] text-foreground/60">
                          {item.billingModel === 'RECURRING_DURATION'
                            ? `${item.durationMonths} Month${(item.durationMonths || 1) > 1 ? 's' : ''}${
                                item.hoursIncluded ? ` · ${item.hoursIncluded} dedicated hrs included` : ''
                              }`
                            : item.billingModel === 'ADHOC_HOURLY'
                            ? `${item.quantity} Hour${item.quantity > 1 ? 's' : ''}`
                            : `${item.hoursIncluded || 10} Hours Package`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold text-foreground">{formatINR(item.totalAmount)}</span>
                        <button
                          type="button"
                          onClick={() => handleRemove(item.addOnId)}
                          aria-label={`Remove ${item.name}`}
                          className="p-0.5 rounded hover:bg-rose-500/10 text-foreground/40 hover:text-rose-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex justify-between text-[11px] text-foreground/55">
                      <span>Base: {formatINR(item.baseAmount)}</span>
                      <span>
                        {gstRegistered && item.taxAmount > 0
                          ? `GST (${item.taxRate}%): ${formatINR(item.taxAmount)}`
                          : 'GST: ₹0 (Non-GST Billing)'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-1 pt-1 text-foreground/70">
                <div className="flex justify-between">
                  <span>Add-Ons Base Subtotal</span>
                  <span>{formatINR(addOnsBaseTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Add-Ons Applicable GST</span>
                  <span>{formatINR(addOnsTaxTotal)}</span>
                </div>
                <div className="flex justify-between font-semibold text-foreground">
                  <span>Add-Ons Total</span>
                  <span>{formatINR(addOnsGrandTotal)}</span>
                </div>
              </div>
            </div>
          )}

          <div className="flex justify-between font-bold text-sm text-foreground pt-2 border-t border-gold/30">
            <span>Total Payable</span>
            <span>{formatINR(combinedTotal ?? result.documentedTotal)}</span>
          </div>

          {/* Included Services for this variant */}
          <ul className="space-y-1.5 pt-2 border-t border-gold/20">
            {result.services.map((svc) => (
              <li key={svc.serviceName} className="flex items-center gap-2 text-xs text-foreground/80">
                <CheckCircle className="size-3.5 shrink-0 text-gold" />
                <span>
                  {svc.serviceName}
                  {svc.serviceNote && (
                    <span className="ml-1 text-xs text-foreground/50">({svc.serviceNote})</span>
                  )}
                </span>
              </li>
            ))}
          </ul>

          {/* Final Subscription / Checkout CTA — continuous Checkout Summary route for all visitors */}
          <div className="mt-4 space-y-2.5">
            <Link
              href={getCheckoutUrl()}
              onClick={(e) => {
                e.preventDefault()
                handleSubscribe()
              }}
              className="cta-sheen block w-full rounded-md bg-gold px-6 py-3.5 text-center text-sm font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150"
            >
              Apply for Membership
            </Link>
            {!isAuthenticated && (
              <Link
                href={`/login?callbackUrl=${encodeURIComponent(getCheckoutUrl())}`}
                className="block w-full rounded-md border-2 border-primary/25 bg-card px-4 py-2.5 text-center text-xs font-bold text-primary hover:border-gold hover:bg-secondary/50 transition-colors"
              >
                Already a Member? Sign In &amp; Continue
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
