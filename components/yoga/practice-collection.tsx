import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import Link from 'next/link'
import { ArrowRight, PhoneCall, Stethoscope, UserCheck, ShieldAlert, HeartHandshake } from 'lucide-react'

const coreServices = [
  {
    name: 'Comprehensive Care',
    desc: 'Holistic care management tailored to your specific requirements and health conditions.',
    icon: HeartHandshake,
  },
  {
    name: 'Daily Wellness Calls',
    desc: 'Regular check-ins to monitor health, mood, and provide daily reassurance.',
    icon: PhoneCall,
  },
  {
    name: 'Monthly Senior Staff Visit',
    desc: 'In-person visits by our experienced senior staff to ensure care quality and well-being.',
    icon: UserCheck,
  },
  {
    name: 'Outdoor Visits',
    desc: 'Accompanied outdoor visits according to plan, assisting with essential errands or social outings.',
    icon: Stethoscope,
  },
  {
    name: '24/7 Emergency Assistance',
    desc: 'Immediate round-the-clock support when you need it most.',
    icon: ShieldAlert,
  },
]

export function PracticeCollection({ hideCta = false }: { hideCta?: boolean }) {
  const featured = coreServices.slice(0, 2)
  const secondary = coreServices.slice(2)

  return (
    <section className="relative overflow-hidden py-24 sm:py-32 bg-background">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="text-center">
          <Eyebrow>Core Offerings</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
            Core Eldercare Services
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-pretty font-serif text-lg text-foreground/80">
            Our fundamental services provided directly by Sunshine Eldercare to guarantee continuous support, engagement, and safety.
          </p>
        </Reveal>

        {/* Varied Asymmetric Layout */}
        <div className="mt-16 space-y-6">
          {/* Top Row: 2 Wide Featured Tiles */}
          <div className="grid gap-6 md:grid-cols-2">
            {featured.map((service, index) => {
              const Icon = service.icon
              return (
                <Reveal key={service.name} delay={index * 100}>
                  <div className="group relative flex h-full flex-col sm:flex-row sm:items-center gap-6 rounded-sm border-2 border-primary bg-card p-7 shadow-[4px_4px_0_#162850] transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_#162850]">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-sm bg-primary text-gold border border-gold/40 shadow-xs">
                      <Icon className="h-8 w-8" />
                    </div>
                    <div>
                      <span className="font-mono text-xs uppercase tracking-wider text-gold font-bold">Featured Program</span>
                      <h3 className="font-display text-2xl font-bold text-primary mt-1">{service.name}</h3>
                      <p className="mt-2 font-serif text-base text-foreground/80 leading-relaxed">
                        {service.desc}
                      </p>
                    </div>
                  </div>
                </Reveal>
              )
            })}
          </div>

          {/* Bottom Row: 3 Compact Structured Cards */}
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {secondary.map((service, index) => {
              const Icon = service.icon
              return (
                <Reveal key={service.name} delay={(index + 2) * 100}>
                  <div className="group relative flex h-full flex-col rounded-sm border-2 border-border/70 bg-card p-6 shadow-xs transition-all duration-300 hover:border-primary hover:shadow-md hover:-translate-y-1">
                    <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-sm bg-primary/10 text-primary border border-primary/20">
                      <Icon className="h-6 w-6 text-primary" />
                    </div>
                    <h3 className="font-display text-lg font-bold text-primary">{service.name}</h3>
                    <p className="mt-2 flex-grow font-serif text-sm text-foreground/75 leading-relaxed">
                      {service.desc}
                    </p>
                  </div>
                </Reveal>
              )
            })}
          </div>
        </div>

        {!hideCta && (
          <Reveal className="mt-14 text-center">
            <Link
              href="/services"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-sm border-2 border-primary bg-card px-8 py-3.5 text-sm font-semibold text-primary shadow-[3px_3px_0_#162850] transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none active:scale-[0.98]"
            >
              <span>Explore All Services</span>
              <ArrowRight className="h-4 w-4 text-gold" />
            </Link>
          </Reveal>
        )}
      </div>
    </section>
  )
}
