import { Reveal } from './reveal'
import { Eyebrow, Mandala } from './ornaments'
import { CheckCircle2 } from 'lucide-react'

const approachSteps = [
  {
    step: '01',
    title: 'Understanding Your Needs',
    desc: "Understand the senior's needs, daily routine, family expectations and support requirements.",
  },
  {
    step: '02',
    title: 'Personalised Care Planning',
    desc: 'Determine the appropriate Sunshine services and care resources.',
  },
  {
    step: '03',
    title: 'Coordinated Care',
    desc: 'Coordinate appropriate health, medical, caregiver and eldercare services.',
  },
  {
    step: '04',
    title: 'Continuous Support',
    desc: 'Provide wellness calls, scheduled visits, senior staff support and ongoing family communication.',
  },
  {
    step: '05',
    title: 'Emergency Assistance',
    desc: "Provide 24/7 emergency assistance with the confirmed target response of reaching the member's location within 30 minutes.",
  },
]

export function Essence() {
  return (
    <section id="approach" className="relative overflow-hidden bg-mist/20 py-24 sm:py-32 border-b border-border/40">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="text-center">
          <Eyebrow>How We Care</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
            Our Approach
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-pretty font-serif text-lg text-foreground/80">
            A structured, dependable framework designed to bring total peace of mind to seniors and their families.
          </p>
        </Reveal>

        <div className="mx-auto mt-16 max-w-4xl">
          <div className="relative border-l-2 border-gold/40 pl-6 sm:pl-10 space-y-8 ml-2 sm:ml-4">
            {approachSteps.map((item, index) => (
              <Reveal
                key={item.step}
                delay={index * 90}
                className="group relative rounded-sm border-2 border-border/70 bg-card p-6 shadow-xs transition-all duration-300 hover:border-primary hover:shadow-[4px_4px_0_#162850] hover:-translate-x-0.5 hover:-translate-y-0.5"
              >
                {/* Step badge pinned to timeline */}
                <div className="absolute -left-[35px] sm:-left-[51px] top-6 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-sm bg-primary text-gold font-mono font-bold text-xs sm:text-sm border border-gold/50 shadow-sm">
                  {item.step}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 border-b border-border/40 pb-3">
                  <h3 className="font-display text-xl font-bold text-primary group-hover:text-primary transition-colors">
                    {item.title}
                  </h3>
                  <span className="font-mono text-xs uppercase tracking-wider text-sage-text font-bold">
                    Phase {item.step}
                  </span>
                </div>

                <p className="mt-3 font-serif text-base text-foreground/80 leading-relaxed">
                  {item.desc}
                </p>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
