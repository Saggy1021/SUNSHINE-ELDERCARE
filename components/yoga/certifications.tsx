import { ShieldCheck, Award, CheckCircle } from 'lucide-react'

const badges = [
  {
    code: 'MSME',
    subtitle: 'Micro Enterprise',
    title: 'Udyam Registered Enterprise',
    reg: 'UDYAM-WB-10-0225763',
    desc: 'Formally registered under the Ministry of Micro, Small and Medium Enterprises, Government of India.',
    icon: Award,
  },
  {
    code: 'ISO',
    subtitle: '9001:2015',
    title: 'Quality Management System',
    reg: 'Certified Eldercare Standard',
    desc: 'Eldercare support services & social work activities without accommodation for elderly and disabled persons.',
    icon: ShieldCheck,
  },
  {
    code: 'IAF',
    subtitle: 'Global Recognition',
    title: 'Accredited Certification',
    reg: 'Audittech International',
    desc: 'Committed to delivering accountable, transparent and standardized care operations throughout Kolkata.',
    icon: CheckCircle,
  },
]

export function Certifications() {
  return (
    <section id="certifications" className="relative overflow-hidden bg-primary text-primary-foreground py-8 border-y-2 border-gold/40">
      <div className="flex items-center">
        {/* Repeating continuous marquee */}
        <div className="animate-marquee gap-8 items-center py-2">
          {[...badges, ...badges].map((b, idx) => {
            const Icon = b.icon
            const isDuplicate = idx >= badges.length
            return (
              <div
                key={`${b.code}-${idx}`}
                aria-hidden={isDuplicate ? 'true' : undefined}
                className="flex items-center gap-3.5 sm:gap-5 px-4 sm:px-6 py-3 sm:py-3.5 glass-dark border border-white/20 rounded-md min-w-[270px] sm:min-w-[420px] transition-transform hover:scale-[1.02]"
              >
                <div className="flex flex-col items-baseline shrink-0">
                  <span className="font-display font-extrabold text-3xl sm:text-4xl text-gold tracking-tight">
                    {b.code}
                  </span>
                  <span className="text-[10px] uppercase font-mono tracking-widest text-ivory/60">
                    {b.subtitle}
                  </span>
                </div>

                <div className="border-l border-white/20 pl-4 space-y-1">
                  <div className="flex items-center gap-2">
                    <Icon className="size-4 text-gold shrink-0" />
                    <h3 className="font-display text-sm sm:text-base font-bold text-ivory leading-tight">
                      {b.title}
                    </h3>
                  </div>
                  <p className="font-mono text-[11px] text-gold/90 font-semibold">
                    {b.reg}
                  </p>
                  <p className="font-serif text-xs text-ivory/70 line-clamp-2 leading-relaxed">
                    {b.desc}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
