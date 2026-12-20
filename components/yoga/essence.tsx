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
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
          {/* Sticky Editorial Header on Left */}
          <div className="lg:col-span-5 lg:sticky lg:top-28 lg:self-start space-y-5">
            <Reveal variant="mask">
              <Eyebrow>How We Care</Eyebrow>
              <h2 className="mt-4 text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
                Our Structured <span className="italic font-serif font-normal text-gold">Approach</span>
              </h2>
              <p className="mt-5 text-pretty font-serif text-lg text-foreground/80 leading-relaxed">
                A structured, dependable framework designed to bring total peace of mind to seniors and their families.
              </p>
            </Reveal>

            <Reveal delay={100} className="hidden lg:block pt-4">
              <div className="glass-light p-6 border-2 border-primary/20 shadow-sm max-w-sm space-y-3">
                <p className="font-mono text-xs uppercase tracking-wider text-primary font-bold">
                  Target Response Time
                </p>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-4xl font-bold text-primary inline-block scroll-count-numeral">30</span>
                  <span className="font-serif text-sm text-foreground/75 font-semibold">Minutes confirmed arrival</span>
                </div>
                <p className="font-serif text-xs text-foreground/60 leading-relaxed border-t border-primary/10 pt-2">
                  Emergency assistance protocols supervised directly by our coordination team.
                </p>
              </div>
            </Reveal>
          </div>

          {/* Vertical Timeline with Giant Numerals */}
          <div className="lg:col-span-7">
            <div className="relative pl-8 sm:pl-12 space-y-12 ml-4 sm:ml-6">
              {/* Native Scroll-Drawn Approach Line with Static Fallback */}
              <div className="absolute left-0 top-0 bottom-0 w-[2px] bg-gold/60 origin-top approach-timeline-line" />
              {approachSteps.map((item, index) => (
                <Reveal
                  key={item.step}
                  delay={index * 75}
                  variant="scale"
                  className="group editorial-card relative rounded-md border-2 border-primary/20 bg-card p-7 shadow-[4px_4px_0_#162850] hover:border-primary hover:shadow-[6px_6px_0_#162850]"
                >
                  {/* Pinned Timeline Node */}
                  <span className="absolute -left-[41px] sm:-left-[57px] top-7 flex h-5 w-5 items-center justify-center rounded-full bg-gold border-2 border-primary shadow-xs" />

                  {/* Giant Toggl/10011 Numeral overlapping step card */}
                  <div className="absolute top-2 right-4 select-none pointer-events-none opacity-15 transition-opacity group-hover:opacity-25">
                    <span className="font-display font-extrabold text-6xl sm:text-7xl text-primary">
                      {item.step}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 mb-2">
                    <span className="font-mono text-xs uppercase tracking-widest text-gold font-bold px-2 py-0.5 rounded-xs bg-primary/10 border border-primary/20">
                      Step {item.step}
                    </span>
                  </div>

                  <h3 className="font-display text-xl sm:text-2xl font-bold text-primary group-hover:text-primary transition-colors">
                    {item.title}
                  </h3>

                  <p className="mt-3 font-serif text-base text-foreground/85 leading-relaxed">
                    {item.desc}
                  </p>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
