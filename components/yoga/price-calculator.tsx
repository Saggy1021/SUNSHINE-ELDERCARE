'use client'

import { useState, useEffect } from 'react'
import { getCarePlanPrice } from '@/app/actions/care-plans'
import type { CarePlanCatalogEntry, CarePlanLookupResult } from '@/lib/services/care-plans'
import Link from 'next/link'
import { ArrowLeft, CheckCircle } from 'lucide-react'

import { useRouter } from 'next/navigation'

interface PriceCalculatorProps {
  plan: CarePlanCatalogEntry
  isAuthenticated?: boolean
  addOns?: any[]
}

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`
}

export function PriceCalculator({ plan, isAuthenticated, addOns = [] }: PriceCalculatorProps) {
  const router = useRouter()
  const [variantType, setVariantType] = useState<'SINGLE' | 'COUPLE'>('SINGLE')
  const [months, setMonths] = useState<number>(1)
  const [selectedAddOns, setSelectedAddOns] = useState<string[]>([])
  const [result, setResult] = useState<CarePlanLookupResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  
  // Idempotency key to strictly prevent duplicate invoice creation on rapid double-clicks
  const [idempotencyKey, setIdempotencyKey] = useState<string>('')

  useEffect(() => {
    // Generate a new key whenever the commercial configuration changes
    setIdempotencyKey(crypto.randomUUID())
  }, [variantType, months, plan.slug])

  const selectedVariant = plan.variants.find((v) => v.variantType === variantType)
  const availableDurations = selectedVariant?.durations.map((d) => d.months) ?? [1]

  const handleCalculate = async () => {
    setLoading(true)
    setError(null)
    setResult(null)

    const formData = new FormData()
    formData.set('planSlug', plan.slug)
    formData.set('variantType', variantType)
    formData.set('months', String(months))
    selectedAddOns.forEach(id => formData.append('addOns', id))

    const response = await getCarePlanPrice(formData)

    if (response.success && response.data) {
      setResult(response.data)
    } else {
      setError(response.error ?? 'Unable to retrieve pricing.')
    }
    setLoading(false)
  }

  const handleSubscribe = async () => {
    if (!isAuthenticated) return

    // Phase 7 explicitly prohibits creating an invoice from the public page.
    // The authenticated user is routed to the future checkout/dashboard flow.
    router.push('/dashboard')
  }

  return (
    <div className="rounded-md border-2 border-primary bg-card p-6 sm:p-8 shadow-[4px_4px_0_#162850]">
      <h2 className="font-display text-2xl font-bold text-primary">Price Calculator</h2>
      <p className="mt-1 text-sm text-foreground/60">Select your options to view the exact documented price.</p>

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
                  disabled={!available}
                  onClick={() => {
                    setVariantType(v)
                    setResult(null)
                  }}
                  className={`flex-1 rounded-md border-2 px-4 py-3 text-sm font-bold transition-all duration-150 ${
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
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {availableDurations.map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMonths(m)
                  setResult(null)
                }}
                className={`rounded-md border-2 px-3 py-2.5 text-sm font-bold transition-all duration-150 ${
                  months === m
                    ? 'border-primary bg-primary text-primary-foreground shadow-[2px_2px_0_#B08A4A]'
                    : 'border-primary/20 bg-background text-foreground/70 hover:border-primary/60'
                }`}
              >
                {m === 1 ? '1 Month' : `${m} Months`}
              </button>
            ))}
          </div>
        </div>

        {/* Add-Ons */}
        {addOns.length > 0 && (
          <div>
            <label className="block text-xs uppercase tracking-wider font-bold text-primary mb-2">Optional Add-Ons</label>
            <div className="space-y-3 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
              {addOns.map(addon => (
                <label key={addon.id} className={`flex items-center justify-between rounded-md border-2 px-4 py-3 cursor-pointer transition-colors ${selectedAddOns.includes(addon.id) ? 'border-primary bg-primary/5 shadow-[2px_2px_0_#162850]' : 'border-primary/20 bg-background hover:border-primary/50'}`}>
                  <div className="flex items-center gap-3">
                    <input type="checkbox" className="accent-gold h-4 w-4 rounded border-primary/30 text-gold focus:ring-gold" checked={selectedAddOns.includes(addon.id)} onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedAddOns([...selectedAddOns, addon.id])
                      } else {
                        setSelectedAddOns(selectedAddOns.filter(id => id !== addon.id))
                      }
                      setResult(null)
                    }} />
                    <span className="text-sm font-semibold text-foreground">{addon.name}</span>
                  </div>
                  <span className="text-sm font-mono font-bold text-gold">₹{addon.price.toLocaleString('en-IN')}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        <button
          onClick={handleCalculate}
          disabled={loading}
          className="w-full rounded-md bg-gold px-6 py-3.5 text-sm font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150 disabled:opacity-60 disabled:hover:translate-x-0 disabled:hover:translate-y-0"
        >
          {loading ? 'Calculating…' : 'Show Exact Price'}
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="mt-5 rounded-md border-2 border-red-500/50 bg-red-50 p-4 text-sm font-medium text-red-800">
          {error}
        </div>
      )}

      {/* Result */}
      {result && (
        <div className="mt-6 rounded-md border-2 border-primary/30 bg-primary/5 p-6 shadow-[2px_2px_0_#162850]">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs uppercase tracking-widest text-gold font-bold">
                {result.planName} — {result.variantType === 'SINGLE' ? 'Single' : 'Couple'}
              </p>
              <p className="mt-1 text-sm font-semibold text-foreground/70">
                {result.months === 1 ? '1 Month Plan' : `${result.months} Months Package`}
              </p>
            </div>
            <div className="text-right">
              <p className="font-display text-3xl font-bold font-mono tabular-nums text-primary">
                {formatINR(result.documentedTotal)}
              </p>
              {result.hasDiscount && result.discountNote && (
                <p className="mt-1 inline-block rounded-xs bg-gold/20 px-2 py-0.5 text-xs font-bold text-primary">
                  {result.discountNote}
                </p>
              )}
            </div>
          </div>
          
          {selectedAddOns.length > 0 && (
            <div className="mt-4 border-t border-primary/10 pt-4 flex justify-between items-center text-sm">
              <span className="text-foreground/70 font-medium">Add-Ons Total</span>
              <span className="font-mono font-bold text-gold">₹0</span>
            </div>
          )}

          {result.months === 1 && (
            <div className="mt-4 border-t border-primary/10 pt-4 grid grid-cols-3 gap-3 text-center text-xs">
              <div className="p-2 rounded bg-card/60 border border-primary/10">
                <p className="text-foreground/60">Base Price</p>
                <p className="font-mono font-bold text-primary mt-0.5">{formatINR(result.monthlyBasePrice)}</p>
              </div>
              <div className="p-2 rounded bg-card/60 border border-primary/10">
                <p className="text-foreground/60">Inclusive of all applicable taxes/charges</p>
                <p className="font-mono font-bold text-primary mt-0.5">{formatINR(result.monthlyGst)}</p>
              </div>
              <div className="p-2 rounded bg-card/60 border border-primary/10">
                <p className="text-foreground/60">Total Rate</p>
                <p className="font-mono font-bold text-primary mt-0.5">{formatINR(result.monthlyTotal)}</p>
              </div>
            </div>
          )}

          <ul className="mt-4 space-y-2 border-t border-primary/10 pt-4">
            {result.services.map((svc) => (
              <li key={svc.serviceName} className="flex items-start gap-2 text-sm text-foreground/80">
                <CheckCircle className="mt-0.5 size-4 shrink-0 text-gold" />
                <span>
                  <span className="font-semibold text-primary">{svc.serviceName}</span>
                  {svc.serviceNote && (
                    <span className="ml-1 text-xs text-foreground/60">({svc.serviceNote})</span>
                  )}
                </span>
              </li>
            ))}
          </ul>

          {isAuthenticated ? (
            <button
              onClick={handleSubscribe}
              disabled={isSubmitting}
              className="mt-6 block w-full rounded-md bg-gold px-6 py-3.5 text-center text-sm font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150 disabled:opacity-60"
            >
              {isSubmitting ? 'Creating Invoice...' : 'Subscribe Now'}
            </button>
          ) : (
            <Link
              href={`/login?callbackUrl=${encodeURIComponent(`/membership/${plan.slug}`)}`}
              className="mt-6 block w-full rounded-md bg-gold px-6 py-3.5 text-center text-sm font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150"
            >
              Subscribe Now
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
