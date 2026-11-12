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
    <section className="relative overflow-hidden py-24 sm:py-32 bg-mist/20 border-t border-border/40">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="text-center">
          <Eyebrow>From Families We Support</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
            Moments of Trust & Care
          </h2>
          <p className="mx-auto mt-4 max-w-2xl font-serif text-lg text-foreground/80">
            Real feedback from families who rely on Sunshine for continuous eldercare and emergency response.
          </p>
        </Reveal>

        <div className="mt-16 grid gap-8 md:grid-cols-3">
          {displayNotes.map((n, i) => (
            <Reveal key={n.name + i} delay={i * 110}>
              <figure
                className="relative flex h-full flex-col justify-between rounded-sm border-2 border-border/70 bg-card p-8 shadow-xs transition-all duration-300 hover:border-primary hover:shadow-[4px_4px_0_#162850] hover:-translate-y-1"
              >
                <div className="space-y-4">
                  <span className="font-display text-4xl text-gold/70 leading-none select-none">
                    “
                  </span>
                  <blockquote className="font-serif text-lg italic leading-relaxed text-foreground/90">
                    {n.text}
                  </blockquote>
                </div>
                <figcaption className="mt-6 border-t-2 border-border/40 pt-4 flex items-center justify-between">
                  <div>
                    <p className="font-display text-base font-bold text-primary">
                      {n.name}
                    </p>
                    {n.place && <p className="text-xs font-mono text-muted-foreground">{n.place}</p>}
                  </div>
                  <span className="inline-block size-2 rounded-full bg-sage" />
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
