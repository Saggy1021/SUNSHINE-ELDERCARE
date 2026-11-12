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

        <div className="mt-16 grid gap-8 md:grid-cols-3">
          {catalog.map((plan, i) => {
            const singleVariant = plan.variants.find((v) => v.variantType === 'SINGLE')
            const image = PLAN_IMAGES[plan.slug] || '/images/care-plan-shield-shine.jpg'
            const monthlyDisplay = singleVariant
              ? `${formatINR(singleVariant.monthlyTotal)} / mo`
              : 'View plans'
            const isFeatured = i === 1 // Center plan highlight

            return (
              <Reveal key={plan.slug} delay={i * 110}>
                <article
                  className={`group relative flex h-full flex-col overflow-hidden rounded-sm border-2 bg-card transition-all duration-300 ${
                    isFeatured
                      ? 'border-primary shadow-[6px_6px_0_#162850] -translate-y-2'
                      : 'border-border/80 shadow-xs hover:border-primary hover:shadow-[4px_4px_0_#162850] hover:-translate-y-1'
                  }`}
                >
                  {isFeatured && (
                    <div className="bg-primary text-gold py-1.5 px-4 text-center font-mono text-xs font-bold uppercase tracking-wider border-b border-gold/40">
                      Most Selected Plan
                    </div>
                  )}

                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
                    <Image
                      src={image}
                      alt={`${plan.name} care plan`}
                      fill
                      sizes="(max-width: 768px) 100vw, 380px"
                      className="object-cover object-top transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-primary/90 via-primary/20 to-transparent" />
                    
                    <span className="absolute right-3.5 top-3.5 rounded-xs bg-gold px-2.5 py-1 font-mono text-xs font-bold text-primary shadow-xs">
                      {monthlyDisplay}
                    </span>

                    <div className="absolute inset-x-0 bottom-0 p-5 text-ivory">
                      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-gold font-bold">
                        {singleVariant ? 'Single & Couple Plans' : 'Care Package'}
                      </p>
                      <h3 className="font-display text-2xl font-bold leading-tight">
                        {plan.name}
                      </h3>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-6">
                    {singleVariant && singleVariant.services.length > 0 && (
                      <ul className="space-y-2 mb-6">
                        {singleVariant.services.slice(0, 4).map((s) => (
                          <li key={s.serviceName} className="flex items-start gap-2.5 text-xs font-serif text-foreground/80 leading-snug">
                            <Check className="size-4 shrink-0 text-gold mt-0.5" />
                            <span>{s.serviceName}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="pt-4 border-t border-border/50">
                      <Link
                        href={`/membership/${plan.slug}`}
                        className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-sm text-sm font-semibold transition-all ${
                          isFeatured
                            ? 'bg-primary text-primary-foreground shadow-[3px_3px_0_#B08A4A] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none'
                            : 'border-2 border-primary bg-card text-primary hover:bg-primary/5'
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
