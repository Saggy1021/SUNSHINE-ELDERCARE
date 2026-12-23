'use client'

import { useState, useEffect, useRef } from 'react'
import Image from 'next/image'
import { Reveal } from './reveal'
import { Eyebrow, Mandala } from './ornaments'
import {
  ShieldCheck,
  CheckCircle2,
  Stethoscope,
  Activity,
  Heart,
  ClipboardCheck,
  RotateCw,
  Star,
  ArrowRight,
  Clock,
  Sparkles,
  PhoneCall,
  Award,
} from 'lucide-react'

interface CaregiverCardData {
  id: string
  title: string
  subtitle: string
  motto: string
  category: string
  image: string
  icon: typeof Stethoscope
  badge: string
  rating: string
  reviews: string
  bulletPoints: string[]
  credentials: {
    qualification: string
    verification: string
    supervision: string
    availability: string
  }
}

const caregiverCards: CaregiverCardData[] = [
  {
    id: 'diagnostics',
    title: 'At-Home Diagnostics',
    subtitle: 'Reliable Diagnostics Closer to Care',
    motto: 'Health Checks Today, Brighter Tomorrows',
    category: 'Diagnostics & Vitals',
    image: '/images/caregiver-diagnostics.webp',
    icon: Stethoscope,
    badge: 'Certified Phlebotomy Care',
    rating: '4.95',
    reviews: '140+ visits',
    bulletPoints: [
      'Gentle at-home blood & diagnostic sample collection',
      'Routine vitals (BP, Blood Glucose, SpO2 & ECG)',
      'Digital reports synced directly to family portal',
    ],
    credentials: {
      qualification: 'Certified Phlebotomists & NABL Lab Partners',
      verification: '100% Police Verified & Identity Authenticated',
      supervision: 'Strict sterile cold-chain transport protocol',
      availability: 'Same-day morning collection across Kolkata',
    },
  },
  {
    id: 'physiotherapy',
    title: 'Physiotherapy & Mobility',
    subtitle: 'Move Better, Live Brighter',
    motto: 'Stronger Steps, Happier Days',
    category: 'Rehab & Physical Therapy',
    image: '/images/caregiver-physiotherapy.webp',
    icon: Activity,
    badge: 'Licensed Physiotherapists',
    rating: '4.98',
    reviews: '260+ sessions',
    bulletPoints: [
      'Tailored resistance band, posture & mobility training',
      'Post-operative joint, stroke & fall-risk rehab',
      'Weekly progress tracking & range-of-motion assessments',
    ],
    credentials: {
      qualification: 'BPT / MPT Degree Geriatric Physiotherapists',
      verification: 'Clinical Credential Audit & Background Cleared',
      supervision: 'Regular senior orthopedic consultant review',
      availability: 'Flexible daily or alternate-day home sessions',
    },
  },
  {
    id: 'bedside-nursing',
    title: 'Bedside Nursing Care',
    subtitle: 'A Brighter, Healthier Tomorrow',
    motto: 'Compassion, Care, Comfort Always',
    category: 'Attendant & Nursing Care',
    image: '/images/caregiver-bedside.webp',
    icon: Heart,
    badge: 'Trained Geriatric Attendants',
    rating: '4.97',
    reviews: '320+ days',
    bulletPoints: [
      '12h & 24h assisted daily living (ADL) bedside care',
      'Medication administration & hydration monitoring',
      'Warm companionship, gentle bathing & hygiene care',
    ],
    credentials: {
      qualification: 'Certified Geriatric Nursing Assistants',
      verification: 'Comprehensive Police & Neighborhood Verified',
      supervision: 'Daily supervisor check-ins & wellness audits',
      availability: '12-hour day/night shifts & 24/7 live-in options',
    },
  },
  {
    id: 'care-management',
    title: 'Dedicated Care Coordination',
    subtitle: 'Good Health, Happier Tomorrows',
    motto: 'Caring, Connecting, Coordinating',
    category: 'Supervision & Management',
    image: '/images/caregiver-consultation.webp',
    icon: ClipboardCheck,
    badge: 'Senior Care Managers',
    rating: '5.0',
    reviews: '500+ families',
    bulletPoints: [
      'Personalized comprehensive eldercare action plans',
      'EHR digital records & doctor appointment scheduling',
      'Weekly transparent briefings for overseas children',
    ],
    credentials: {
      qualification: 'Led by Retired Armed Forces Officers',
      verification: 'Military-Grade Discipline & Accountability',
      supervision: 'Direct single-point-of-contact care manager',
      availability: '24/7 emergency dispatch & on-demand coordination',
    },
  },
]

