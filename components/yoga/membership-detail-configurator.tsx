'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { useSearchParams } from 'next/navigation'
import { CheckCircle, Clock, Minus, Plus, Sparkles, Check } from 'lucide-react'
import type { CarePlanCatalogEntry } from '@/lib/services/care-plans'
import { PLAN_IMAGES } from '@/lib/constants/care-plans'
import { PriceCalculator } from '@/components/yoga/price-calculator'
import { Reveal } from '@/components/yoga/reveal'
import { encodeAddOnConfigParam, decodeAddOnConfigParam, type SelectedPublicAddOn } from '@/lib/services/add-ons/selection-helpers'

export interface PublicAddOnCatalogOption {
  id: string
  durationMonths: number
  hoursIncluded: number | null
  baseAmount: number
  taxRate: number
  taxAmount: number
  totalAmount: number
  isGstTaxInvoice: boolean
}

export interface PublicAddOnCatalogItem {
  id: string
  slug: string | null
  name: string
  description: string | null
  billingModel: string
  taxMode: string
  defaultHours: number | null
  price: number
  options: PublicAddOnCatalogOption[]
}

interface MembershipDetailConfiguratorProps {
  plan: CarePlanCatalogEntry
  addOns: PublicAddOnCatalogItem[]
  gstRegistered: boolean
  gstRatePercent: number
  isAuthenticated?: boolean
  initialVariant?: 'SINGLE' | 'COUPLE'
  initialDuration?: number
  initialAddOnConfig?: string | null
  initialAddOnsRaw?: string | null
}

