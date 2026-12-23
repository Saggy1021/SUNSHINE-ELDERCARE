import Image from 'next/image'
import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import { Heart, ShieldCheck, MapPin } from 'lucide-react'

export function AboutSunshine() {
  return (
    <section className="relative overflow-hidden py-14 sm:py-28 bg-background">
      <div className="mx-auto max-w-7xl px-4 sm:px-8">
        <Reveal variant="mask" className="text-center">
          <Eyebrow>Our Story &amp; Mission</Eyebrow>
          <h1 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-6xl text-primary">
            SUNSHINE ELDERCARE
          </h1>
          <p className="mx-auto mt-4 sm:mt-5 max-w-2xl font-serif text-base sm:text-lg leading-relaxed text-foreground/80">
            A Kolkata-based eldercare organization dedicated to preserving senior dignity and providing absolute family reassurance.
          </p>
        </Reveal>

        <div className="mt-10 sm:mt-16 grid gap-10 lg:grid-cols-12 lg:gap-16 items-center">
          <Reveal variant="image" className="lg:col-span-6 relative">
            <div className="relative overflow-hidden rounded-sm border-2 border-primary bg-card p-1.5 sm:p-2 shadow-[5px_5px_0_#162850] sm:shadow-[8px_8px_0_#162850]">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xs bg-muted">
                <Image
                  src="/images/about-sunshine.webp"
                  alt="Happy senior with a caregiver"
                  fill
                  sizes="(max-width: 1024px) 100vw, 550px"
                  quality={90}
                  className="object-cover transition-transform duration-700 hover:scale-105"
                />
              </div>
            </div>
          </Reveal>

          <Reveal delay={120} className="lg:col-span-6 space-y-6">
            <h3 className="font-display text-2xl sm:text-3xl font-bold text-primary">
              Structured Support & Service Ecosystem
            </h3>
            <div className="space-y-4 font-serif text-base leading-relaxed text-foreground/85 border-l-2 border-gold/50 pl-4">
              <p>
                We recognize that eldercare goes far beyond basic medical assistance. True social-care orientation requires a comprehensive ecosystem designed around the holistic well-being of seniors.
              </p>
              <p>
                Our structured support system seamlessly integrates core eldercare management, an expansive health and medical support network, and access to trusted caregiver resources. This ecosystem ensures that whether your loved ones require daily wellness check-ins, routine diagnostics, or 24/7 emergency response, they are thoroughly protected.
              </p>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2 pt-2">
              <div className="flex items-start gap-3 rounded-sm border-2 border-primary/30 bg-card p-4 shadow-[3px_3px_0_#162850] transition-all hover:border-primary hover:shadow-[4px_4px_0_#162850] hover:-translate-y-0.5">
                <ShieldCheck className="size-5 text-gold shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-display font-bold text-sm text-primary">Family Reassurance</h4>
                  <p className="mt-0.5 text-xs text-muted-foreground font-serif">Complete transparency and continuous communication.</p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-sm border-2 border-primary/30 bg-card p-4 shadow-[3px_3px_0_#162850] transition-all hover:border-primary hover:shadow-[4px_4px_0_#162850] hover:-translate-y-0.5">
                <Heart className="size-5 text-gold shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-display font-bold text-sm text-primary">Senior Dignity</h4>
                  <p className="mt-0.5 text-xs text-muted-foreground font-serif">Upholding independence and respect at all times.</p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-sm border-2 border-primary/30 bg-card p-4 sm:col-span-2 shadow-[3px_3px_0_#162850] transition-all hover:border-primary hover:shadow-[4px_4px_0_#162850] hover:-translate-y-0.5">
                <MapPin className="size-5 text-gold shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-display font-bold text-sm text-primary">Kolkata-Based</h4>
                  <p className="mt-0.5 text-xs text-muted-foreground font-serif">Proudly serving seniors and families across Kolkata.</p>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
