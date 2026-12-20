import { notFound } from 'next/navigation'
import { carePricingService } from '@/lib/services/care-plans'
import { MembershipDetailConfigurator, type PublicAddOnCatalogItem } from '@/components/yoga/membership-detail-configurator'
import { Reveal } from '@/components/yoga/reveal'
import { Eyebrow } from '@/components/yoga/ornaments'
import Link from 'next/link'
import { auth } from '@/auth'
import type { Metadata } from 'next'
import { db } from '@/lib/db'
import { getAddOnCatalogCore } from '@/lib/services/add-ons/catalog'

// Force dynamic rendering — this page reads from the database on every request.
// Do not statically generate at build time.
export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const catalog = await carePricingService.getCatalog()
  const plan = catalog.find((p) => p.slug === slug)
  if (!plan) return {}
  return {
    title: `${plan.name} | Sunshine Eldercare`,
    description: `View ${plan.name} care plan pricing, included services, and available durations.`,
  }
}

export default async function CarePlanDetailPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams])
  const session = await auth()
  const isAuthenticated = !!session?.user?.id

  const initialVariantRaw = typeof query.variant === 'string' ? query.variant.toUpperCase() : undefined
  const initialVariant: 'SINGLE' | 'COUPLE' | undefined =
    initialVariantRaw === 'COUPLE' ? 'COUPLE' : initialVariantRaw === 'SINGLE' ? 'SINGLE' : undefined
  const initialDurationParsed = typeof query.duration === 'string' ? parseInt(query.duration, 10) : NaN
  const initialDuration = [1, 3, 6, 12].includes(initialDurationParsed) ? initialDurationParsed : undefined
  const initialAddOnConfig = typeof query.addOnConfig === 'string' ? query.addOnConfig : null
  const initialAddOnsRaw = typeof query.addOns === 'string' ? query.addOns : null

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

          <MembershipDetailConfigurator
            plan={plan}
            addOns={serializedAddOns}
            gstRegistered={addOnCatalogRes.taxConfig.gstRegistered}
            gstRatePercent={addOnCatalogRes.taxConfig.gstRatePercent}
            isAuthenticated={isAuthenticated}
            initialVariant={initialVariant}
            initialDuration={initialDuration}
            initialAddOnConfig={initialAddOnConfig}
            initialAddOnsRaw={initialAddOnsRaw}
          />
        </div>
      </section>
    </main>
  )
}
