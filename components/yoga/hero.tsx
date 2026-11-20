'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ArrowDown, Award, ShieldCheck } from 'lucide-react'
import { FloatingPetals } from './floating-petals'

export function Hero() {
  return (
    <section
      id="top"
      className="relative flex min-h-screen items-center justify-center overflow-hidden"
    >
      {/* Sunrise Layer Composition */}
      <div className="absolute inset-0 scale-105 pointer-events-none">
        {/* ================= LAYER 1: BACKGROUND MOUNTAIN ================= */}
        <div className="absolute inset-0 z-0 hero-layer-bg">
          <div className="absolute inset-0 bg-[url('/images/bright-sunrise.jpg')] bg-cover bg-[center_30%]" />
          {/* Sky transition */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#E6EEF5]/40 via-white/10 to-transparent pointer-events-none" />
        </div>

        {/* ================= LAYER 2: SUN RAYS (BEHIND MOUNTAIN) ================= */}
        <div className="absolute inset-0 z-20 flex items-center justify-end pointer-events-none mt-[2vh] sm:mt-[4vh] lg:mt-[5vh] pr-[4%] lg:pr-[7%] hero-layer-sun">
          <div className="relative flex items-center justify-center h-[340px] w-[340px] sm:h-[460px] sm:w-[460px] lg:h-[560px] lg:w-[560px] animate-sunrise-logo">
            <div className="absolute h-[1100px] w-[1100px] opacity-0 animate-[sunrise-rays_3.0s_ease-out_0.0s_both] mix-blend-screen pointer-events-none">
              <div className="absolute inset-0 sun-rays-long opacity-100" />
              <div className="absolute inset-0 sun-rays-medium opacity-100" />
              <div className="absolute inset-0 sun-rays-short opacity-100" />
            </div>
          </div>
        </div>

        {/* ================= LAYER 4: NATURAL FOREGROUND MOUNTAIN OCCLUSION ================= */}
        <div className="absolute inset-0 z-30 pointer-events-none hero-layer-fg">
          <div className="absolute inset-0 bg-[url('/images/bright-sunrise-foreground.png')] bg-cover bg-[center_30%]" />
        </div>

        {/* ================= LAYER 4.5: RISING GLASSMORPHIC SUN WITH FULL LOGO ================= */}
        <div className="absolute inset-0 z-[35] flex items-center justify-end pointer-events-none mt-[2vh] sm:mt-[4vh] lg:mt-[5vh] pr-[4%] lg:pr-[7%] hero-layer-sun">
          <div className="relative flex items-center justify-center h-[340px] w-[340px] sm:h-[460px] sm:w-[460px] lg:h-[560px] lg:w-[560px] animate-sunrise-logo">
            {/* Luxury Glassmorphic Solar Lens / Disc with Full Logo */}
            <div className="relative flex items-center justify-center h-[92%] w-[92%] z-10 rounded-full backdrop-blur-2xl bg-gradient-to-b from-white/75 via-white/60 to-[#FFF9EE]/70 border-2 border-gold/85 ring-2 ring-white/80 shadow-[0_24px_65px_rgba(22,40,80,0.24),0_0_55px_rgba(212,175,55,0.4),inset_0_2px_5px_rgba(255,255,255,0.95)] p-6 sm:p-8 lg:p-10 overflow-hidden">
              {/* Internal Caustic Highlight */}
              <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/40 to-white/20 pointer-events-none" />
              <div className="absolute -top-12 -left-12 size-36 rounded-full bg-white/55 blur-2xl pointer-events-none" />

              {/* Full Brand Logo (Emblem + Insignia) */}
              <div className="relative h-full w-full drop-shadow-[0_4px_14px_rgba(22,40,80,0.2)]">
                <Image
                  src="/images/sunshine-logo-vertical-hd.png"
                  alt="Sunshine Elder Care Full Logo"
                  aria-hidden="true"
                  fill
                  priority
                  sizes="(max-width: 640px) 300px, (max-width: 1024px) 420px, 500px"
                  className="object-contain"
                />
              </div>

              {/* Sunrise Horizon Atmospheric Glow */}
              <div className="absolute inset-x-0 -bottom-8 h-[35%] bg-gradient-to-t from-[#FFF0D4]/90 via-[#FFF8EB]/40 to-transparent blur-lg mix-blend-screen pointer-events-none" />
            </div>
          </div>
        </div>

        {/* ================= LAYER 5: ATMOSPHERE & PETALS ================= */}
        <div className="absolute inset-0 z-40 pointer-events-none">
          <div className="absolute bottom-0 left-1/4 h-72 w-24">
            <span
              className="absolute bottom-0 left-1/2 h-40 w-6 -translate-x-1/2 rounded-full bg-ivory/40 blur-xl"
              style={{ animation: 'smoke-rise 9s ease-in infinite' }}
            />
          </div>
          <FloatingPetals count={15} />
        </div>
      </div>

      {/* ================= LAYER 6: TEXT CONTENT ================= */}
      <div className="relative z-40 w-full max-w-7xl mx-auto px-6 lg:px-8 mt-32 sm:mt-36">
        <div className="max-w-2xl text-left space-y-6">
          <div className="space-y-1">
            <h1 className="flex flex-col font-display text-5xl font-bold text-primary drop-shadow-md sm:text-7xl lg:text-8xl tracking-tight leading-none">
              <span className="block text-primary">SUNSHINE</span>
              <span className="block mt-2 text-3xl tracking-[0.25em] text-primary/95 sm:text-4xl lg:text-5xl font-semibold">
                ELDER<span className="italic font-serif font-normal text-gold">CARE</span>
              </span>
            </h1>
          </div>

          {/* Tagline moved into a frosted glass card for high readability over mountains */}
          <div className="glass-dark border border-white/30 p-6 sm:p-7 shadow-2xl max-w-xl">
            <p className="text-pretty font-serif text-lg sm:text-xl italic leading-relaxed text-ivory drop-shadow-sm">
              Compassionate care for your loved ones. We provide comprehensive, personalized care options to ensure the well-being, safety, and dignity of seniors.
            </p>
          </div>

          {/* Floating glass chips overlapping photo edge */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <span className="inline-flex items-center gap-2 glass-dark border border-gold/40 px-4 py-2 text-xs font-bold uppercase tracking-wider text-gold shadow-md">
              <Award className="size-4 text-gold shrink-0" />
              12+ Years of Experienced Staff
            </span>
            <span className="inline-flex items-center gap-2 glass-dark border border-white/20 px-3.5 py-2 text-xs font-semibold tracking-wide text-ivory shadow-md">
              <ShieldCheck className="size-4 text-gold shrink-0" />
              Army Veteran Supervised
            </span>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row pt-4">
            <Link
              href="/membership"
              className="inline-flex min-h-[48px] items-center justify-center rounded-sm bg-primary px-8 py-3.5 text-base font-semibold text-primary-foreground brutal-btn shadow-[4px_4px_0_#B08A4A] sm:w-auto text-center"
            >
              Explore Care Plans
            </Link>
            <Link
              href="/contact-us"
              className="inline-flex min-h-[48px] items-center justify-center rounded-sm border-2 border-primary bg-card px-8 py-3.5 text-base font-semibold text-primary brutal-btn sm:w-auto text-center"
            >
              Contact Us
            </Link>
          </div>
        </div>
      </div>

      <a
        href="#certifications"
        className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 text-primary/80 transition-colors hover:text-gold"
        aria-label="Scroll to discover"
      >
        <ArrowDown className="size-6 animate-bounce" />
      </a>
    </section>
  )
}
