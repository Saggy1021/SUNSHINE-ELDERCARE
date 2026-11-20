import { notFound } from 'next/navigation'
import { carePricingService, type CarePlanCatalogEntry } from '@/lib/services/care-plans'
import { PriceCalculator } from '@/components/yoga/price-calculator'
import { Reveal } from '@/components/yoga/reveal'
import { Eyebrow } from '@/components/yoga/ornaments'
import { CheckCircle } from 'lucide-react'
import Link from 'next/link'
import { auth } from '@/auth'
import type { Metadata } from 'next'
import { PLAN_IMAGES, FALLBACK_CATALOG } from '@/components/yoga/care-plans-section'

// Force dynamic rendering — this page reads from the database on every request.
// Do not statically generate at build time.
export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ slug: string }>
}

async function getSafeCatalog(): Promise<CarePlanCatalogEntry[]> {
  try {
    const catalog = await carePricingService.getCatalog()
    if (catalog && catalog.length > 0) return catalog
    return FALLBACK_CATALOG
  } catch {
    return FALLBACK_CATALOG
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const catalog = await getSafeCatalog()
  const plan = catalog.find((p) => p.slug === slug)
  if (!plan) return {}
  return {
    title: `${plan.name} | Sunshine Eldercare`,
    description: `View ${plan.name} care plan pricing, included services, and available durations.`,
  }
}

export default async function CarePlanDetailPage({ params }: Props) {
  const { slug } = await params
  const session = await auth()
  const isAuthenticated = !!session?.user?.id
  const catalog = await getSafeCatalog()
  const plan = catalog.find((p) => p.slug === slug)

  if (!plan) notFound()

  const singleVariant = plan.variants.find((v) => v.variantType === 'SINGLE')
  const coupleVariant = plan.variants.find((v) => v.variantType === 'COUPLE')

  const services = singleVariant?.services ?? coupleVariant?.services ?? []

  function formatINR(amount: number) {
    return `₹${amount.toLocaleString('en-IN')}`
  }

  return (
    <main className="relative overflow-x-clip min-h-screen pt-24 bg-background">
      <section className="py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal>
            <Link
              href="/membership"
              className="inline-flex items-center gap-2 text-sm font-semibold text-primary/70 hover:text-gold transition-colors mb-8"
            >
              ← Back to all plans
            </Link>
            <Eyebrow>Care Plan Details</Eyebrow>
            <h1 className="mt-3 font-display text-4xl font-bold sm:text-5xl text-primary">{plan.name}</h1>
          </Reveal>

          <div className="mt-10 grid gap-10 lg:grid-cols-2 items-start">
            {/* Pricing Breakdown */}
            <Reveal>
              <div className="space-y-6">
                <div className="relative overflow-hidden rounded-md border-2 border-primary shadow-[4px_4px_0_#162850]">
                  <img
                    src={PLAN_IMAGES[plan.slug] || '/images/care-plan-shield-shine.jpg'}
                    alt={`${plan.name} care plan`}
                    className="aspect-[16/9] w-full object-cover object-top"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-primary/70 via-transparent to-transparent" />
                </div>
                
                <div>
                  <h2 className="font-display text-2xl font-bold text-primary">Monthly Pricing</h2>
                  <p className="text-sm text-foreground/60 mt-1">Authoritative base rates and inclusive taxes.</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {singleVariant && (
                    <div className="rounded-md border-2 border-primary/20 bg-card p-6 shadow-[3px_3px_0_#162850] transition-all duration-200 hover:-translate-y-0.5">
                      <p className="text-xs uppercase tracking-widest text-gold font-bold">Single Elder</p>
                      <p className="mt-3 text-3xl font-bold font-display text-primary">
                        <span className="font-mono tabular-nums">{formatINR(singleVariant.monthlyTotal)}</span>
                        <span className="text-sm font-normal text-foreground/60"> /mo</span>
                      </p>
                      <div className="mt-4 pt-4 border-t border-primary/10 text-xs text-foreground/60 space-y-1 font-mono tabular-nums">
                        <p>Base: {formatINR(singleVariant.monthlyBasePrice)}</p>
                        <p>Inclusive of taxes: {formatINR(singleVariant.monthlyGst)}</p>
                      </div>
                    </div>
                  )}
                  {coupleVariant && (
                    <div className="rounded-md border-2 border-primary/20 bg-card p-6 shadow-[3px_3px_0_#162850] transition-all duration-200 hover:-translate-y-0.5">
                      <p className="text-xs uppercase tracking-widest text-gold font-bold">Elder Couple</p>
                      <p className="mt-3 text-3xl font-bold font-display text-primary">
                        <span className="font-mono tabular-nums">{formatINR(coupleVariant.monthlyTotal)}</span>
                        <span className="text-sm font-normal text-foreground/60"> /mo</span>
                      </p>
                      <div className="mt-4 pt-4 border-t border-primary/10 text-xs text-foreground/60 space-y-1 font-mono tabular-nums">
                        <p>Base: {formatINR(coupleVariant.monthlyBasePrice)}</p>
                        <p>Inclusive of taxes: {formatINR(coupleVariant.monthlyGst)}</p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Duration prices */}
                <div className="pt-4">
                  <h3 className="font-display text-lg font-bold text-primary mb-3">Documented Package Pricing</h3>
                  <div className="overflow-hidden rounded-md border-2 border-primary/20 shadow-[3px_3px_0_#162850] bg-card">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b-2 border-primary/20 bg-primary/5">
                          <th className="px-4 py-3 text-left font-bold text-primary">Duration</th>
                          {singleVariant && <th className="px-4 py-3 text-right font-bold text-primary">Single</th>}
                          {coupleVariant && <th className="px-4 py-3 text-right font-bold text-primary">Couple</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-primary/10">
                        {[3, 6, 12].map((m) => {
                          const sd = singleVariant?.durations.find((d) => d.months === m)
                          const cd = coupleVariant?.durations.find((d) => d.months === m)
                          if (!sd && !cd) return null
                          return (
                            <tr key={m} className="hover:bg-primary/5 transition-colors">
                              <td className="px-4 py-3.5 font-semibold text-primary">
                                {m} Months
                                {(sd?.hasDiscount || cd?.hasDiscount) && (
                                  <span className="ml-2 inline-block rounded-xs bg-gold/15 px-1.5 py-0.5 text-[11px] font-bold text-primary">
                                    {sd?.discountNote ?? cd?.discountNote}
                                  </span>
                                )}
                              </td>
                              {singleVariant && (
                                <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums text-primary">
                                  {sd ? formatINR(sd.documentedTotal) : '—'}
                                </td>
                              )}
                              {coupleVariant && (
                                <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums text-primary">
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

                {/* Included services */}
                <div className="pt-4">
                  <h3 className="font-display text-lg font-bold text-primary mb-3">Included Care Services</h3>
                  <div className="rounded-md border-2 border-primary/20 p-5 bg-card shadow-[3px_3px_0_#162850]">
                    <ul className="space-y-3">
                      {services.map((svc) => (
                        <li key={svc.serviceName} className="flex items-start gap-3 text-sm text-foreground/80">
                          <CheckCircle className="mt-0.5 size-4 shrink-0 text-gold" />
                          <div>
                            <span className="font-semibold text-primary">{svc.serviceName}</span>
                            {svc.serviceNote && (
                              <span className="block text-xs text-foreground/60 mt-0.5">{svc.serviceNote}</span>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </Reveal>

            {/* Price Calculator */}
            <Reveal delay={150}>
              <PriceCalculator plan={plan} isAuthenticated={isAuthenticated} />
            </Reveal>
          </div>
        </div>
      </section>
    </main>
  )
}
