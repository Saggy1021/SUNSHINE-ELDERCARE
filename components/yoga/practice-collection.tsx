import Image from 'next/image'
import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import Link from 'next/link'
import { ArrowRight, PhoneCall, Stethoscope, UserCheck, ShieldAlert, HeartHandshake } from 'lucide-react'

const coreServices = [
  {
    name: 'Comprehensive Care',
    desc: 'Holistic care management tailored to your specific requirements and health conditions.',
    icon: HeartHandshake,
    image: '/images/compassionate-care-over-tea.webp',
  },
  {
    name: 'Daily Wellness Calls',
    desc: 'Regular check-ins to monitor health, mood, and provide daily reassurance.',
    icon: PhoneCall,
    image: '/images/morning-messages-window.webp',
  },
  {
    name: 'Monthly Senior Staff Visit',
    desc: 'In-person visits by our experienced senior staff to ensure care quality and well-being.',
    icon: UserCheck,
    image: '/images/warm-apartment-arrival.webp',
  },
  {
    name: 'Outdoor Visits',
    desc: 'Accompanied outdoor visits according to plan, assisting with essential errands or social outings.',
    icon: Stethoscope,
    image: '/images/morning-walk-companions.webp',
  },
  {
    name: '24/7 Emergency Assistance',
    desc: 'Immediate round-the-clock support when you need it most.',
    icon: ShieldAlert,
    image: '/images/reassuring-bedside-pendant.webp',
  },
]

