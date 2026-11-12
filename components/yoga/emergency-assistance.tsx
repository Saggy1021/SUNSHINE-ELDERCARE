import { Reveal } from './reveal'
import { ShieldAlert, MapPin, Ambulance, Hospital } from 'lucide-react'

export function EmergencyAssistance() {
  return (
    <section id="emergency-assistance" className="relative overflow-hidden bg-primary py-24 sm:py-32 text-primary-foreground border-y-2 border-gold/40">
      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-16 items-center">
          <Reveal className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-sm border border-gold/40 bg-primary-foreground/10 px-3.5 py-1.5 shadow-xs">
              <ShieldAlert className="size-4 text-gold shrink-0" />
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-gold">24/7 Rapid Response</span>
            </div>

            <h2 className="text-balance font-display text-4xl font-bold leading-tight sm:text-5xl text-ivory">
              24/7 Emergency Assistance
            </h2>

            <p className="font-serif text-lg leading-relaxed text-ivory/85 border-l-2 border-gold/50 pl-4">
              When a member reports an emergency, a Sunshine executive immediately proceeds to the member's location to assist. Our dedicated on-ground response team is always on standby, 24 hours a day, 7 days a week.
            </p>
            
            {/* 30-Minute Highlight Tile */}
            <div className="rounded-sm border-2 border-gold/60 bg-primary-foreground/5 p-6 shadow-[4px_4px_0_#B08A4A]">
              <div className="flex items-center gap-5">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-sm bg-gold text-primary font-display text-3xl font-extrabold shadow-sm">
                  30
                </div>
                <div>
                  <h3 className="font-display text-xl font-bold text-ivory">30-Minute Target Response</h3>
                  <p className="mt-1 font-serif text-sm text-ivory/80 leading-snug">
                    We aim to reach the member's location within 30 minutes of the emergency being reported.*
                  </p>
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal delay={100} className="lg:col-span-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-sm border border-primary-foreground/15 bg-primary-foreground/5 p-6 transition-all hover:border-gold/50">
              <MapPin className="mb-4 size-7 text-gold" />
              <h3 className="font-display text-lg font-bold text-ivory">On-Ground Executive</h3>
              <p className="mt-2 font-serif text-sm text-ivory/80 leading-relaxed">
                Direct physical presence and assistance by trained Sunshine personnel at the location of the emergency.
              </p>
            </div>
            
            <div className="rounded-sm border border-primary-foreground/15 bg-primary-foreground/5 p-6 transition-all hover:border-gold/50">
              <Hospital className="mb-4 size-7 text-gold" />
              <h3 className="font-display text-lg font-bold text-ivory">Hospital Assistance</h3>
              <p className="mt-2 font-serif text-sm text-ivory/80 leading-relaxed">
                If required, our executive will assist by taking the member to a hospital according to the member's authorization.
              </p>
            </div>

            <div className="rounded-sm border border-primary-foreground/15 bg-primary-foreground/5 p-6 sm:col-span-2 transition-all hover:border-gold/50">
              <Ambulance className="mb-4 size-7 text-gold" />
              <h3 className="font-display text-lg font-bold text-ivory">Ambulance Coordination</h3>
              <p className="mt-2 font-serif text-sm text-ivory/80 leading-relaxed">
                Sunshine has ambulance services available within its service ecosystem, rapidly coordinated when transport is necessary.
              </p>
            </div>
          </Reveal>
        </div>
        
        <Reveal delay={200} className="mt-12 text-center border-t border-primary-foreground/15 pt-6">
          <p className="text-xs text-ivory/60 font-mono tracking-wide">
            * Actual response time may be affected by traffic, accessibility, weather, and circumstances beyond our reasonable control.
          </p>
        </Reveal>
      </div>
    </section>
  )
}
