import Image from 'next/image'
import { Reveal } from '@/components/yoga/reveal'
import { Eyebrow } from '@/components/yoga/ornaments'
import { carePricingService } from '@/lib/services/care-plans'
import Link from 'next/link'
import { ArrowRight, Check } from 'lucide-react'

// Plan card images — maintained in order matching DB sortOrder
export const PLAN_IMAGES: Record<string, string> = {
  'shield-shine': '/images/care-plan-shield-shine.jpg',
  'semi-shield-shine': '/images/care-plan-semi-shield-shine.jpg',
  'life-line-care': '/images/care-plan-life-line-care.jpg',
}

function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`
}

export async function CarePlansSection() {
  const catalog = await carePricingService.getCatalog()

  return (
    <section id="plans" className="relative py-24 sm:py-32 bg-background">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="text-center">
          <Eyebrow>Join the Sunshine Family</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
            Membership Plans
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-pretty font-serif text-lg text-foreground/80">
            Choose a plan that best fits the needs of your loved ones. All plans are designed with flexibility and total peace of mind at their core.
          </p>
          <p className="mt-2 text-xs text-muted-foreground font-mono">
            * All prices are inclusive of applicable taxes.
          </p>
        </Reveal>

        <div className="mt-16 grid gap-8 md:grid-cols-3 items-stretch">
          {catalog.map((plan, i) => {
            const singleVariant = plan.variants.find((v) => v.variantType === 'SINGLE')
            const image = PLAN_IMAGES[plan.slug] || '/images/care-plan-shield-shine.jpg'
            const monthlyDisplay = singleVariant
              ? `${formatINR(singleVariant.monthlyTotal)} / mo`
              : 'View plans'
            const isFeatured = i === 1 // Center plan highlight

            return (
              <Reveal key={plan.slug} delay={i * 110} className="flex">
                <article
                  className={`group relative flex w-full flex-col overflow-hidden rounded-sm border-2 bg-card transition-all duration-300 card-roll-in ${
                    isFeatured
                      ? 'border-primary shadow-[8px_8px_0_#162850] -translate-y-2'
                      : 'border-primary/40 shadow-[4px_4px_0_#162850] hover:border-primary hover:shadow-[6px_6px_0_#162850] hover:-translate-y-1'
                  }`}
                >
                  {isFeatured && (
                    <div className="bg-primary text-gold py-2 px-4 text-center font-mono text-xs font-bold uppercase tracking-widest border-b-2 border-gold/40 flex items-center justify-center gap-2">
                      <span className="size-2 rounded-full bg-gold" />
                      <span>Most Selected Plan</span>
                    </div>
                  )}

                  {/* 3:4 Tall Portrait Frame with Atmospheric Imagery */}
                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-muted">
                    <Image
                      src={image}
                      alt={`${plan.name} care plan`}
                      fill
                      priority={i === 0}
                      sizes="(max-width: 768px) 100vw, 380px"
                      className="object-cover object-center transition-transform duration-700 group-hover:scale-105 membership-card-image"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-primary/95 via-primary/30 to-transparent" />
                    
                    {/* Glass Dark Server Price Tag */}
                    <div className="absolute right-3.5 top-3.5 glass-dark rounded-sm border border-gold/50 px-3 py-1.5 shadow-[2px_2px_0_#0F1D38]">
                      <span className="font-mono text-xs sm:text-sm font-bold text-gold">
                        {monthlyDisplay}
                      </span>
                    </div>

                    {/* Glass Dark Card Info Overlay */}
                    <div className="absolute inset-x-3 bottom-3 glass-dark rounded-sm border border-gold/30 p-4 text-ivory">
                      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-gold font-bold">
                        {singleVariant ? 'Single & Couple Plans' : 'Care Package'}
                      </p>
                      <h3 className="font-display text-2xl font-bold leading-tight mt-1 text-ivory">
                        {plan.name}
                      </h3>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-6 bg-card">
                    {singleVariant && singleVariant.services.length > 0 && (
                      <ul className="space-y-2.5 mb-6">
                        {singleVariant.services.slice(0, 4).map((s) => (
                          <li key={s.serviceName} className="flex items-start gap-2.5 text-xs sm:text-sm font-serif text-foreground/85 leading-snug">
                            <Check className="size-4 shrink-0 text-gold mt-0.5" />
                            <span>{s.serviceName}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="pt-4 border-t-2 border-border/60">
                      <Link
                        href={`/membership/${plan.slug}`}
                        className={`inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-sm text-sm font-semibold transition-all ${
                          isFeatured
                            ? 'bg-primary text-primary-foreground shadow-[3px_3px_0_#B08A4A] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none'
                            : 'border-2 border-primary bg-card text-primary shadow-[2px_2px_0_#162850] hover:bg-primary hover:text-primary-foreground hover:shadow-none'
                        }`}
                      >
                        <span>View Plan Details</span>
                        <ArrowRight className="size-4 text-gold transition-transform group-hover:translate-x-1" />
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
