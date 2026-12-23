'use client'

import Image from 'next/image'
import Link from 'next/link'
import { ArrowDown, ArrowRight, Award, ShieldCheck } from 'lucide-react'

export function Hero() {
  return (
    <section
      id="top"
      className="relative flex min-h-[100svh] items-center justify-center overflow-hidden pt-28 pb-16 sm:pt-32 sm:pb-24 lg:py-0"
    >
      {/* Optimized Next/Image Sunrise Backdrop Composition */}
      <div className="absolute inset-0 pointer-events-none">
        {/* ================= LAYER 1: BACKGROUND MOUNTAIN ================= */}
        <div className="absolute inset-0 z-0 hero-layer-bg">
          <Image
            src="/images/bright-sunrise.webp"
            alt=""
            aria-hidden="true"
            fill
            priority
            sizes="100vw"
            quality={90}
            className="object-cover object-[center_30%]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#E6EEF5]/60 via-white/20 to-[#FAF9F5]/20 sm:from-[#E6EEF5]/45 sm:via-white/10 sm:to-transparent pointer-events-none" />
        </div>

        {/* ================= LAYER 2 & 3: RISING SUN EMBLEM ================= */}
        <div className="hidden md:flex absolute inset-0 z-20 items-center justify-end pointer-events-none mt-[6vh] lg:mt-[8vh] pr-[4%] lg:pr-[10%] hero-layer-sun">
          <div className="relative flex flex-col items-center justify-center">
            {/* Soft Warm Solar Glow */}
            <div className="absolute top-[5%] size-[320px] lg:size-[420px] rounded-full bg-[radial-gradient(circle_at_center,rgba(255,238,185,0.45)_0%,rgba(255,220,140,0.18)_45%,transparent_72%)] pointer-events-none" />

            {/* Crisp Anti-Aliased Sun Emblem */}
            <div className="relative size-[300px] lg:size-[430px] drop-shadow-[0_4px_24px_rgba(22,40,80,0.18)]">
              <Image
                src="/images/emblem-transparent.webp"
                alt="Sunshine Eldercare Sun Emblem"
                aria-hidden="true"
                fill
                priority
                sizes="(max-width: 1024px) 300px, 430px"
                quality={90}
                className="object-contain"
              />
            </div>

            {/* Atmospheric Sunrise Horizon Mist */}
            <div className="absolute inset-x-0 bottom-6 h-28 bg-gradient-to-t from-[#FFF0D4]/65 via-[#FFF8EB]/20 to-transparent pointer-events-none" />
          </div>
        </div>

        {/* ================= LAYER 4: FOREGROUND MOUNTAIN OCCLUSION ================= */}
        <div className="absolute inset-0 z-30 pointer-events-none hero-layer-fg">
          <Image
            src="/images/bright-sunrise-foreground.webp"
            alt=""
            aria-hidden="true"
            fill
            priority
            sizes="100vw"
            quality={90}
            className="object-cover object-[center_30%]"
          />
        </div>

        {/* ================= LAYER 5: FLOATING GLASSMORPHIC BRAND SEAL (Desktop) ================= */}
        <div className="hidden lg:flex absolute inset-0 z-[35] items-center justify-end pointer-events-none mt-[8vh] pr-[10%] hero-layer-sun">
          <div
            className="relative flex flex-col items-center justify-center animate-hero-up"
            style={{ animationDuration: '850ms', animationDelay: '360ms' }}
          >
            <div className="size-[430px] invisible" />
            <div className="-mt-10 pointer-events-auto">
              <div className="glass-dark border border-gold/60 shadow-[0_14px_36px_rgba(15,29,56,0.38),0_0_24px_rgba(212,175,55,0.2)] px-8 py-3 rounded-full backdrop-blur-xl flex items-center justify-center gap-2.5 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:border-gold hover:shadow-[0_18px_42px_rgba(15,29,56,0.44)] hover:-translate-y-0.5">
                <span className="font-display text-sm font-bold tracking-[0.22em] text-ivory uppercase">
                  Sunshine
                </span>
                <span className="font-display text-sm font-bold tracking-[0.25em] text-gold uppercase">
                  Eldercare
                </span>
                <span className="h-3.5 w-px bg-gold/50 mx-1" />
                <span className="font-serif italic text-sm text-ivory/90 font-normal">
                  Compassion &amp; Dignity
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ================= LAYER 6: CHOREOGRAPHED EDITORIAL CONTENT ================= */}
      <div className="relative z-40 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 lg:mt-24">
        <div className="max-w-2xl text-left space-y-5 sm:space-y-6">
          <div className="space-y-2">
            <h1 className="flex flex-col font-display text-[42px] font-bold text-primary drop-shadow-md sm:text-7xl lg:text-8xl tracking-tight leading-none">
              <span className="overflow-hidden block">
                <span
                  className="block text-primary animate-hero-mask"
                  style={{ animationDelay: '100ms' }}
                >
                  SUNSHINE
                </span>
              </span>
              <span className="overflow-hidden block mt-1.5 sm:mt-2">
                <span
                  className="block text-[22px] tracking-[0.18em] text-primary/95 sm:text-4xl sm:tracking-[0.25em] lg:text-5xl font-semibold animate-hero-mask"
                  style={{ animationDelay: '220ms' }}
                >
                  ELDER<span className="italic font-serif font-normal text-gold">CARE</span>
                </span>
              </span>
            </h1>
            <div
              className="h-[2px] w-20 sm:w-24 bg-gradient-to-r from-gold via-gold/70 to-transparent animate-hero-line"
              style={{ animationDelay: '340ms' }}
            />
          </div>

          {/* Frosted editorial summary card */}
          <div
            className="glass-dark border border-white/30 p-5 sm:p-7 shadow-2xl max-w-xl animate-hero-up"
            style={{ animationDelay: '360ms' }}
          >
            <p className="text-pretty font-serif text-base sm:text-xl italic leading-relaxed text-ivory drop-shadow-sm">
              Compassionate care for your loved ones. We provide comprehensive, personalized care options to ensure the well-being, safety, and dignity of seniors.
            </p>
          </div>

          {/* Staggered credibility badges */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-0.5 sm:pt-1">
            <span
              className="inline-flex items-center gap-2 glass-dark border border-gold/40 px-3.5 py-2 sm:px-4 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-gold shadow-md animate-hero-up transition-transform duration-200 hover:-translate-y-0.5"
              style={{ animationDelay: '470ms' }}
            >
              <Award className="size-3.5 sm:size-4 text-gold shrink-0" />
              <span>12+ Years of Experienced Staff</span>
            </span>
            <span
              className="inline-flex items-center gap-2 glass-dark border border-white/20 px-3.5 py-2 text-[11px] sm:text-xs font-semibold tracking-wide text-ivory shadow-md animate-hero-up transition-transform duration-200 hover:-translate-y-0.5"
              style={{ animationDelay: '550ms' }}
            >
              <ShieldCheck className="size-3.5 sm:size-4 text-gold shrink-0" />
              <span>Army Veteran Supervised</span>
            </span>
          </div>

          {/* Coordinated Primary & Secondary CTAs */}
          <div
            className="flex flex-col gap-3.5 sm:gap-4 sm:flex-row pt-2 sm:pt-3 animate-hero-up"
            style={{ animationDelay: '620ms' }}
          >
            <Link
              href="/membership"
              className="group inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-sm bg-primary px-6 sm:px-8 py-3.5 text-sm sm:text-base font-semibold text-primary-foreground brutal-btn shadow-[4px_4px_0_#B08A4A] sm:w-auto text-center"
            >
              <span>Explore Care Plans</span>
              <ArrowRight className="size-4 text-gold transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-1" />
            </Link>
            <Link
              href="/contact-us"
              className="inline-flex min-h-[48px] items-center justify-center rounded-sm border-2 border-primary bg-card px-6 sm:px-8 py-3.5 text-sm sm:text-base font-semibold text-primary brutal-btn sm:w-auto text-center hover:bg-card/95"
            >
              Contact Us
            </Link>
          </div>
        </div>
      </div>

      {/* Restrained Editorial Scroll Discovery Cue */}
      <a
        href="#certifications"
        className="hidden sm:flex group absolute bottom-5 left-1/2 z-40 -translate-x-1/2 flex-col items-center gap-1.5 text-primary/80 transition-colors hover:text-gold"
        aria-label="Scroll to discover"
      >
        <span className="h-7 w-[1.5px] bg-gradient-to-b from-primary/20 via-primary/70 to-gold" />
        <ArrowDown className="size-4 transition-transform duration-200 group-hover:translate-y-0.5" />
      </a>
    </section>
  )
}
