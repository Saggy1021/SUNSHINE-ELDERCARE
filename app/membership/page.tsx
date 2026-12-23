import { CarePlansSection } from '@/components/yoga/care-plans-section'
import { PhilosophyLibrary } from '@/components/yoga/philosophy-library'
import { Eyebrow } from '@/components/yoga/ornaments'
import { ShieldCheck, Clock, Sparkles } from 'lucide-react'
import { Metadata } from 'next'

import { CmsService } from '@/lib/services/cms'
import { buildPublicPageMetadata } from '@/lib/seo'

// ISR with 5-minute edge cache + tag/path invalidation when plans, add-ons, or FAQs change
export const revalidate = 300

export async function generateMetadata(): Promise<Metadata> {
  const page = await CmsService.getPageBySlug('membership').catch(() => null);
  const seo = page?.seoMetadata;
  return buildPublicPageMetadata({
    title: seo?.title || 'Eldercare Membership Plans in Kolkata | Sunshine Eldercare',
    description:
      seo?.description ||
      'Compare Shield Shine, Semi Shield Shine, and Life Line Care eldercare membership plans in Kolkata with flexible Single and Couple coverage.',
    canonicalPath: '/membership',
    noIndex: Boolean(seo?.noIndex),
  });
}

export default async function MembershipPage() {
  const faqs = await CmsService.getFaqs().catch(() => []);

  return (
    <main className="relative overflow-x-clip min-h-screen bg-background">
      {/* Editorial Membership Hero Header */}
      <section className="relative overflow-hidden border-b border-border/50 bg-mist/25 pt-28 pb-12 sm:pt-36 sm:pb-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-8 text-center">
          <div className="animate-hero-up" style={{ animationDelay: '40ms' }}>
            <Eyebrow>Join the Sunshine Family</Eyebrow>
          </div>
          <h1 className="mt-4 font-display text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-primary leading-[1.08]">
            <span className="block overflow-hidden">
              <span className="block animate-hero-mask" style={{ animationDelay: '110ms' }}>
                Thoughtful Care{' '}
                <span className="italic font-serif font-normal text-gold">Memberships</span>
              </span>
            </span>
          </h1>
          <div
            className="mx-auto mt-4 h-[2px] w-24 bg-gradient-to-r from-transparent via-gold to-transparent animate-hero-line"
            style={{ animationDelay: '220ms' }}
          />
          <p
            className="mx-auto mt-5 max-w-2xl text-pretty font-serif text-base sm:text-lg text-foreground/80 leading-relaxed animate-hero-up"
            style={{ animationDelay: '250ms' }}
          >
            Choose a plan tailored to the daily comfort, medical oversight, and safety of your loved ones — with full pricing transparency before approval.
          </p>

          <div
            className="mt-7 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 animate-hero-up"
            style={{ animationDelay: '340ms' }}
          >
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-primary/20 bg-card px-3 py-1.5 text-[11px] sm:text-xs font-mono font-semibold text-primary shadow-xs">
              <ShieldCheck className="size-3.5 text-gold shrink-0" />
              All Taxes Included
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-primary/20 bg-card px-3 py-1.5 text-[11px] sm:text-xs font-mono font-semibold text-primary shadow-xs">
              <Clock className="size-3.5 text-gold shrink-0" />
              Under 30-Min Rapid Desk
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-primary/20 bg-card px-3 py-1.5 text-[11px] sm:text-xs font-mono font-semibold text-primary shadow-xs">
              <Sparkles className="size-3.5 text-gold shrink-0" />
              Optional OHA Extensions
            </span>
          </div>
        </div>
      </section>

      <CarePlansSection hideHeader />
      <PhilosophyLibrary faqs={faqs} />
    </main>
  )
}
