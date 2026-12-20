import { Reveal } from './reveal'
import { Eyebrow, LotusDivider } from './ornaments'

const notes = [
  {
    text: 'I arrived restless and left rooted. The morning practice by the Ganges changed the way I breathe — and the way I live.',
    name: 'Ananya M.',
    place: 'Mumbai',
    rotate: '-rotate-1',
  },
  {
    text: 'More than a retreat, it was a homecoming. The gurus teach not poses, but presence. I carry that stillness with me daily.',
    name: 'Daniel R.',
    place: 'Lisbon',
    rotate: 'rotate-1',
  },
  {
    text: 'Every detail felt sacred — the lamps, the chanting, the silence before dawn. My heart still lives in that Himalayan light.',
    name: 'Keiko T.',
    place: 'Kyoto',
    rotate: '-rotate-2',
  },
]

export function Testimonials({ testimonials }: { testimonials?: any[] }) {
  const displayNotes = testimonials && testimonials.length > 0
    ? testimonials.map((t, i) => ({
        text: t.quote,
        name: t.authorName,
        place: t.authorTitle || '',
        rotate: ['-rotate-1', 'rotate-1', '-rotate-2'][i % 3]
      }))
    : notes;

  return (
    <section className="relative overflow-hidden py-16 sm:py-28 lg:py-32 bg-mist/20 border-t-2 border-border/60">
      <div className="mx-auto max-w-7xl px-4 sm:px-8">
        <Reveal variant="mask" className="text-center">
          <Eyebrow>From Families We Support</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
            Moments of Trust &amp; Care
          </h2>
          <p className="mx-auto mt-4 max-w-2xl font-serif text-base sm:text-lg text-foreground/80">
            Real feedback from families who rely on Sunshine for continuous eldercare and emergency response.
          </p>
        </Reveal>

        <div className="mt-10 sm:mt-16 grid gap-6 sm:gap-8 md:grid-cols-3 items-stretch">
          {displayNotes.map((n, i) => (
            <Reveal key={n.name + i} delay={i * 110} variant="scale" className="flex">
              <figure
                className="editorial-card relative flex w-full flex-col justify-between rounded-sm border-2 border-primary/30 bg-card p-5 sm:p-9 shadow-[4px_4px_0_#162850] sm:shadow-[6px_6px_0_#162850] hover:border-primary hover:shadow-[8px_8px_0_#162850]"
              >
                <div className="space-y-3 sm:space-y-4">
                  <span className="font-serif text-5xl sm:text-6xl text-gold/80 leading-none select-none block -mb-2">
                    “
                  </span>
                  <blockquote className="font-serif text-lg sm:text-2xl italic leading-relaxed text-foreground/90">
                    {n.text}
                  </blockquote>
                </div>
                <figcaption className="mt-8 border-t-2 border-border/60 pt-5 flex items-center justify-between">
                  <div>
                    <p className="font-display text-lg font-bold text-primary">
                      {n.name}
                    </p>
                    {n.place && <p className="text-xs font-mono text-muted-foreground mt-0.5">{n.place}</p>}
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-sage/15 border border-sage/40 text-primary font-mono text-xs font-semibold">
                    <span className="size-2 rounded-full bg-sage" />
                    Verified
                  </span>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
