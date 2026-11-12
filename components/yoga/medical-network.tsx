import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import { HeartPulse, Stethoscope, Activity, Crosshair, Building2, Car } from 'lucide-react'

const medicalServices = [
  { name: 'Nursing', icon: HeartPulse },
  { name: 'Physiotherapy', icon: Activity },
  { name: 'Diagnostic Services', icon: Crosshair },
  { name: 'Doctor Networks', icon: Stethoscope },
  { name: 'Hospital Networks', icon: Building2 },
  { name: 'Ambulance Services', icon: Car },
]

export function MedicalNetwork() {
  return (
    <section id="medical-network" className="relative overflow-hidden py-20 sm:py-28 bg-mist/25 border-y border-border/40">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-10 border-b border-border/60">
          <div>
            <Eyebrow>Coordinated Healthcare</Eyebrow>
            <h2 className="mt-4 text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
              Health & Medical Support Network
            </h2>
          </div>
          <p className="max-w-xl font-serif text-base text-foreground/85 leading-relaxed">
            Beyond direct eldercare services, Sunshine coordinates a trusted network of certified healthcare specialists across Kolkata for holistic care continuity.
          </p>
        </div>

        {/* Compact Scannable Directory Index */}
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {medicalServices.map((service, index) => {
            const Icon = service.icon
            return (
              <Reveal key={service.name} delay={index * 60}>
                <div className="flex items-center gap-4 rounded-sm border-2 border-border/80 bg-card p-5 shadow-xs transition-all duration-200 hover:border-primary hover:shadow-[3px_3px_0_#162850] hover:-translate-x-0.5 hover:-translate-y-0.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-primary border border-primary/20">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-bold text-primary truncate">
                        {service.name}
                      </h3>
                      <span className="font-mono text-[11px] text-gold font-bold">
                        0{index + 1}
                      </span>
                    </div>
                    <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground mt-0.5">
                      Coordinated Network
                    </p>
                  </div>
                </div>
              </Reveal>
            )
          })}
        </div>
        
        <Reveal delay={200} className="mt-8 text-center sm:text-left">
          <p className="text-xs font-mono text-muted-foreground tracking-wide">
            * These services are coordinated through our vetted network of registered healthcare partners and service providers.
          </p>
        </Reveal>
      </div>
    </section>
  )
}
