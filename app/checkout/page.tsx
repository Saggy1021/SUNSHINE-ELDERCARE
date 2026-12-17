import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { Button } from '@/components/ui/button'
import { pricingService } from '@/lib/services/pricing'
import { carePricingService } from '@/lib/services/care-plans'
import { taxService } from '@/lib/services/tax'
import { ensureAddOnCatalogSeeded } from '@/lib/services/add-ons/catalog'
import { previewAddOnQuoteCore } from '@/lib/services/add-ons/purchases'
import { getCompanyTaxConfig, roundCurrency } from '@/lib/services/add-ons/tax-config'
import {
  decodeAddOnConfigParam,
  encodeAddOnConfigParam,
} from '@/lib/services/add-ons/selection-helpers'
import Link from 'next/link'
import { CheckoutClient } from './checkout-client'
import { PublicCheckoutClient } from '@/components/checkout/PublicCheckoutClient'
import type { PublicAddOnItemSummary } from '@/components/yoga/price-calculator'

export const dynamic = 'force-dynamic'

interface CheckoutPageProps {
  searchParams: Promise<{
    planId?: string
    plan?: string
    variant?: string
    duration?: string
    addOns?: string
    addOnConfig?: string
  }>
}

export default async function CheckoutPage({ searchParams }: CheckoutPageProps) {
  const params = await searchParams

  // Primary continuous CarePlan + Add-On public checkout journey
  if (params.plan) {
    const planSlug = params.plan.trim()
    const variantRaw = (params.variant || 'SINGLE').toUpperCase()
    const variantType: 'SINGLE' | 'COUPLE' = variantRaw === 'COUPLE' ? 'COUPLE' : 'SINGLE'
    const parsedDuration = params.duration ? parseInt(params.duration, 10) : 1
    const months = [1, 3, 6, 12].includes(parsedDuration) ? parsedDuration : 1

    try {
      const [session, plan, taxConfig] = await Promise.all([
        auth(),
        carePricingService.lookupPrice({ planSlug, variantType, months }),
        getCompanyTaxConfig(db),
      ])

      let userStatus: string | null = null
      if (session?.user?.id) {
        const u = await db.user.findUnique({
          where: { id: session.user.id },
          select: { status: true },
        })
        userStatus = u?.status || null
      }

      const rawSelections = decodeAddOnConfigParam(params.addOnConfig, params.addOns)
      const addOnItems: PublicAddOnItemSummary[] = []
      let addOnsBaseTotal = 0
      let addOnsTaxTotal = 0
      let addOnsGrandTotal = 0

      if (rawSelections.length > 0) {
        await ensureAddOnCatalogSeeded(db)
        for (const sel of rawSelections) {
          const q = await previewAddOnQuoteCore(
            {
              addOnIdOrSlug: sel.addOnId,
              durationMonths: sel.durationMonths ?? undefined,
              quantity: sel.quantity ?? 1,
            },
            db
          )
          if (!q.success) continue
          const hoursIncluded =
            q.option.hoursIncluded !== null && q.option.hoursIncluded !== undefined
              ? roundCurrency(Number(q.option.hoursIncluded) * q.quantity)
              : q.addOn.defaultHours
              ? roundCurrency(Number(q.addOn.defaultHours) * q.quantity)
              : null

          addOnItems.push({
            addOnId: q.addOn.id,
            slug: q.addOn.slug || null,
            name: q.addOn.name,
            billingModel: q.addOn.billingModel,
            durationMonths:
              q.addOn.billingModel === 'RECURRING_DURATION' ? q.option.durationMonths : null,
            quantity: q.quantity,
            hoursIncluded,
            baseAmount: q.quote.baseAmount,
            taxRate: q.quote.taxRate,
            taxAmount: q.quote.taxAmount,
            totalAmount: q.quote.totalAmount,
            isGstTaxInvoice: q.quote.isGstTaxInvoice,
          })

          addOnsBaseTotal = roundCurrency(addOnsBaseTotal + q.quote.baseAmount)
          addOnsTaxTotal = roundCurrency(addOnsTaxTotal + q.quote.taxAmount)
          addOnsGrandTotal = roundCurrency(addOnsGrandTotal + q.quote.totalAmount)
        }
      }

      const combinedTotal = roundCurrency(plan.documentedTotal + addOnsGrandTotal)

      const urlParams = new URLSearchParams()
      urlParams.set('plan', plan.planSlug)
      urlParams.set('variant', plan.variantType)
      urlParams.set('duration', String(plan.months))
      if (addOnItems.length > 0) {
        urlParams.set('addOns', addOnItems.map((i) => i.addOnId).join(','))
        const encoded = encodeAddOnConfigParam(
          addOnItems.map((i) => ({
            addOnId: i.addOnId,
            durationMonths: i.durationMonths,
            quantity: i.quantity,
          }))
        )
        if (encoded) urlParams.set('addOnConfig', encoded)
      }

      const qs = urlParams.toString()
      const callbackCheckoutUrl = `/checkout?${qs}`
      const modifySelectionUrl = `/membership/${encodeURIComponent(plan.planSlug)}?${qs}`

      return (
        <main className="min-h-screen bg-ivory pt-28 pb-24 px-5 sm:px-8">
          <div className="mx-auto max-w-5xl">
            <PublicCheckoutClient
              plan={plan}
              addOns={addOnItems}
              addOnsBaseTotal={addOnsBaseTotal}
              addOnsTaxTotal={addOnsTaxTotal}
              addOnsGrandTotal={addOnsGrandTotal}
              combinedTotal={combinedTotal}
              gstRegistered={taxConfig.gstRegistered}
              isAuthenticated={Boolean(session?.user?.id)}
              userEmail={session?.user?.email || null}
              userName={session?.user?.name || null}
              userStatus={userStatus}
              callbackCheckoutUrl={callbackCheckoutUrl}
              modifySelectionUrl={modifySelectionUrl}
            />
          </div>
        </main>
      )
    } catch (err) {
      console.error('[Checkout] Failed to resolve CarePlan checkout:', err)
      return (
        <main className="min-h-screen bg-ivory pt-32 pb-24">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-3xl text-center">
            <div className="bg-white p-8 sm:p-12 rounded-[2rem] shadow-xl border border-gold/20">
              <h1 className="text-3xl font-display font-bold text-maroon mb-4">
                Plan Configuration Unavailable
              </h1>
              <p className="text-foreground/70 font-serif mb-8">
                The selected membership option could not be resolved. Please return to memberships and choose a package.
              </p>
              <Link href="/membership">
                <Button className="bg-maroon hover:bg-maroon/90 text-white">
                  Return to Memberships
                </Button>
              </Link>
            </div>
          </div>
        </main>
      )
    }
  }

  // Legacy ?planId= flow preserved cleanly
  const planId = params.planId
  if (!planId) {
    redirect('/membership')
  }

  let pricingResult
  let taxResult = null
  let taxPending = false
  let availableAddOns: any[] = []

  try {
    pricingResult = await pricingService.calculateSubtotal({ planId })
    const planAddOns = await db.planAddOn.findMany({
      where: { planId },
      include: { addOn: true },
    })
    availableAddOns = planAddOns.map((pa) => pa.addOn).filter((a) => a.active)

    try {
      taxResult = await taxService.calculateTax(pricingResult)
    } catch (e: any) {
      if (e.message === 'TAX_CONFIGURATION_PENDING') {
        taxPending = true
      } else {
        throw e
      }
    }
  } catch (e: any) {
    console.error('[Checkout] Error loading pricing:', e)
    return (
      <main className="min-h-screen bg-ivory pt-32 pb-24">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-3xl text-center">
          <div className="bg-white p-8 sm:p-12 rounded-[2rem] shadow-xl border border-gold/20">
            <h1 className="text-3xl font-display font-bold text-maroon mb-4">Configuration Error</h1>
            <p className="text-foreground/70 font-serif mb-8">
              The selected plan is not currently available in our system. Please contact support.
            </p>
            <Link href="/membership">
              <Button className="bg-maroon hover:bg-maroon/90 text-white">
                Return to Memberships
              </Button>
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-ivory pt-32 pb-24">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-3xl">
        <CheckoutClient
          planId={planId}
          initialPricing={pricingResult}
          initialTax={taxResult}
          initialTaxPending={taxPending}
          availableAddOns={availableAddOns}
        />
      </div>
    </main>
  )
}
