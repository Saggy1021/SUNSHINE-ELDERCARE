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

        {/* ================= LAYER 2 & 3: NATURAL RISING SUN & SOLAR GLOW ================= */}
        <div className="absolute inset-0 z-20 flex items-center justify-end pointer-events-none mt-[4vh] sm:mt-[6vh] lg:mt-[8vh] pr-[5%] lg:pr-[10%] hero-layer-sun">
          <div className="relative flex flex-col items-center justify-center animate-sunrise-logo">

            {/* 1. Natural Radiant Sun Rays */}
            <div className="absolute -top-[12%] h-[850px] w-[850px] sm:h-[1050px] sm:w-[1050px] lg:h-[1200px] lg:w-[1200px] opacity-0 animate-[sunrise-rays_2.5s_cubic-bezier(0.16,1,0.3,1)_0.1s_both] mix-blend-screen pointer-events-none">
              <div className="absolute inset-0 sun-rays-long opacity-90" />
              <div className="absolute inset-0 sun-rays-medium opacity-90" />
              <div className="absolute inset-0 sun-rays-short opacity-90" />
            </div>

            {/* 2. Soft Natural Solar Corona Glow (No harsh cutout borders) */}
            <div className="absolute top-[5%] size-[300px] sm:size-[400px] lg:size-[460px] rounded-full bg-[radial-gradient(circle_at_center,rgba(255,238,185,0.5)_0%,rgba(255,220,140,0.22)_40%,transparent_70%)] blur-2xl pointer-events-none" />

            {/* 3. Studio-Quality Anti-Aliased Sun Emblem */}
            <div className="relative size-[270px] sm:size-[370px] lg:size-[430px] drop-shadow-[0_4px_24px_rgba(22,40,80,0.18)]">
              <Image
                src="/images/emblem-transparent.png"
                alt="Sunshine Eldercare Sun Emblem"
                aria-hidden="true"
                fill
                priority
                sizes="(max-width: 640px) 270px, (max-width: 1024px) 370px, 430px"
                className="object-contain"
              />
            </div>

            {/* Atmospheric Sunrise Horizon Mist Blend */}
            <div className="absolute inset-x-0 bottom-6 h-28 bg-gradient-to-t from-[#FFF0D4]/70 via-[#FFF8EB]/25 to-transparent blur-lg mix-blend-screen pointer-events-none" />
          </div>
        </div>

        {/* ================= LAYER 4: NATURAL FOREGROUND MOUNTAIN OCCLUSION ================= */}
        <div className="absolute inset-0 z-30 pointer-events-none hero-layer-fg">
          <div className="absolute inset-0 bg-[url('/images/bright-sunrise-foreground.png')] bg-cover bg-[center_30%]" />
        </div>

        {/* ================= LAYER 5: FLOATING LUXURY GLASSMORPHIC BRAND SEAL ================= */}
        <div className="absolute inset-0 z-[35] flex items-center justify-end pointer-events-none mt-[4vh] sm:mt-[6vh] lg:mt-[8vh] pr-[5%] lg:pr-[10%] hero-layer-sun">
          <div className="relative flex flex-col items-center justify-center animate-sunrise-logo">
            <div className="size-[270px] sm:size-[370px] lg:size-[430px] invisible" />
            <div className="-mt-8 sm:-mt-10 pointer-events-auto">
              <div className="glass-dark border border-gold/60 shadow-[0_14px_36px_rgba(15,29,56,0.38),0_0_24px_rgba(212,175,55,0.22)] px-6 sm:px-8 py-3 rounded-full backdrop-blur-xl flex items-center justify-center gap-3 transition-transform hover:scale-105">
                <div className="flex items-center gap-2">
                  <span className="font-display text-xs sm:text-sm font-bold tracking-[0.22em] text-ivory uppercase">
                    Sunshine
                  </span>
                  <span className="font-display text-xs sm:text-sm font-bold tracking-[0.25em] text-gold uppercase">
                    Elder Care
                  </span>
                </div>
                <span className="h-3.5 w-px bg-gold/50 mx-0.5" />
                <span className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.2em] text-ivory/80">
                  Est. 1998
                </span>
              </div>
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
