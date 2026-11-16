import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import { ShieldCheck, Award, FileText, CheckCircle } from 'lucide-react'

export function Credentials() {
  return (
    <section className="relative overflow-hidden py-16 sm:py-24 bg-mist/20 border-t border-border/40">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="text-center">
          <Eyebrow>Trust & Verification</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-4xl text-primary">
            Credentials & Certifications
          </h2>
          <p className="mx-auto mt-5 max-w-2xl font-serif text-lg leading-relaxed text-foreground/80">
            Sunshine Eldercare is a verified, certified organization committed to maintaining the highest standards of eldercare service.
          </p>
        </Reveal>

        <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <Reveal delay={100} className="rounded-sm border-2 border-border/80 bg-card p-6 shadow-xs transition-all duration-200 hover:border-primary hover:shadow-[4px_4px_0_#162850] hover:-translate-x-0.5 hover:-translate-y-0.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-sm bg-primary/10 text-primary mb-4 border border-primary/20">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h3 className="font-display text-lg font-bold text-primary">KMC Enlistment</h3>
            <div className="mt-2 text-xs font-serif text-foreground/75 leading-relaxed">
              <span className="font-mono text-[11px] font-bold text-gold block bg-primary/5 py-1 px-2 rounded-xs border border-gold/20 mb-1.5">
                C.E. No. 0381 8410 0702 (PERMANENT)
              </span>
              Permanent Office of Eldercare Service registration under Kolkata Municipal Corporation.
            </div>
          </Reveal>

          <Reveal delay={200} className="rounded-sm border-2 border-border/80 bg-card p-6 shadow-xs transition-all duration-200 hover:border-primary hover:shadow-[4px_4px_0_#162850] hover:-translate-x-0.5 hover:-translate-y-0.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-sm bg-primary/10 text-primary mb-4 border border-primary/20">
              <FileText className="h-6 w-6" />
            </div>
            <h3 className="font-display text-lg font-bold text-primary">Udyam Registration</h3>
            <div className="mt-2 text-xs font-serif text-foreground/75 leading-relaxed">
              <span className="font-mono text-[11px] font-bold text-gold block bg-primary/5 py-1 px-2 rounded-xs border border-gold/20 mb-1.5">
                UDYAM-WB-10-0225763
              </span>
              Micro Enterprise (Services) · National Industry Classification: 88100.
            </div>
          </Reveal>

          <Reveal delay={300} className="rounded-sm border-2 border-border/80 bg-card p-6 shadow-xs transition-all duration-200 hover:border-primary hover:shadow-[4px_4px_0_#162850] hover:-translate-x-0.5 hover:-translate-y-0.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-sm bg-primary/10 text-primary mb-4 border border-primary/20">
              <Award className="h-6 w-6" />
            </div>
            <h3 className="font-display text-lg font-bold text-primary">ISO Certification</h3>
            <div className="mt-2 text-xs font-serif text-foreground/75 leading-relaxed">
              <span className="font-mono text-[11px] font-bold text-gold block bg-primary/5 py-1 px-2 rounded-xs border border-gold/20 mb-1.5">
                ISO 9001:2015 Certified
              </span>
              Audittech Certification Pvt. Ltd. accredited standard for eldercare operations.
            </div>
          </Reveal>

          <Reveal delay={400} className="rounded-sm border-2 border-border/80 bg-card p-6 shadow-xs transition-all duration-200 hover:border-primary hover:shadow-[4px_4px_0_#162850] hover:-translate-x-0.5 hover:-translate-y-0.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-sm bg-primary/10 text-primary mb-4 border border-primary/20">
              <CheckCircle className="h-6 w-6" />
            </div>
            <h3 className="font-display text-lg font-bold text-primary">Quality Management</h3>
            <div className="mt-2 text-xs font-serif text-foreground/75 leading-relaxed">
              <span className="font-mono text-[11px] font-bold text-gold block bg-primary/5 py-1 px-2 rounded-xs border border-gold/20 mb-1.5">
                QMS CAB#119012
              </span>
              Ensuring consistent service quality, accountability, and regular procedural audits.
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
