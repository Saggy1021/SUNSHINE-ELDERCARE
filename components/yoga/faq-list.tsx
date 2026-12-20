'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'

export function FaqList({ faqs }: { faqs: any[] }) {
  const [active, setActive] = useState<number | null>(null)

  return (
    <section className="relative overflow-hidden bg-background py-20 paper-texture min-h-screen sm:py-28">
      <div className="mx-auto max-w-4xl px-5 sm:px-8">
        <Reveal variant="mask" className="text-center">
          <Eyebrow>Knowledge Base</Eyebrow>
          <h1 className="mx-auto mt-4 max-w-3xl text-balance font-display text-4xl font-bold leading-tight sm:text-6xl text-primary">
            Complete FAQs
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-pretty font-serif text-lg sm:text-xl text-foreground/75">
            Everything you need to know about Sunshine Eldercare, our services, membership plans, and emergency response capabilities.
          </p>
        </Reveal>

        <div className="mt-14 space-y-4">
          {faqs.map((faq, i) => (
            <Reveal key={faq.id || i} delay={Math.min(i * 45, 360)}>
              <div 
                className={cn(
                  'editorial-card overflow-hidden rounded-md border-2 bg-card',
                  active === i 
                    ? 'border-primary shadow-[4px_4px_0_#B08A4A]' 
                    : 'border-primary/20 shadow-[2px_2px_0_#162850] hover:border-primary/60'
                )}
              >
                <button
                  onClick={() => setActive(active === i ? null : i)}
                  className="flex w-full items-center justify-between p-6 text-left focus:outline-none focus:ring-2 focus:ring-gold/50 focus:ring-offset-2 focus:ring-offset-background"
                  aria-expanded={active === i}
                >
                  <span className="font-display text-lg font-bold sm:text-xl text-primary pr-8">{faq.question}</span>
                  <span
                    className={cn(
                      'flex-shrink-0 text-gold transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
                      active === i ? 'rotate-45 text-primary' : 'rotate-0'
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
                    <div className="px-6 pb-6 font-serif text-base leading-relaxed text-foreground/80 whitespace-pre-wrap border-t border-primary/10 pt-4">
                      {faq.answer}
                    </div>
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
          {faqs.length === 0 && (
            <p className="text-center font-serif text-lg text-muted-foreground py-12">
              No frequently asked questions available at the moment.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
