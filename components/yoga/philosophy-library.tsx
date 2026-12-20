'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Plus, HelpCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'

export function PhilosophyLibrary({ faqs }: { faqs?: any[] }) {
  const [active, setActive] = useState<number | null>(null)

  const displayFaqs = faqs && faqs.length > 0 
    ? faqs.slice(0, 6)
    : [
        {
          question: 'Emergency Response',
          answer: 'We guarantee an emergency response time of under 30 minutes within our primary coverage zones, thanks to our dedicated ERC network.',
        },
        {
          question: 'Caregiver Vetting',
          answer: 'Every caregiver and nurse undergoes a rigorous 4-step background check, including police verification and comprehensive medical training.',
        },
        {
          question: 'Plan Flexibility',
          answer: 'You can upgrade, pause, or customize your membership plan at any time to match the evolving needs of your loved ones.',
        },
        {
          question: 'Medical Care',
          answer: 'We coordinate with your existing family doctors and preferred hospitals to ensure seamless continuity of care.',
        },
      ];

  return (
    <section className="relative overflow-hidden bg-muted/30 py-16 paper-texture sm:py-28">
      <div className="mx-auto max-w-4xl px-4 sm:px-8">
        <Reveal variant="mask" className="text-center">
          <Eyebrow>Common Questions</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
            Frequently Asked Questions
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-pretty font-serif text-base sm:text-lg text-foreground/75">
            Learn more about how Sunshine Eldercare works and how we provide peace of mind for you and your loved ones.
          </p>
        </Reveal>

        <div className="mt-10 sm:mt-14 space-y-3.5 sm:space-y-4">
          {displayFaqs.map((faq, i) => (
            <Reveal key={i} delay={i * 75} variant="up">
              <div 
                className={cn(
                  'overflow-hidden rounded-md border-2 bg-card transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
                  active === i 
                    ? 'border-primary shadow-[4px_4px_0_#B08A4A]' 
                    : 'border-primary/20 shadow-[2px_2px_0_#162850] hover:border-primary/50'
                )}
              >
                <button
                  onClick={() => setActive(active === i ? null : i)}
                  className="flex w-full items-center justify-between gap-3 p-4 sm:p-6 text-left focus:outline-none focus:ring-2 focus:ring-gold/50 focus:ring-offset-2 focus:ring-offset-background"
                  aria-expanded={active === i}
                >
                  <span className="font-display text-base sm:text-xl font-bold text-primary leading-snug">{faq.question}</span>
                  <span
                    className={cn(
                      'ml-2 flex-shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
                      active === i ? 'rotate-45 text-primary' : 'rotate-0 text-gold'
                    )}
                  >
                    <Plus className="size-5" />
                  </span>
                </button>
                <div 
                  className={cn(
                    'grid transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
                    active === i ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  )}
                >
                  <div className="overflow-hidden">
                    <p className="px-4 sm:px-6 pb-5 sm:pb-6 font-serif text-sm sm:text-base leading-relaxed text-foreground/80 border-t border-primary/10 pt-3.5 sm:pt-4">
                      {faq.answer}
                    </p>
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal delay={300} className="mt-10 sm:mt-12 text-center">
          <Link 
            href="/faqs" 
            className="cta-sheen inline-flex min-h-[46px] items-center gap-2 rounded-md border-2 border-primary bg-primary px-7 py-3 text-sm font-bold text-primary-foreground shadow-[3px_3px_0_#B08A4A] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#B08A4A] active:scale-[0.98]"
          >
            <HelpCircle className="size-4 text-gold" />
            View All FAQs
          </Link>
        </Reveal>
      </div>
    </section>
  )
}
