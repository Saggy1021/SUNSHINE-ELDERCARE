import Image from 'next/image'
import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import { ShieldCheck, Award } from 'lucide-react'

export function ArmyTeam() {
  return (
    <section id="army-team" className="relative overflow-hidden py-24 sm:py-32 bg-background">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:gap-16">
        {/* Story */}
        <Reveal className="lg:col-span-7">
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

          <div className="mt-8 space-y-4">
            <div className="inline-flex items-center gap-2 rounded-sm border-2 border-gold bg-gold/10 px-4 py-2 text-sm font-bold text-primary shadow-[2px_2px_0_#B08A4A]">
              <Award className="size-4 text-gold shrink-0" />
              <span>12+ Years of Experienced Staff</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
              {['Discipline', 'Responsibility', 'Preparedness', 'Accountability', 'Service', 'Respect'].map((value) => (
                <div
                  key={value}
                  className="flex items-center gap-2 rounded-sm border border-border/70 bg-card px-3.5 py-2 text-xs font-semibold text-primary shadow-xs transition-all hover:border-gold hover:shadow-sm"
                >
                  <ShieldCheck className="size-3.5 text-gold shrink-0" />
                  <span className="font-mono uppercase tracking-wider text-[11px]">{value}</span>
                </div>
              ))}
            </div>
          </div>
        </Reveal>

        {/* Image */}
        <Reveal delay={120} className="lg:col-span-5 relative">
          <div className="relative overflow-hidden rounded-sm border-2 border-primary bg-card p-2 shadow-[6px_6px_0_#162850]">
            <div className="absolute top-5 left-5 z-20 flex items-center gap-2 rounded-sm bg-primary px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-ivory border border-gold/40 shadow-md">
              <Award className="size-3.5 text-gold" />
              <span>12+ Years Experienced Staff</span>
            </div>

            <div className="relative aspect-[4/5] w-full overflow-hidden rounded-xs bg-muted">
              <Image
                src="/images/army-team.jpg"
                alt="Retired Army personnel standing together"
                fill
                sizes="(max-width: 1024px) 100vw, 450px"
                className="object-cover object-top transition-transform duration-700 hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-primary/80 via-transparent to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 text-ivory">
                <p className="font-display text-xl font-bold">Committed to Care</p>
                <p className="font-serif text-sm opacity-90 italic">Serving those who nurtured us</p>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
