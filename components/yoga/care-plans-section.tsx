import Image from 'next/image'
import { Reveal } from '@/components/yoga/reveal'
import { Eyebrow } from '@/components/yoga/ornaments'
import { carePricingService } from '@/lib/services/care-plans'
import { PLAN_IMAGES } from '@/lib/constants/care-plans'
import Link from 'next/link'
import { ArrowRight, Check } from 'lucide-react'

export { PLAN_IMAGES }

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`
}

export async function CarePlansSection({ hideHeader = false }: { hideHeader?: boolean }) {
  const catalog = await carePricingService.getCatalog()

  return (
    <section
      id="retreats"
      className={`relative bg-background ${
        hideHeader ? 'py-12 sm:py-20' : 'py-16 sm:py-28 lg:py-32 border-t border-border/40'
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-8">
        {!hideHeader && (
          <Reveal variant="mask" className="text-center">
            <Eyebrow>Join the Sunshine Family</Eyebrow>
            <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
              Membership Plans
            </h2>
            <p className="mx-auto mt-4 sm:mt-5 max-w-2xl text-pretty font-serif text-base sm:text-lg text-foreground/80">
              Choose a plan that best fits the needs of your loved ones. All plans are designed with flexibility and total peace of mind at their core.
            </p>
            <p className="mt-2 text-xs text-muted-foreground font-mono">
              * All prices are inclusive of applicable taxes.
            </p>
          </Reveal>
        )}

        <div className={`${hideHeader ? 'mt-2' : 'mt-12 sm:mt-16'} grid gap-7 sm:gap-8 md:grid-cols-3 items-stretch`}>
          {catalog.map((plan, i) => {
            const singleVariant = plan.variants.find((v) => v.variantType === 'SINGLE')
            const image = PLAN_IMAGES[plan.slug] || '/images/care-plan-shield-shine.webp'
            const monthlyDisplay = singleVariant
              ? `${formatINR(singleVariant.monthlyTotal)} / mo`
              : 'View plans'
            const isFeatured = i === 1
            const cardVariant = i === 0 ? 'slide-left' : i === 2 ? 'slide-right' : 'scale'
            const cardDelay = i === 1 ? 60 : i === 0 ? 150 : 210

            return (
              <Reveal key={plan.slug} delay={cardDelay} variant={cardVariant} className="flex">
                <article
                  data-featured={isFeatured ? 'true' : 'false'}
                  className={`group editorial-card membership-tier-card relative flex w-full flex-col overflow-hidden rounded-sm border-2 bg-card ${
                    isFeatured
                      ? 'border-primary shadow-[5px_5px_0_#162850] sm:shadow-[8px_8px_0_#162850] md:-translate-y-2 hover:shadow-[10px_10px_0_#162850]'
                      : 'border-primary/40 shadow-[4px_4px_0_#162850] hover:border-primary hover:shadow-[7px_7px_0_#162850]'
                  }`}
                >
                  {isFeatured && (
                    <div className="bg-primary text-gold py-2 px-4 text-center font-mono text-xs font-bold uppercase tracking-widest border-b-2 border-gold/40 flex items-center justify-center gap-2">
                      <span className="size-2 rounded-full bg-gold" />
                      <span>Most Selected Plan</span>
                    </div>
                  )}

                  {/* Balanced portrait frame on desktop, 4:3 compact editorial crop on mobile */}
                  <div className="relative aspect-[4/3] sm:aspect-[3/4] w-full overflow-hidden bg-muted">
                    <Image
                      src={image}
                      alt={`${plan.name} care plan`}
                      fill
                      priority
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 420px"
                      quality={90}
                      className="object-cover object-center transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105 membership-card-image"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-primary/95 via-primary/30 to-transparent" />

                    {/* Glass Dark Server Price Tag */}
                    <div className="absolute right-3 top-3 sm:right-3.5 sm:top-3.5 glass-dark rounded-sm border border-gold/50 px-3 py-1.5 shadow-[2px_2px_0_#0F1D38] transition-transform duration-300 group-hover:scale-[1.03]">
                      <span className="font-mono text-xs sm:text-sm font-bold text-gold tabular-nums">
                        {monthlyDisplay}
                      </span>
                    </div>

                    {/* Glass Dark Card Info Overlay */}
                    <div className="membership-tier-overlay absolute inset-x-3 bottom-3 glass-dark rounded-sm border border-gold/30 p-3.5 sm:p-4 text-ivory">
                      <p className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.2em] text-gold font-bold">
                        {singleVariant ? 'Single & Couple Plans' : 'Care Package'}
                      </p>
                      <h3 className="font-display text-xl sm:text-2xl font-bold leading-tight mt-1 text-ivory">
                        {plan.name}
                      </h3>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5 sm:p-6 bg-card">
                    {singleVariant && singleVariant.services.length > 0 && (
                      <ul className="space-y-2.5 mb-6">
                        {singleVariant.services.slice(0, 4).map((s, svcIdx) => (
                          <li
                            key={s.serviceName}
                            style={{ transitionDelay: `${svcIdx * 35}ms` }}
                            className="membership-feature-item flex items-start gap-2.5 text-xs sm:text-sm font-serif text-foreground/85 leading-snug"
                          >
                            <Check className="size-4 shrink-0 text-gold mt-0.5" />
                            <span>{s.serviceName}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="pt-4 border-t-2 border-border/60">
                      <Link
                        href={`/membership/${plan.slug}`}
                        prefetch={true}
                        className={`cta-sheen inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-sm text-sm font-semibold transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] ${
                          isFeatured
                            ? 'bg-primary text-primary-foreground shadow-[3px_3px_0_#B08A4A] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0_#B08A4A]'
                            : 'border-2 border-primary bg-card text-primary shadow-[2px_2px_0_#162850] hover:bg-primary hover:text-primary-foreground hover:shadow-none'
                        }`}
                      >
                        <span>View Plan Details</span>
                        <ArrowRight className="size-4 text-gold transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-1" />
                      </Link>
                    </div>
                  </div>
                </article>
              </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}