export function PracticeCollection({ hideCta = false }: { hideCta?: boolean }) {
  const mainFeatured = coreServices[0]
  const secondaryServices = coreServices.slice(1)

  return (
    <section className="relative overflow-hidden py-16 sm:py-28 lg:py-32 bg-background border-b border-border/40">
      <div className="mx-auto max-w-7xl px-4 sm:px-8">
        <Reveal variant="mask" className="text-center">
          <Eyebrow>Core Offerings</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
            Core Eldercare Services
          </h2>
          <p className="mx-auto mt-4 sm:mt-5 max-w-2xl text-pretty font-serif text-base sm:text-lg text-foreground/80">
            Our fundamental services provided directly by Sunshine Eldercare to guarantee continuous support, engagement, and safety.
          </p>
        </Reveal>

        {/* Dynamic Bento Grid Layout */}
        <div className="mt-10 sm:mt-16 grid grid-cols-1 md:grid-cols-12 gap-5 sm:gap-6 items-stretch">
          {/* Main Large Bento Hero Tile (span 12 on mobile, 7 on desktop) */}
          <Reveal variant="image" className="md:col-span-7 h-full">
            <div className="group editorial-card relative h-full min-h-[340px] sm:min-h-[400px] md:min-h-[460px] overflow-hidden rounded-md border-2 border-primary bg-primary p-1 shadow-[4px_4px_0_#162850] sm:shadow-[6px_6px_0_#162850] hover:shadow-[8px_8px_0_#162850]">
              <div className="relative h-full w-full overflow-hidden rounded-xs">
                <Image
                  src={mainFeatured.image}
                  alt={mainFeatured.name}
                  fill
                  sizes="(max-width: 768px) 100vw, 60vw"
                  quality={90}
                  className="object-cover object-center transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]"
                />
                {/* Dark scrim to protect text */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#162850]/90 via-[#162850]/40 to-transparent pointer-events-none" />

                {/* Floating Glass Caption Panel */}
                <div className="absolute bottom-3 left-3 right-3 sm:bottom-5 sm:left-5 sm:right-5 z-20 glass-dark border border-white/25 p-4 sm:p-6 shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-0.5">
                  <div className="flex items-center gap-2 mb-1.5 sm:mb-2">
                    <span className="inline-flex size-2 rounded-full bg-gold" />
                    <span className="font-mono text-[11px] sm:text-xs uppercase tracking-widest text-gold font-bold">
                      Flagship Eldercare
                    </span>
                  </div>
                  <h3 className="font-display text-xl sm:text-3xl font-bold text-ivory">
                    {mainFeatured.name}
                  </h3>
                  <p className="mt-1.5 sm:mt-2 font-serif text-sm sm:text-base text-ivory/85 leading-relaxed max-w-xl">
                    {mainFeatured.desc}
                  </p>
                </div>
              </div>
            </div>
          </Reveal>

          {/* Right Column Stack (span 12 on mobile, 5 on desktop) */}
          <div className="md:col-span-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 gap-6">
            {secondaryServices.slice(0, 2).map((service, index) => {
              const Icon = service.icon
              return (
                <Reveal key={service.name} delay={index * 90} variant="scale" className="h-full">
                  <div className="group editorial-card relative h-full min-h-[200px] overflow-hidden rounded-md border-2 border-primary/20 bg-card p-1 shadow-[4px_4px_0_#162850] hover:border-primary hover:shadow-[6px_6px_0_#162850]">
                    <div className="relative h-full w-full overflow-hidden rounded-xs p-5 flex flex-col justify-between">
                      <Image
                        src={service.image}
                        alt={service.name}
                        fill
                        sizes="(max-width: 768px) 100vw, 40vw"
                        quality={90}
                        className="object-cover object-center opacity-25 transition-transform duration-700 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-card via-card/90 to-transparent pointer-events-none" />

                      <div className="relative z-10">
                        <div className="flex items-center justify-between">
                          <div className="flex size-10 items-center justify-center rounded-sm bg-primary text-gold border border-gold/40 shadow-xs">
                            <Icon className="size-5" />
                          </div>
                          <span className="font-mono text-xs uppercase tracking-wider text-gold font-bold">
                            Direct Support
                          </span>
                        </div>
                        <h3 className="mt-4 font-display text-xl font-bold text-primary">
                          {service.name}
                        </h3>
                        <p className="mt-2 font-serif text-sm text-foreground/85 leading-relaxed">
                          {service.desc}
                        </p>
                      </div>
                    </div>
                  </div>
                </Reveal>
              )
            })}
          </div>

          {/* Bottom Bento Row: 2 Balanced Cards (Outdoor Visits & 24/7 Emergency) */}
          {secondaryServices.slice(2).map((service, index) => {
            const Icon = service.icon
            return (
              <Reveal key={service.name} delay={(index + 2) * 90} variant="scale" className="md:col-span-6 h-full">
                <div className="group editorial-card relative h-full min-h-[220px] overflow-hidden rounded-md border-2 border-primary/20 bg-card p-1 shadow-[4px_4px_0_#162850] hover:border-primary hover:shadow-[6px_6px_0_#162850]">
                  <div className="relative h-full w-full overflow-hidden rounded-xs p-6 flex flex-col justify-between">
                    <Image
                      src={service.image}
                      alt={service.name}
                      fill
                      sizes="(max-width: 768px) 100vw, 50vw"
                      quality={90}
                      className="object-cover object-center opacity-20 transition-transform duration-700 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-card via-card/95 to-transparent pointer-events-none" />

                    <div className="relative z-10">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex size-11 items-center justify-center rounded-sm bg-primary text-gold border border-gold/40 shadow-xs">
                          <Icon className="size-5" />
                        </div>
                        <span className="font-mono text-xs uppercase tracking-wider text-primary font-bold">
                          Core Service
                        </span>
                      </div>
                      <h3 className="font-display text-xl font-bold text-primary">
                        {service.name}
                      </h3>
                      <p className="mt-2 font-serif text-sm text-foreground/85 leading-relaxed max-w-lg">
                        {service.desc}
                      </p>
                    </div>
                  </div>
                </div>
              </Reveal>
            )
          })}
        </div>

        {!hideCta && (
          <Reveal className="mt-14 text-center">
            <Link
              href="/services"
              className="group brutal-btn inline-flex min-h-[48px] items-center gap-2 rounded-sm border-2 border-primary bg-card px-8 py-3.5 text-sm font-semibold text-primary active:scale-[0.98]"
            >
              <span>Explore All Services</span>
              <ArrowRight className="h-4 w-4 text-gold transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-1" />
            </Link>
          </Reveal>
        )}
      </div>
    </section>
  )
}
