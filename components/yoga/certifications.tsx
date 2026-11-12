import { Reveal } from './reveal'
import { ShieldCheck } from 'lucide-react'

export function Certifications() {
  return (
    <section id="certifications" className="relative overflow-hidden bg-primary text-primary-foreground py-16 sm:py-20 border-y-2 border-gold/40">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-primary-foreground/15 pb-6">
          <div>
            <span className="font-mono text-xs font-bold uppercase tracking-[0.3em] text-gold">
              Recognised & Certified
            </span>
            <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold tracking-tight text-ivory">
              Trusted by the Highest Standards
            </h2>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-ivory/70">
            <ShieldCheck className="size-4 text-gold shrink-0" />
            <span>Government & Quality Accreditation Verified</span>
          </div>
        </Reveal>

        <div className="mt-10 grid gap-8 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-primary-foreground/15 pt-2">
          {/* MSME */}
          <Reveal delay={0} className="pt-6 md:pt-0 md:px-6 first:pl-0">
            <div className="flex items-baseline gap-3 mb-3">
              <span className="font-display font-extrabold text-3xl sm:text-4xl text-gold">
                MSME
              </span>
              <span className="text-xs uppercase tracking-wider text-ivory/60 font-mono">
                Micro Enterprise
              </span>
            </div>
            <h3 className="font-display text-lg font-bold text-ivory">
              Udyam Registered Enterprise
            </h3>
            <p className="mt-2 text-xs font-mono text-gold/90 bg-primary-foreground/5 py-1 px-2.5 rounded-sm inline-block border border-gold/20">
              UDYAM-WB-10-0225763
            </p>
            <p className="mt-3 font-serif text-sm text-ivory/75 leading-relaxed">
              Formally registered under the Ministry of Micro, Small and Medium Enterprises, Government of India.
            </p>
          </Reveal>

          {/* ISO */}
          <Reveal delay={100} className="pt-6 md:pt-0 md:px-6">
            <div className="flex items-baseline gap-3 mb-3">
              <span className="font-display font-extrabold text-3xl sm:text-4xl text-gold">
                ISO
              </span>
              <span className="text-xs uppercase tracking-wider text-ivory/60 font-mono">
                9001:2015
              </span>
            </div>
            <h3 className="font-display text-lg font-bold text-ivory">
              Quality Management System
            </h3>
            <p className="mt-2 text-xs font-mono text-gold/90 bg-primary-foreground/5 py-1 px-2.5 rounded-sm inline-block border border-gold/20">
              Certified Eldercare Standard
            </p>
            <p className="mt-3 font-serif text-sm text-ivory/75 leading-relaxed">
              Eldercare support services & social work activities without accommodation for elderly and disabled persons.
            </p>
          </Reveal>

          {/* IAF */}
          <Reveal delay={200} className="pt-6 md:pt-0 md:px-6 last:pr-0">
            <div className="flex items-baseline gap-3 mb-3">
              <span className="font-display font-extrabold text-3xl sm:text-4xl text-gold">
                IAF
              </span>
              <span className="text-xs uppercase tracking-wider text-ivory/60 font-mono">
                Global Recognition
              </span>
            </div>
            <h3 className="font-display text-lg font-bold text-ivory">
              Accredited Certification
            </h3>
            <p className="mt-2 text-xs font-mono text-gold/90 bg-primary-foreground/5 py-1 px-2.5 rounded-sm inline-block border border-gold/20">
              Audittech International
            </p>
            <p className="mt-3 font-serif text-sm text-ivory/75 leading-relaxed">
              Committed to delivering accountable, transparent and standardized care operations throughout Kolkata.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
