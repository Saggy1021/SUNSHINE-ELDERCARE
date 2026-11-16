import { Reveal } from './reveal'
import { ShieldAlert, MapPin, Ambulance, Hospital } from 'lucide-react'

export function EmergencyAssistance() {
  return (
    <section id="emergency-assistance" className="relative overflow-hidden bg-primary py-24 sm:py-32 text-primary-foreground border-y-2 border-gold/40">
      {/* Background Ghost Wordmark */}
      <div 
        aria-hidden="true" 
        className="pointer-events-none absolute -bottom-10 right-0 select-none font-display text-[160px] sm:text-[240px] font-black uppercase tracking-tighter text-white/[0.03] leading-none z-0"
      >
        SUNSHINE
      </div>

      <div className="relative mx-auto max-w-7xl px-5 sm:px-8 z-10">
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-16 items-center">
          <Reveal className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2.5 rounded-sm border-2 border-gold/60 bg-primary-foreground/10 px-3.5 py-1.5 shadow-[2px_2px_0_#B08A4A]">
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-75" />
                <span className="relative inline-flex size-2.5 rounded-full bg-gold" />
              </span>
              <ShieldAlert className="size-4 text-gold shrink-0" />
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-gold">24/7 Rapid Response</span>
            </div>

            <h2 className="text-balance font-display text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl text-ivory">
              24/7 Emergency Assistance
            </h2>

            <p className="font-serif text-lg leading-relaxed text-ivory/85 border-l-2 border-gold/50 pl-4">
              When a member reports an emergency, a Sunshine executive immediately proceeds to the member&apos;s location to assist. Our dedicated on-ground response team is always on standby, 24 hours a day, 7 days a week.
            </p>
            
            {/* 30-Minute Highlight Hero Tile with Giant Gold Numeral */}
            <div className="glass-dark rounded-sm border-2 border-gold/60 p-6 sm:p-8 shadow-[6px_6px_0_#B08A4A]">
              <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                <div className="flex items-baseline gap-1 shrink-0">
                  <span className="font-serif text-7xl sm:text-8xl md:text-9xl font-bold text-gold leading-none tracking-tight inline-block scroll-count-numeral">
                    30
                  </span>
                  <span className="font-mono text-xl sm:text-2xl font-bold text-ivory/80 uppercase">
                    min
                  </span>
                </div>
                <div className="border-t sm:border-t-0 sm:border-l border-gold/30 pt-4 sm:pt-0 sm:pl-6">
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-gold animate-pulse" />
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-ivory">30-Minute Target Response</h3>
                  </div>
                  <p className="mt-2 font-serif text-sm sm:text-base text-ivory/80 leading-snug">
                    We aim to reach the member&apos;s location within 30 minutes of the emergency being reported.*
                  </p>
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal delay={100} className="lg:col-span-6 grid gap-5 sm:grid-cols-2">
            <div className="glass-dark rounded-sm border-2 border-gold/30 p-6 shadow-[4px_4px_0_#0F1D38] transition-all hover:border-gold hover:-translate-y-1">
              <MapPin className="mb-4 size-8 text-gold" />
              <h3 className="font-display text-lg font-bold text-ivory">On-Ground Executive</h3>
              <p className="mt-2 font-serif text-sm text-ivory/80 leading-relaxed">
                Direct physical presence and assistance by trained Sunshine personnel at the location of the emergency.
              </p>
            </div>
            
            <div className="glass-dark rounded-sm border-2 border-gold/30 p-6 shadow-[4px_4px_0_#0F1D38] transition-all hover:border-gold hover:-translate-y-1">
              <Hospital className="mb-4 size-8 text-gold" />
              <h3 className="font-display text-lg font-bold text-ivory">Hospital Assistance</h3>
              <p className="mt-2 font-serif text-sm text-ivory/80 leading-relaxed">
                If required, our executive will assist by taking the member to a hospital according to the member&apos;s authorization.
              </p>
            </div>

            <div className="glass-dark rounded-sm border-2 border-gold/30 p-6 sm:col-span-2 shadow-[4px_4px_0_#0F1D38] transition-all hover:border-gold hover:-translate-y-1">
              <Ambulance className="mb-4 size-8 text-gold" />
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
