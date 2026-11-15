import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import { ArrowUpRight } from 'lucide-react'

const medicalServices = [
  { name: 'Nursing Support & Attendant Care', category: 'Clinical & Home Care', note: '12h / 24h certified bedside care' },
  { name: 'Physiotherapy & Mobility Rehab', category: 'Physical Rehabilitation', note: 'Certified geriatric physiotherapists' },
  { name: 'At-Home Diagnostic Sample Collection', category: 'Pathology & Testing', note: 'NABL accredited laboratory partners' },
  { name: 'Specialist Doctor Consultation Network', category: 'Medical Consultation', note: 'Geriatricians, cardiologists & physicians' },
  { name: 'Hospital Networks & Priority Admissions', category: 'Institutional Care', note: 'Tie-ups with leading hospitals across Kolkata' },
  { name: '24/7 Ambulance Dispatch Network', category: 'Emergency Transport', note: 'Rapid critical care transit dispatch' },
]

export function MedicalNetwork() {
  return (
    <section id="medical-network" className="relative overflow-hidden py-24 sm:py-32 bg-primary text-primary-foreground border-y-2 border-gold/40">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-12 border-b border-white/20">
          <div>
            <Eyebrow className="text-gold">Coordinated Healthcare</Eyebrow>
            <h2 className="mt-4 text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-ivory">
              Health & Medical Support <span className="italic font-serif font-normal text-gold">Network</span>
            </h2>
          </div>
          <p className="max-w-xl font-serif text-base text-ivory/80 leading-relaxed">
            Beyond direct eldercare services, Sunshine coordinates a trusted network of certified healthcare specialists across Kolkata for holistic care continuity.
          </p>
        </div>

        {/* Full-Width Typographic Index (Awwwards / Toggl Reference) */}
        <div className="mt-8 divide-y divide-white/15">
          {medicalServices.map((service, index) => {
            return (
              <Reveal key={service.name} delay={index * 50}>
                <div className="group relative flex flex-col md:flex-row md:items-center justify-between py-6 sm:py-8 transition-colors duration-200 hover:bg-white/[0.04] px-4 -mx-4 rounded-xs">
                  <div className="flex items-baseline gap-6 sm:gap-10">
                    <span className="font-mono text-sm sm:text-base font-bold text-gold shrink-0">
                      0{index + 1}
                    </span>
                    <div>
                      <h3 className="font-display text-xl sm:text-3xl font-bold text-ivory tracking-tight group-hover:text-gold transition-colors">
                        {service.name}
                      </h3>
                      <p className="mt-1 font-serif text-sm text-ivory/60 sm:hidden">
                        {service.note}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 md:mt-0 flex items-center justify-between md:justify-end gap-6 sm:gap-10 pl-12 md:pl-0">
                    <div className="hidden sm:block text-right">
                      <span className="font-mono text-xs uppercase tracking-widest text-gold/90 font-bold block">
                        {service.category}
                      </span>
                      <span className="font-serif text-xs text-ivory/70 mt-0.5 block">
                        {service.note}
                      </span>
                    </div>

                    <div className="flex size-10 items-center justify-center rounded-sm border border-gold/40 text-gold transition-all duration-200 group-hover:bg-gold group-hover:text-primary group-hover:translate-x-1 group-hover:-translate-y-1">
                      <ArrowUpRight className="size-5" />
                    </div>
                  </div>

                  {/* Gold Underline Slide on Hover */}
                  <div className="absolute bottom-0 left-0 h-[2px] w-0 bg-gold transition-all duration-300 group-hover:w-full" />
                </div>
              </Reveal>
            )
          })}
        </div>

        <Reveal delay={200} className="mt-12 pt-6 border-t border-white/10 text-center sm:text-left">
          <p className="text-xs font-mono text-ivory/60 tracking-wide">
            * These services are coordinated through our vetted network of registered healthcare partners and service providers throughout Kolkata.
          </p>
        </Reveal>
      </div>
    </section>
  )
}
