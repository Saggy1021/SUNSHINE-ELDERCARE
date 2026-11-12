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
        <div className="absolute inset-0 z-0">
          <div className="absolute inset-0 bg-[url('/images/bright-sunrise.jpg')] bg-cover bg-[center_30%]" />
          {/* Sky transition */}
          <div className="absolute inset-0 bg-gradient-to-b from-[#E6EEF5]/40 via-white/10 to-transparent pointer-events-none" />
        </div>

        {/* ================= LAYER 2 & 3: RISING SUNRISE GROUP ================= */}
        <div className="absolute inset-0 z-20 flex items-center justify-end pointer-events-none mt-[15vh] pr-[5%] lg:pr-[10%]">
          <div className="relative flex items-center justify-center h-[350px] w-[350px] sm:h-[450px] sm:w-[450px] lg:h-[550px] lg:w-[550px] animate-sunrise-logo">
            
            {/* 1. Warm Glow (Behind Emblem) */}
            <div className="absolute h-[800px] w-[1000px] opacity-0 animate-[sunrise-glow_3.0s_ease-in-out_0.0s_both] mix-blend-screen pointer-events-none">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(255,230,170,0.5),transparent_65%)] blur-3xl" />
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,1),rgba(255,245,210,0.9)_25%,transparent_50%)] blur-2xl" />
            </div>

            {/* 2. Rays (Behind Emblem) */}
            <div className="absolute h-[1100px] w-[1100px] opacity-0 animate-[sunrise-rays_3.0s_ease-out_0.0s_both] mix-blend-screen pointer-events-none">
              <div className="absolute inset-0 sun-rays-long opacity-100" />
              <div className="absolute inset-0 sun-rays-medium opacity-100" />
              <div className="absolute inset-0 sun-rays-short opacity-100" />
            </div>

            {/* 3. Emblem with Local Atmospheric Haze */}
            <div className="relative h-full w-full z-10">
              <Image
                src="/images/emblem-transparent.png"
                alt="Sunshine Emblem"
                aria-hidden="true"
                fill
                priority
                className="object-contain"
              />
              <div className="absolute inset-x-0 -bottom-10 h-[40%] bg-gradient-to-t from-[#FFF0D4]/80 via-[#FFF8EB]/40 to-transparent blur-xl mix-blend-screen pointer-events-none" />
            </div>
          </div>
        </div>

        {/* ================= LAYER 4: NATURAL FOREGROUND MOUNTAIN OCCLUSION ================= */}
        <div className="absolute inset-0 z-30 pointer-events-none">
          <div className="absolute inset-0 bg-[url('/images/bright-sunrise-foreground.png')] bg-cover bg-[center_30%]" />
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
      <div className="relative z-40 w-full max-w-7xl mx-auto px-6 lg:px-8 mt-28 sm:mt-32">
        <div className="max-w-xl text-left space-y-6">
          <div className="space-y-1">
            <h1 className="flex flex-col font-display text-5xl font-bold text-primary drop-shadow-md sm:text-7xl lg:text-8xl tracking-tight leading-none">
              <span className="block text-primary">SUNSHINE</span>
              <span className="block mt-2 text-3xl tracking-[0.25em] text-primary/95 sm:text-4xl lg:text-5xl font-semibold">
                ELDERCARE
              </span>
            </h1>
          </div>

          <p className="text-pretty font-serif text-xl italic leading-relaxed text-foreground/90 drop-shadow-xs sm:text-2xl border-l-2 border-gold/70 pl-4">
            Compassionate care for your loved ones. We provide comprehensive, personalized care options to ensure the well-being, safety, and dignity of seniors.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <span className="inline-flex items-center gap-2 rounded-sm border border-gold bg-card/90 px-4 py-2 text-xs font-bold uppercase tracking-wider text-primary shadow-xs backdrop-blur-md">
              <Award className="size-4 text-gold shrink-0" />
              12+ Years of Experienced Staff
            </span>
            <span className="inline-flex items-center gap-2 rounded-sm border border-primary/20 bg-card/75 px-3.5 py-2 text-xs font-semibold tracking-wide text-foreground/85 shadow-xs backdrop-blur-md">
              <ShieldCheck className="size-4 text-gold shrink-0" />
              Army Veteran Supervised
            </span>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row pt-4">
            <Link
              href="/membership"
              className="inline-flex min-h-[48px] items-center justify-center rounded-sm bg-primary px-8 py-3.5 text-base font-semibold text-primary-foreground shadow-[4px_4px_0_#B08A4A] transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_#B08A4A] active:scale-[0.98] sm:w-auto text-center"
            >
              Explore Care Plans
            </Link>
            <Link
              href="/contact-us"
              className="inline-flex min-h-[48px] items-center justify-center rounded-sm border-2 border-primary bg-card/85 px-8 py-3.5 text-base font-semibold text-primary backdrop-blur-xs shadow-xs transition-all hover:bg-card hover:translate-x-[2px] hover:translate-y-[2px] active:scale-[0.98] sm:w-auto text-center"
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
