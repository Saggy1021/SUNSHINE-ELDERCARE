import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import { ArrowUpRight } from 'lucide-react'

const medicalServices = [
  { name: 'Nursing' },
  { name: 'Physiotherapy' },
  { name: 'Diagnostic Services' },
  { name: 'Doctor Networks' },
  { name: 'Hospital Networks' },
  { name: 'Ambulance Services' },
]

export function MedicalNetwork() {
  return (
    <section id="medical-network" className="relative overflow-hidden py-24 sm:py-32 bg-primary text-primary-foreground border-y-2 border-gold/40">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-12 border-b border-white/20">
          <Reveal variant="mask">
            <Eyebrow className="text-gold">Coordinated Healthcare</Eyebrow>
            <h2 className="mt-4 text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-ivory">
              Health &amp; Medical Support <span className="italic font-serif font-normal text-gold">Network</span>
            </h2>
          </Reveal>
          <Reveal delay={100}>
            <p className="max-w-xl font-serif text-base text-ivory/80 leading-relaxed">
              Beyond our direct eldercare services, Sunshine coordinates a comprehensive ecosystem of health and medical support partners to ensure complete care for your loved ones.
            </p>
          </Reveal>
        </div>

        {/* Full-Width Typographic Index with Decorative Numerals */}
        <div className="mt-8 divide-y divide-white/15">
          {medicalServices.map((service, index) => {
            return (
              <Reveal key={service.name} delay={index * 55}>
                <div className="group relative flex items-center justify-between py-6 sm:py-8 transition-colors duration-200 hover:bg-white/[0.04] px-4 -mx-4 rounded-xs">
                  <div className="flex items-baseline gap-6 sm:gap-10 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-1.5">
                    <span className="font-mono text-sm sm:text-base font-bold text-gold shrink-0">
                      0{index + 1}
                    </span>
                    <h3 className="font-display text-xl sm:text-3xl font-bold text-ivory tracking-tight group-hover:text-gold transition-colors">
                      {service.name}
                    </h3>
                  </div>

                  <div className="flex items-center gap-6 sm:gap-10">
                    <div className="flex size-10 items-center justify-center rounded-sm border border-gold/40 text-gold transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:bg-gold group-hover:text-primary group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                      <ArrowUpRight className="size-5 transition-transform duration-300 group-hover:rotate-12" />
                    </div>
                  </div>

                  {/* Gold Underline Slide on Hover */}
                  <div className="absolute bottom-0 left-0 h-[2px] w-0 bg-gold transition-all duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:w-full" />
                </div>
              </Reveal>
            )
          })}
        </div>

        <Reveal delay={200} className="mt-12 pt-6 border-t border-white/10 text-center sm:text-left">
          <p className="text-xs font-mono text-ivory/60 tracking-wide">
            * These services are coordinated through our trusted network of healthcare partners and service providers.
          </p>
        </Reveal>
      </div>
    </section>
  )
}
