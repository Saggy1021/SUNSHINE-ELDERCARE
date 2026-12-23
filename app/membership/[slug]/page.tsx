import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { carePricingService } from '@/lib/services/care-plans'
import { MembershipDetailConfigurator, type PublicAddOnCatalogItem } from '@/components/yoga/membership-detail-configurator'
import { Reveal } from '@/components/yoga/reveal'
import { Eyebrow } from '@/components/yoga/ornaments'
import Link from 'next/link'
import type { Metadata } from 'next'
import { db } from '@/lib/db'
import { getAddOnCatalogCore } from '@/lib/services/add-ons/catalog'
import { buildPublicPageMetadata } from '@/lib/seo'

// ISR with 5-minute edge cache + on-demand tag/path invalidation when plans or add-ons change.
export const revalidate = 300

export async function generateStaticParams() {
  try {
    const catalog = await carePricingService.getCatalog()
    return catalog.map((plan) => ({ slug: plan.slug }))
  } catch {
    return [
      { slug: 'shield-shine' },
      { slug: 'semi-shield-shine' },
      { slug: 'life-line-care' },
    ]
  }
}

interface Props {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const catalog = await carePricingService.getCatalog()
  const plan = catalog.find((p) => p.slug === slug)
  if (!plan) return {}
  return buildPublicPageMetadata({
    title: `${plan.name} Membership Plan | Sunshine Eldercare`,
    description: `View ${plan.name} senior care plan pricing, included services, optional OHA add-ons, and coverage durations in Kolkata, India.`,
    canonicalPath: `/membership/${plan.slug}`,
  })
}

export default async function CarePlanDetailPage({ params }: Props) {
  const { slug } = await params

  const [catalog, addOnCatalogRes] = await Promise.all([
    carePricingService.getCatalog(),
    getAddOnCatalogCore({ includeInactive: false, publicOnly: true }, db),
  ])
  const plan = catalog.find((p) => p.slug === slug)

  if (!plan) notFound()

  const serializedAddOns: PublicAddOnCatalogItem[] = addOnCatalogRes.addOns.map((a) => ({
    id: a.id,
    slug: a.slug,
    name: a.name,
    description: a.description,
    billingModel: a.billingModel,
    taxMode: a.taxMode,
    defaultHours: a.defaultHours ?? null,
    price: Number(a.price || 0),
    options: (a.options || []).map((o) => ({
      id: o.id,
      durationMonths: o.durationMonths,
      hoursIncluded: o.hoursIncluded ?? null,
      baseAmount: o.computedQuote.baseAmount,
      taxRate: o.computedQuote.taxRate,
      taxAmount: o.computedQuote.taxAmount,
      totalAmount: o.computedQuote.totalAmount,
      isGstTaxInvoice: o.computedQuote.isGstTaxInvoice,
    })),
  }))

  return (
    <main className="relative overflow-x-clip min-h-screen pt-20 sm:pt-24 bg-background">
      <section className="py-10 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <Reveal variant="mask">
            <Link
              href="/membership"
              className="group inline-flex items-center gap-2 text-sm font-medium text-foreground/65 hover:text-gold transition-colors mb-6 sm:mb-8"
            >
              <span className="transition-transform duration-200 group-hover:-translate-x-1">←</span>
              <span>Back to all plans</span>
            </Link>
            <div>
              <Eyebrow>Care Plan Details</Eyebrow>
            </div>
            <h1 className="mt-4 font-display text-3xl font-bold sm:text-5xl text-primary tracking-tight">
              <span className="inline-block animate-hero-mask" style={{ animationDelay: '60ms' }}>
                {plan.name}
              </span>
            </h1>
            <div
              className="mt-3 h-[2px] w-20 bg-gradient-to-r from-gold via-gold/60 to-transparent animate-hero-line"
              style={{ animationDelay: '180ms' }}
            />
          </Reveal>

          <Suspense fallback={<div className="mt-8 sm:mt-12 h-[540px] animate-pulse rounded-md bg-muted/40" />}>
            <MembershipDetailConfigurator
              plan={plan}
              addOns={serializedAddOns}
              gstRegistered={addOnCatalogRes.taxConfig.gstRegistered}
              gstRatePercent={addOnCatalogRes.taxConfig.gstRatePercent}
            />
          </Suspense>
        </div>
      </section>
    </main>
  )
}