function formatINR(amount: number) {
  return `₹${Number(amount || 0).toLocaleString('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

export function MembershipDetailConfigurator({
  plan,
  addOns: rawAddOns,
  gstRegistered,
  gstRatePercent,
  isAuthenticated = false,
  initialVariant,
  initialDuration,
  initialAddOnConfig,
  initialAddOnsRaw,
}: MembershipDetailConfiguratorProps) {
  const searchParams = useSearchParams()
  const addOns = rawAddOns.filter((a) => {
    const slug = String(a.slug || '').toLowerCase().trim()
    if (slug === 'oha-10-hours' || slug === 'adhoc-oha-1-hour') return false
    return a.billingModel === 'RECURRING_DURATION'
  })
  const parsedInitialSelections = decodeAddOnConfigParam(initialAddOnConfig, initialAddOnsRaw)
  const resolvedInitialSelections: SelectedPublicAddOn[] = parsedInitialSelections
    .map((sel) => {
      const matched = addOns.find((a) => a.id === sel.addOnId || a.slug === sel.addOnId)
      if (!matched) return null
      return {
        addOnId: matched.id,
        slug: matched.slug || undefined,
        durationMonths:
          matched.billingModel === 'RECURRING_DURATION'
            ? sel.durationMonths || matched.options[0]?.durationMonths || 1
            : null,
        quantity: matched.billingModel === 'ADHOC_HOURLY' ? Math.max(1, sel.quantity || 1) : 1,
      }
    })
    .filter(Boolean) as SelectedPublicAddOn[]

  const [selectedAddOns, setSelectedAddOns] = useState<SelectedPublicAddOn[]>(resolvedInitialSelections)
  const [durationChoiceById, setDurationChoiceById] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {}
    for (const a of addOns) {
      if (a.billingModel === 'RECURRING_DURATION' && a.options.length > 0) {
        init[a.id] = a.options[0].durationMonths || 1
      }
    }
    for (const sel of resolvedInitialSelections) {
      if (sel.durationMonths) init[sel.addOnId] = sel.durationMonths
    }
    return init
  })
  const [quantityById, setQuantityById] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {}
    for (const sel of resolvedInitialSelections) {
      if (sel.quantity && sel.quantity > 1) init[sel.addOnId] = sel.quantity
    }
    return init
  })

  const singleVariant = plan.variants.find((v) => v.variantType === 'SINGLE')
  const coupleVariant = plan.variants.find((v) => v.variantType === 'COUPLE')
  const services = singleVariant?.services ?? coupleVariant?.services ?? []
  const [activeVariant, setActiveVariant] = useState<'SINGLE' | 'COUPLE'>(
    initialVariant || (singleVariant ? 'SINGLE' : 'COUPLE')
  )
  const [syncedVariant, setSyncedVariant] = useState<'SINGLE' | 'COUPLE' | undefined>(initialVariant)
  const [syncedDuration, setSyncedDuration] = useState<number | undefined>(initialDuration)

  // Hydrate optional query parameters (?variant=...&duration=...&addOnConfig=...&addOns=...)
  // after mount so the page Server Component stays statically/ISR cacheable at the CDN edge.
  const searchParamsKey = searchParams?.toString() ?? ''
  useEffect(() => {
    if (!searchParamsKey) return
    const params = new URLSearchParams(searchParamsKey)
    const rawVar = params.get('variant')?.toUpperCase()
    if ((rawVar === 'SINGLE' || rawVar === 'COUPLE') && !initialVariant) {
      setSyncedVariant(rawVar)
      setActiveVariant(rawVar)
    }
    const rawDur = params.get('duration')
    const durParsed = rawDur ? parseInt(rawDur, 10) : NaN
    if ([1, 3, 6, 12].includes(durParsed) && !initialDuration) {
      setSyncedDuration(durParsed)
    }
    const qAddOnConfig = params.get('addOnConfig')
    const qAddOnsRaw = params.get('addOns')
    if ((qAddOnConfig || qAddOnsRaw) && !initialAddOnConfig && !initialAddOnsRaw) {
      const parsed = decodeAddOnConfigParam(qAddOnConfig, qAddOnsRaw)
      const resolved = parsed
        .map((sel) => {
          const matched = addOns.find((a) => a.id === sel.addOnId || a.slug === sel.addOnId)
          if (!matched) return null
          return {
            addOnId: matched.id,
            slug: matched.slug || undefined,
            durationMonths:
              matched.billingModel === 'RECURRING_DURATION'
                ? sel.durationMonths || matched.options[0]?.durationMonths || 1
                : null,
            quantity: matched.billingModel === 'ADHOC_HOURLY' ? Math.max(1, sel.quantity || 1) : 1,
          }
        })
        .filter(Boolean) as SelectedPublicAddOn[]
      if (resolved.length > 0) {
        setSelectedAddOns(resolved)
        setDurationChoiceById((prev) => {
          const next = { ...prev }
          for (const sel of resolved) {
            if (sel.durationMonths) next[sel.addOnId] = sel.durationMonths
          }
          return next
        })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParamsKey])

  const durationMonthsList = Array.from(
    new Set([
      ...(singleVariant?.durations.map((d) => d.months) ?? []),
      ...(coupleVariant?.durations.map((d) => d.months) ?? []),
    ])
  ).sort((a, b) => a - b)

  const toggleAddOn = (addon: PublicAddOnCatalogItem) => {
    const exists = selectedAddOns.some((s) => s.addOnId === addon.id)
    if (exists) {
      setSelectedAddOns((prev) => prev.filter((s) => s.addOnId !== addon.id))
      return
    }
    const dur =
      addon.billingModel === 'RECURRING_DURATION'
        ? durationChoiceById[addon.id] || addon.options[0]?.durationMonths || 1
        : null
    const qty = addon.billingModel === 'ADHOC_HOURLY' ? Math.max(1, quantityById[addon.id] || 1) : 1
    setSelectedAddOns((prev) => [
      ...prev,
      { addOnId: addon.id, slug: addon.slug || undefined, durationMonths: dur, quantity: qty },
    ])
  }

  const updateSelectedDuration = (addon: PublicAddOnCatalogItem, months: number) => {
    setDurationChoiceById((prev) => ({ ...prev, [addon.id]: months }))
    setSelectedAddOns((prev) =>
      prev.map((s) => (s.addOnId === addon.id ? { ...s, durationMonths: months } : s))
    )
  }

  const updateSelectedQuantity = (addon: PublicAddOnCatalogItem, nextQty: number) => {
    const clamped = Math.min(50, Math.max(1, Math.floor(nextQty || 1)))
    setQuantityById((prev) => ({ ...prev, [addon.id]: clamped }))
    setSelectedAddOns((prev) =>
      prev.map((s) => (s.addOnId === addon.id ? { ...s, quantity: clamped } : s))
    )
  }

  const computeCardDisplayAmounts = (addon: PublicAddOnCatalogItem) => {
    if (addon.billingModel === 'RECURRING_DURATION') {
      const targetDur = durationChoiceById[addon.id] || addon.options[0]?.durationMonths || 1
      const opt = addon.options.find((o) => o.durationMonths === targetDur) || addon.options[0]
      if (!opt) {
        return { base: addon.price, taxRate: 0, tax: 0, total: addon.price }
      }
      return {
        base: opt.baseAmount,
        taxRate: opt.taxRate,
        tax: opt.taxAmount,
        total: opt.totalAmount,
      }
    }

    const qty = addon.billingModel === 'ADHOC_HOURLY' ? Math.max(1, quantityById[addon.id] || 1) : 1
    const opt = addon.options[0]
    if (!opt) {
      return { base: addon.price * qty, taxRate: 0, tax: 0, total: addon.price * qty }
    }
    const base = Math.round(opt.baseAmount * qty * 100) / 100
    const tax = Math.round(opt.taxAmount * qty * 100) / 100
    const total = Math.round((base + tax) * 100) / 100
    return { base, taxRate: opt.taxRate, tax, total }
  }

  return (
    <div className="mt-8 sm:mt-12 grid gap-8 lg:gap-12 lg:grid-cols-12 items-start">
      {/* Left Column: Plan Imagery, Pricing Breakdown, Included Services, Enhance Your Membership */}
      <div className="lg:col-span-7 space-y-7 sm:space-y-8">
        <Reveal variant="image">
          <div className="group relative overflow-hidden rounded-md border-2 border-primary shadow-[4px_4px_0_#162850] sm:shadow-[6px_6px_0_#162850]">
            <div className="relative aspect-[16/10] sm:aspect-[16/9] w-full">
              <Image
                src={PLAN_IMAGES[plan.slug] || '/images/care-plan-shield-shine.webp'}
                alt={`${plan.name} care plan`}
                fill
                priority
                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 60vw, 900px"
                quality={90}
                className="object-cover object-top transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03]"
              />
            </div>
            <div className="absolute inset-0 bg-gradient-to-t from-primary/70 via-primary/15 to-transparent" />
            <div className="hidden sm:flex absolute bottom-3.5 left-4 right-4 items-center justify-between text-xs font-mono text-ivory/90">
              <span className="glass-dark border border-gold/40 px-3 py-1 rounded-xs uppercase tracking-wider text-gold font-bold">
                {plan.name} · Official Package
              </span>
              <span className="glass-dark border border-white/25 px-3 py-1 rounded-xs">
                {singleVariant && coupleVariant ? 'Single & Couple Eligible' : 'Flexible Coverage'}
              </span>
            </div>
          </div>
        </Reveal>

        <Reveal variant="up" delay={60}>
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-primary mb-4">Monthly Pricing</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {singleVariant && (
                <div
                  className={`rounded-md border-2 bg-card p-5 sm:p-6 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 ${
                    activeVariant === 'SINGLE'
                      ? 'border-primary ring-2 ring-gold/50 shadow-[4px_4px_0_#B08A4A] sm:shadow-[5px_5px_0_#B08A4A]'
                      : 'border-primary/40 shadow-[3px_3px_0_#162850] sm:shadow-[4px_4px_0_#162850]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs uppercase tracking-widest text-gold font-bold">Single</p>
                    {activeVariant === 'SINGLE' && (
                      <span className="rounded-xs bg-gold/20 px-2 py-0.5 text-[10px] font-mono font-bold uppercase text-primary">
                        Selected
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-primary">
                    {formatINR(singleVariant.monthlyTotal)}
                    <span className="text-sm font-sans font-normal text-foreground/60"> /mo</span>
                  </p>
                  <div className="mt-3 text-xs font-mono text-foreground/65 space-y-1">
                    <p>Base: {formatINR(singleVariant.monthlyBasePrice)}</p>
                    <p>Inclusive of taxes/charges: {formatINR(singleVariant.monthlyGst)}</p>
                  </div>
                </div>
              )}
              {coupleVariant && (
                <div
                  className={`rounded-md border-2 bg-card p-5 sm:p-6 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 ${
                    activeVariant === 'COUPLE'
                      ? 'border-primary ring-2 ring-gold/50 shadow-[4px_4px_0_#B08A4A] sm:shadow-[5px_5px_0_#B08A4A]'
                      : 'border-primary/40 shadow-[3px_3px_0_#162850] sm:shadow-[4px_4px_0_#162850]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="text-xs uppercase tracking-widest text-gold font-bold">Couple</p>
                    {activeVariant === 'COUPLE' && (
                      <span className="rounded-xs bg-gold/20 px-2 py-0.5 text-[10px] font-mono font-bold uppercase text-primary">
                        Selected
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-primary">
                    {formatINR(coupleVariant.monthlyTotal)}
                    <span className="text-sm font-sans font-normal text-foreground/60"> /mo</span>
                  </p>
                  <div className="mt-3 text-xs font-mono text-foreground/65 space-y-1">
                    <p>Base: {formatINR(coupleVariant.monthlyBasePrice)}</p>
                    <p>Inclusive of taxes/charges: {formatINR(coupleVariant.monthlyGst)}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </Reveal>

        {/* Duration prices */}
        <Reveal variant="up" delay={90}>
          <div>
            <h3 className="font-bold text-primary mb-3">Package Pricing</h3>
            <div className="overflow-x-auto rounded-md border-2 border-primary shadow-[4px_4px_0_#162850]">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b-2 border-primary bg-primary text-primary-foreground">
                    <th className="px-3 sm:px-4 py-3 text-left font-bold">Duration</th>
                    {singleVariant && <th className="px-3 sm:px-4 py-3 text-right font-bold">Single</th>}
                    {coupleVariant && <th className="px-3 sm:px-4 py-3 text-right font-bold">Couple</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {durationMonthsList.map((m) => {
                    const sd = singleVariant?.durations.find((d) => d.months === m)
                    const cd = coupleVariant?.durations.find((d) => d.months === m)
                    if (!sd && !cd) return null
                    return (
                      <tr key={m} className="bg-card hover:bg-secondary/50 transition-colors">
                        <td className="px-3 sm:px-4 py-3 font-medium">
                          {m === 1 ? '1 Month' : `${m} Months`}
                          {(sd?.hasDiscount || cd?.hasDiscount) && (
                            <span className="ml-1.5 sm:ml-2 block sm:inline text-[11px] sm:text-xs font-bold text-gold">{sd?.discountNote ?? cd?.discountNote}</span>
                          )}
                        </td>
                        {singleVariant && (
                          <td className="px-3 sm:px-4 py-3 text-right font-mono font-bold tabular-nums text-primary whitespace-nowrap">
                            {sd ? formatINR(sd.documentedTotal) : '—'}
                          </td>
                        )}
                        {coupleVariant && (
                          <td className="px-3 sm:px-4 py-3 text-right font-mono font-bold tabular-nums text-primary whitespace-nowrap">
                            {cd ? formatINR(cd.documentedTotal) : '—'}
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Reveal>

        {/* Included Services */}
        <Reveal variant="up" delay={120}>
          <div>
            <h3 className="font-semibold text-foreground mb-3">Included Services</h3>
            <ul className="space-y-2.5">
              {services.map((svc) => (
                <li key={svc.serviceName} className="flex items-start gap-3 text-sm text-foreground/80">
                  <CheckCircle className="mt-0.5 size-4 shrink-0 text-gold" />
                  <span>
                    {svc.serviceName}
                    {svc.serviceNote && (
                      <span className="block text-xs text-foreground/50 mt-0.5">{svc.serviceNote}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>

        {/* Enhance Your Membership (Positioned Immediately After Included Services & Before Final Checkout CTA) */}
        {addOns.length > 0 && (
          <Reveal variant="scale" delay={140}>
            <section
              id="enhance-your-membership"
              className="rounded-md border-2 border-primary bg-card p-4 sm:p-8 shadow-[4px_4px_0_#162850] sm:shadow-[5px_5px_0_#162850] space-y-5"
            >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gold/20 pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-gold flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Optional Add-On Services
                </p>
                <h2 className="font-display text-2xl font-bold text-foreground mt-1">
                  Enhance Your Membership
                </h2>
                <p className="text-xs text-foreground/65 mt-1">
                  Tailor your care plan with optional OHA subscription extensions or on-demand hour packages. All add-ons are completely optional and billed transparently alongside your membership.
                </p>
              </div>
              {selectedAddOns.length > 0 && (
                <span className="shrink-0 self-start rounded-full bg-gold/15 border border-gold/30 px-3 py-1 text-xs font-semibold text-gold">
                  {selectedAddOns.length} Selected
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4">
              {addOns.map((addon) => {
                const isSelected = selectedAddOns.some((s) => s.addOnId === addon.id)
                const amounts = computeCardDisplayAmounts(addon)
                const selectedDur = durationChoiceById[addon.id] || addon.options[0]?.durationMonths || 1
                const currentQty = Math.max(1, quantityById[addon.id] || 1)
                const slug = String(addon.slug || '').toLowerCase().trim()
                const monthlyHours =
                  slug === 'oha-lite'
                    ? 5
                    : slug === 'oha'
                    ? 10
                    : addon.defaultHours ?? null
                const selectedOpt =
                  addon.options.find((o) => o.durationMonths === selectedDur) || addon.options[0]
                const totalIncludedHours =
                  selectedOpt?.hoursIncluded ??
                  (monthlyHours !== null ? monthlyHours * selectedDur : null)
                const allocationLine =
                  monthlyHours === 5
                    ? 'Includes 5 dedicated service hours per month.'
                    : monthlyHours === 10
                    ? 'Includes 10 dedicated service hours per month.'
                    : monthlyHours !== null
                    ? `Includes ${monthlyHours} dedicated service hours per month.`
                    : null

                return (
                  <div
                    key={addon.id}
                    className={`rounded-md border-2 p-5 transition-all ${
                      isSelected
                        ? 'border-primary bg-gold/10 shadow-[3px_3px_0_#B08A4A]'
                        : 'border-primary/20 bg-background hover:border-primary/50'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-2 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-lg font-bold text-foreground">
                            {addon.name}
                          </h3>
                          <span className="rounded-full border border-gold/30 bg-gold/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold">
                            {addon.billingModel === 'RECURRING_DURATION'
                              ? 'Duration Plan'
                              : addon.billingModel === 'HOUR_PACKAGE'
                              ? '10-Hour Package'
                              : 'Hourly Adhoc'}
                          </span>
                        </div>
                        <p className="text-xs text-foreground/70 leading-relaxed">
                          {addon.description || 'Optional Sunshine Eldercare On-Call Home Assistant support.'}
                        </p>
                        {allocationLine && (
                          <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-gold/40 bg-[#091329] px-3 py-1.5 text-xs font-medium text-white shadow-xs">
                            <Clock className="h-3.5 w-3.5 text-gold shrink-0" />
                            <span>{allocationLine}</span>
                            {totalIncludedHours !== null && (
                              <span className="rounded bg-gold/20 px-1.5 py-0.5 text-[11px] font-semibold text-gold">
                                {totalIncludedHours} hrs total for {selectedDur}M
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <div className="font-display text-xl font-bold text-foreground">
                          {formatINR(amounts.total)}
                        </div>
                        <div className="text-[11px] text-foreground/60">
                          Base {formatINR(amounts.base)}
                          {gstRegistered && amounts.tax > 0
                            ? ` + ${formatINR(amounts.tax)} GST (${gstRatePercent}%)`
                            : addon.taxMode === 'STANDARD_GST' && !gstRegistered
                            ? ' (₹0 GST — Non-GST Billing)'
                            : ''}
                        </div>
                      </div>
                    </div>

                    {/* Controls row */}
                    <div className="mt-4 pt-3 border-t border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      {addon.billingModel === 'RECURRING_DURATION' && addon.options.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium text-foreground/60 mr-1">Duration:</span>
                          {addon.options.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateSelectedDuration(addon, opt.durationMonths)}
                              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                                selectedDur === opt.durationMonths
                                  ? 'border-gold bg-gold text-brown font-semibold'
                                  : 'border-border bg-card text-foreground/75 hover:border-gold/50'
                              }`}
                            >
                              {opt.durationMonths}M · {formatINR(opt.totalAmount)}
                            </button>
                          ))}
                        </div>
                      ) : addon.billingModel === 'ADHOC_HOURLY' ? (
                        <div className="flex items-center gap-2.5">
                          <span className="text-xs font-medium text-foreground/60">Hours:</span>
                          <div className="inline-flex items-center rounded-lg border border-border bg-card">
                            <button
                              type="button"
                              aria-label="Decrease hours"
                              onClick={() => updateSelectedQuantity(addon, currentQty - 1)}
                              className="px-2.5 py-1 text-foreground/70 hover:text-gold"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={50}
                              aria-label={`${addon.name} hours`}
                              value={currentQty}
                              onChange={(e) => updateSelectedQuantity(addon, Number(e.target.value))}
                              className="w-12 text-center text-xs font-bold bg-transparent outline-none py-1"
                            />
                            <button
                              type="button"
                              aria-label="Increase hours"
                              onClick={() => updateSelectedQuantity(addon, currentQty + 1)}
                              className="px-2.5 py-1 text-foreground/70 hover:text-gold"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <span className="text-[11px] text-foreground/55">
                            ({formatINR(addon.options[0]?.totalAmount ?? addon.price)} / hr)
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-xs text-foreground/65">
                          <Clock className="h-3.5 w-3.5 text-gold" />
                          <span>Includes {addon.defaultHours || 10} dedicated service hours</span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => toggleAddOn(addon)}
                        className={`inline-flex w-full sm:w-auto min-h-[42px] items-center justify-center gap-1.5 rounded-md px-4 py-2 text-xs font-bold transition-all duration-200 active:scale-[0.98] shrink-0 ${
                          isSelected
                            ? 'bg-primary text-white border-2 border-primary shadow-[2px_2px_0_#B08A4A]'
                            : 'border-2 border-primary bg-gold text-primary shadow-[2px_2px_0_#162850] hover:bg-gold/90'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Added (Click to Remove)
                          </>
                        ) : (
                          <>
                            <Plus className="h-3.5 w-3.5" />
                            Add to Membership
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
          </Reveal>
        )}
      </div>

      {/* Right Column: Live Price Calculator + Final Subscribe Now CTA */}
      <div className="lg:col-span-5">
        <PriceCalculator
          plan={plan}
          isAuthenticated={isAuthenticated}
          addOns={addOns}
          initialVariant={syncedVariant}
          initialDuration={syncedDuration}
          onChangeVariant={(v) => setActiveVariant(v)}
          selectedAddOnSelections={selectedAddOns}
          onRemoveAddOn={(id) =>
            setSelectedAddOns((prev) => prev.filter((item) => item.addOnId !== id))
          }
        />
      </div>
    </div>
  )
}
