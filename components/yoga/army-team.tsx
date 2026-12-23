import Image from 'next/image'
import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import { ShieldCheck, Award } from 'lucide-react'

export function ArmyTeam() {
  return (
    <section id="army-team" className="relative overflow-hidden py-24 sm:py-32 bg-background border-b border-border/40">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
          {/* Story */}
          <Reveal variant="mask" className="lg:col-span-6">
            <Eyebrow>A Team Built on Service</Eyebrow>
            <h2 className="mt-4 text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
              Unwavering Discipline & Responsibility
            </h2>
            
            <div className="mt-6 border-l-4 border-gold pl-6 space-y-4 font-serif text-lg leading-relaxed text-foreground/85">
              <p className="font-semibold text-primary font-sans text-base sm:text-lg">
                All employees of Sunshine Eldercare, regardless of their position or role, are retired Army personnel.
              </p>
              <p>
                We bring the core values of our military service into the field of eldercare. Discipline, responsibility, preparedness, and accountability are not just words to us—they are the principles by which we operate every day.
              </p>
              <p className="text-base text-foreground/75">
                Our team is trained to handle critical situations with calmness and efficiency, ensuring that your loved ones receive the highest standard of respectful and dedicated service.
              </p>
            </div>

            {/* Typographic list */}
            <div className="mt-8 pt-6 border-t border-border/60">
              <p className="text-xs font-mono uppercase tracking-widest text-primary/70 font-bold mb-3">
                Core Military Directives in Eldercare
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {['Discipline', 'Responsibility', 'Preparedness', 'Accountability', 'Service', 'Respect'].map((value) => (
                  <div
                    key={value}
                    className="editorial-card flex items-center gap-2 rounded-xs border-2 border-primary/20 bg-card px-3.5 py-2 text-xs font-bold text-primary shadow-xs hover:border-gold"
                  >
                    <ShieldCheck className="size-3.5 text-gold shrink-0" />
                    <span className="font-mono uppercase tracking-wider text-[11px]">{value}</span>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>

          {/* Photo Stage with Well-Framed Veteran Team & Unclipped 12+ Badge */}
          <div className="lg:col-span-6 relative pb-4 sm:pb-10">
            <Reveal delay={100} variant="up">
              <div className="relative mx-auto max-w-[540px] sm:pr-4">
                {/* Photo Frame */}
                <div className="relative aspect-[5/4] sm:aspect-square w-full overflow-hidden rounded-md border-2 border-primary bg-card p-1 shadow-[6px_6px_0_#162850] sm:shadow-[8px_8px_0_#162850]">
                  <div className="relative h-full w-full overflow-hidden rounded-xs">
                    <Image
                      src="/images/army-team.webp"
                      alt="Retired Army personnel standing together"
                      fill
                      sizes="(max-width: 1024px) 100vw, 540px"
                      quality={90}
                      className="object-cover object-[center_45%]"
                    />
                    {/* Subtle bottom scrim */}
                    <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#162850]/80 via-[#162850]/30 to-transparent pointer-events-none" />

                    {/* Glass Chips over top-left sky */}
                    <div className="absolute top-3.5 left-3.5 sm:top-4 sm:left-4 z-20 flex flex-wrap gap-2 max-w-[260px]">
                      <span className="bg-[#162850]/85 border border-white/25 px-3 py-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-ivory shadow-md rounded-sm">
                        Retired Army Personnel
                      </span>
                      <span className="bg-[#162850]/85 border border-gold/45 px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-gold shadow-md rounded-sm">
                        100% Veteran Staff
                      </span>
                    </div>

                    {/* Bottom stat card positioned cleanly to avoid colliding with the 12+ badge */}
                    <div className="absolute bottom-3.5 left-3.5 right-3.5 sm:bottom-4 sm:left-4 sm:right-48 z-20 bg-[#162850]/88 border border-white/25 px-4 py-3 shadow-xl rounded-sm flex items-center justify-between gap-3">
                      <div>
                        <p className="font-display text-sm font-bold text-ivory">Committed to Care</p>
                        <p className="font-serif text-xs text-ivory/80 italic">Serving those who nurtured us</p>
                      </div>
                      <Award className="size-4 text-gold shrink-0 sm:hidden" />
                    </div>
                  </div>
                </div>

                {/* Unclipped 12+ Years of Service Figure */}
                <div className="mt-4 flex justify-end sm:mt-0 sm:block sm:absolute sm:-bottom-8 sm:right-0 z-30 select-none">
                  <div className="rounded-sm border-2 border-primary bg-card px-4 py-2.5 shadow-[4px_4px_0_#B08A4A] text-right">
                    <span className="font-display font-extrabold text-5xl sm:text-7xl lg:text-8xl text-primary tracking-tight leading-none block">
                      12+
                    </span>
                    <span className="mt-1 block font-mono text-[10px] sm:text-xs uppercase tracking-widest text-primary font-bold">
                      Years of Service
                    </span>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  )
}