export function CaregiverNetwork() {
  const [activeCardId, setActiveCardId] = useState<string>(caregiverCards[0].id)
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({})

  const toggleFlip = (cardId: string) => {
    setFlippedCards((prev) => ({
      ...prev,
      [cardId]: !prev[cardId],
    }))
  }

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault()
      const nextIndex = (index + 1) % caregiverCards.length
      setActiveCardId(caregiverCards[nextIndex].id)
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault()
      const prevIndex = (index - 1 + caregiverCards.length) % caregiverCards.length
      setActiveCardId(caregiverCards[prevIndex].id)
    }
  }

  return (
    <section
      id="caregiver-network"
      className="relative overflow-hidden bg-background py-24 sm:py-32"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        {/* Section Header */}
        <div className="text-center">
          <Reveal variant="mask">
            <Eyebrow>Qualified · Verified · Compassionate</Eyebrow>
            <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
              Our Caregiver Marketplace
            </h2>
            <p className="mx-auto mt-5 max-w-2xl font-serif text-lg leading-relaxed text-foreground/80">
              Explore verified healthcare specialists and attendants dedicated to your family.
              Each professional undergoes our military-supervised qualification process before stepping into your home.
            </p>
          </Reveal>

          {/* Trust Guarantees Strip */}
          <Reveal delay={120} className="mt-8">
            <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-xs font-semibold text-primary">
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-border/80 bg-card px-3.5 py-2 shadow-xs">
                <ShieldCheck className="size-4 text-gold shrink-0" />
                100% Police Verified
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-border/80 bg-card px-3.5 py-2 shadow-xs">
                <Award className="size-4 text-gold shrink-0" />
                12+ Years Experienced Staff
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-border/80 bg-card px-3.5 py-2 shadow-xs">
                <CheckCircle2 className="size-4 text-gold shrink-0" />
                Clinical Skill Qualification
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-border/80 bg-card px-3.5 py-2 shadow-xs">
                <Sparkles className="size-4 text-gold shrink-0" />
                Army Veteran Supervision
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-border/80 bg-card px-3.5 py-2 shadow-xs">
                <Clock className="size-4 text-gold shrink-0" />
                24/7 Family Hotline
              </span>
            </div>
          </Reveal>
        </div>

        {/* Interactive Flashcard Accessible Tab Bar */}
        <Reveal delay={200} className="mt-12">
          <div
            role="tablist"
            aria-label="Caregiver category selection"
            className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-2 rounded-sm border-2 border-primary/20 bg-card p-2 shadow-xs"
          >
            {caregiverCards.map((card, idx) => {
              const isActive = activeCardId === card.id
              const Icon = card.icon
              return (
                <button
                  key={card.id}
                  role="tab"
                  id={`tab-${card.id}`}
                  aria-selected={isActive}
                  aria-controls={`panel-${card.id}`}
                  tabIndex={isActive ? 0 : -1}
                  onKeyDown={(e) => handleKeyDown(e, idx)}
                  onClick={() => setActiveCardId(card.id)}
                  className={`group relative flex min-h-[44px] items-center gap-2 rounded-sm px-4 py-2 text-xs sm:text-sm font-semibold transition-all duration-200 ${
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-[2px_2px_0_#B08A4A]'
                      : 'text-foreground/80 hover:bg-muted/70 hover:text-primary'
                  }`}
                >
                  <Icon className={`size-4 transition-transform group-hover:scale-110 ${isActive ? 'text-gold' : 'text-primary'}`} />
                  <span>
                    <span className="opacity-60 mr-1.5 font-mono text-[11px]">0{idx + 1}.</span>
                    {card.title}
                  </span>
                  {isActive && (
                    <span className="inline-block size-1.5 rounded-full bg-gold" />
                  )}
                </button>
              )
            })}
          </div>
        </Reveal>

        {/* Composition: 1 Large Spotlight Feature (Bobbin Reference) + 3 Compact Structured Cards */}
        <div className="mt-14 grid gap-8 lg:grid-cols-12 items-start">
          {/* Main Large Spotlight Card (Care Coordination / Active Card) */}
          {(() => {
            const spotlightCard = caregiverCards.find(c => c.id === activeCardId) || caregiverCards[0]
            const isFlipped = !!flippedCards[spotlightCard.id]
            const Icon = spotlightCard.icon

            return (
              <Reveal className="lg:col-span-7 h-full">
                <div
                  key={spotlightCard.id}
                  className="group editorial-card animate-page-enter relative overflow-hidden rounded-md border-2 border-primary bg-card p-1 shadow-[5px_5px_0_#162850] sm:shadow-[8px_8px_0_#162850] hover:shadow-[10px_10px_0_#162850]"
                >
                  {!isFlipped ? (
                    <div className="relative flex flex-col bg-primary sm:block">
                      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xs bg-muted">
                        <Image
                          src={spotlightCard.image}
                          alt={spotlightCard.motto}
                          fill
                          sizes="(max-width: 1024px) 100vw, 60vw"
                          quality={90}
                          className="object-cover object-center transition-transform duration-700 group-hover:scale-105"
                        />
                        {/* Scrim strictly at the bottom to protect text on desktop */}
                        <div className="absolute inset-0 bg-gradient-to-t from-primary/85 via-primary/20 to-transparent pointer-events-none sm:from-primary/95 sm:via-primary/30" />

                        {/* Top Badges */}
                        <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-20 flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-[90%] sm:max-w-[60%]">
                          <span className="glass-dark border border-white/20 px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold text-ivory shadow-md flex items-center gap-1.5">
                            <Icon className="size-3.5 text-gold shrink-0" />
                            <span>{spotlightCard.category}</span>
                          </span>
                          <span className="glass-dark border border-gold/40 px-2.5 py-1 text-[11px] sm:text-xs font-mono font-bold text-gold shadow-md flex items-center gap-1">
                            <Star className="size-3 sm:size-3.5 fill-gold text-gold shrink-0" />
                            <span>{spotlightCard.rating} ({spotlightCard.reviews})</span>
                          </span>
                        </div>
                      </div>

                      {/* Info Panel: Cleanly stacked below image on mobile (< sm), frosted overlay on desktop */}
                      <div className="relative sm:absolute sm:bottom-4 sm:left-4 sm:right-4 z-20 glass-dark border-t sm:border border-white/25 p-4 sm:p-5 sm:shadow-2xl">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 border-b border-white/15 pb-3">
                          <div>
                            <span className="font-mono text-[11px] uppercase tracking-widest text-gold font-bold">
                              Featured Specialist
                            </span>
                            <h3 className="font-display text-xl sm:text-2xl font-bold text-ivory">
                              {spotlightCard.title}
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleFlip(spotlightCard.id)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-bold text-ivory hover:text-gold transition-colors py-1.5 px-3 rounded-sm border border-white/30 bg-white/10 shrink-0 self-start sm:self-auto"
                            title="Flip to check verification credentials"
                          >
                            <span>Credentials</span>
                            <RotateCw className="size-3.5 text-gold" />
                          </button>
                        </div>

                        <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-serif text-ivory/85">
                          {spotlightCard.bulletPoints.map((point, pIdx) => (
                            <li key={pIdx} className="flex items-start gap-1.5">
                              <CheckCircle2 className="size-3.5 shrink-0 text-gold mt-0.5" />
                              <span>{point}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : (
                    /* FLIPPED CREDENTIALS SHEET FOR SPOTLIGHT */
                    <div className="p-6 bg-card rounded-xs space-y-4">
                      <div className="flex items-center justify-between border-b border-border/60 pb-3">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="size-5 text-gold" />
                          <h4 className="font-display text-base font-bold text-primary">
                            {spotlightCard.title} · Verification Credentials
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleFlip(spotlightCard.id)}
                          className="rounded-sm p-1.5 text-foreground/70 hover:bg-muted"
                        >
                          <RotateCw className="size-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-sm border border-border/80 bg-muted/30 p-3">
                          <p className="font-semibold text-primary text-xs">Qualification</p>
                          <p className="mt-1 text-foreground/80 font-serif leading-snug">
                            {spotlightCard.credentials.qualification}
                          </p>
                        </div>
                        <div className="rounded-sm border border-border/80 bg-muted/30 p-3">
                          <p className="font-semibold text-primary text-xs">Verification</p>
                          <p className="mt-1 text-foreground/80 font-serif leading-snug">
                            {spotlightCard.credentials.verification}
                          </p>
                        </div>
                        <div className="rounded-sm border border-border/80 bg-muted/30 p-3">
                          <p className="font-semibold text-primary text-xs">Supervision Protocol</p>
                          <p className="mt-1 text-foreground/80 font-serif leading-snug">
                            {spotlightCard.credentials.supervision}
                          </p>
                        </div>
                        <div className="rounded-sm border border-border/80 bg-muted/30 p-3">
                          <p className="font-semibold text-primary text-xs">Availability</p>
                          <p className="mt-1 text-foreground/80 font-serif leading-snug">
                            {spotlightCard.credentials.availability}
                          </p>
                        </div>
                      </div>

                      <div className="pt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => toggleFlip(spotlightCard.id)}
                          className="text-xs font-bold text-primary hover:text-gold"
                        >
                          ← Back to photo overview
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </Reveal>
            )
          })()}

          {/* Right Column: 3 Compact Cards */}
          <div className="lg:col-span-5 space-y-4">
            {caregiverCards
              .filter(c => c.id !== activeCardId)
              .map((card, index) => {
                const isFlipped = !!flippedCards[card.id]
                const Icon = card.icon

                return (
                  <Reveal key={card.id} delay={index * 70}>
                    <div
                      onClick={() => setActiveCardId(card.id)}
                      className="group editorial-card cursor-pointer rounded-sm border-2 border-primary/20 bg-card p-4 shadow-xs hover:border-primary hover:shadow-[4px_4px_0_#162850]"
                    >
                      <div className="flex gap-4 items-center">
                        <div className="relative aspect-square size-20 shrink-0 overflow-hidden rounded-xs border border-border/70 bg-muted">
                          <Image
                            src={card.image}
                            alt={card.title}
                            fill
                            sizes="160px"
                            quality={90}
                            className="object-cover object-center transition-transform duration-500 group-hover:scale-105"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-gold font-bold">
                              {card.category}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-primary">
                              <Star className="size-3 fill-gold text-gold" />
                              {card.rating}
                            </span>
                          </div>
                          <h4 className="font-display text-base font-bold text-primary group-hover:text-gold transition-colors">
                            {card.title}
                          </h4>
                          <p className="font-serif text-xs text-foreground/75 truncate mt-0.5">
                            {card.subtitle}
                          </p>
                          <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-primary/70">
                            <span>{card.reviews}</span>
                            <span className="text-gold font-bold group-hover:underline">View in Spotlight →</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </Reveal>
                )
              })}
          </div>
        </div>

        {/* Bottom Marketplace Summary & CTA */}
        <Reveal delay={450} className="mt-16 text-center">
          <div className="mx-auto max-w-2xl rounded-sm border-2 border-primary/20 bg-card p-6 sm:p-8 shadow-[4px_4px_0_#162850]">
            <h3 className="font-display text-xl font-bold text-primary">
              Looking for a custom care arrangement?
            </h3>
            <p className="mt-2 font-serif text-sm text-foreground/80 leading-relaxed">
              Every family is unique. Talk with our senior retired armed forces coordinators
              to match your parents with verified, trustworthy caregivers for home diagnostics, physical rehabilitation, or continuous nursing.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-4">
              <a
                href="#contact"
                className="group cta-sheen inline-flex min-h-[44px] items-center gap-2 rounded-sm bg-primary px-6 py-2.5 text-sm font-semibold text-white shadow-[3px_3px_0_#B08A4A] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0_#B08A4A]"
              >
                <span>Schedule a Care Consultation</span>
                <ArrowRight className="size-4 text-gold transition-transform duration-200 group-hover:translate-x-1" />
              </a>
              <a
                href="tel:03340585515"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-sm border-2 border-primary bg-card px-5 py-2.5 text-sm font-semibold text-primary transition-all duration-200 hover:bg-primary/5 hover:border-gold font-mono"
              >
                <PhoneCall className="size-4 text-gold" />
                <span>Call Care Desk: 033-40585515</span>
              </a>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
