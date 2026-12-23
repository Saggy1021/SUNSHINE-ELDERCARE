"use client";

import React, { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Star, ShieldCheck, LayoutGrid, Rows3 } from "lucide-react";
import { Reveal } from "./reveal";
import { Eyebrow } from "./ornaments";
import type { PublicFeaturedReview } from "@/lib/services/reviews";

function formatReviewDate(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function ReviewCard({ review }: { review: PublicFeaturedReview }) {
  const dateLabel = formatReviewDate(review.publishedAt || review.createdAt);

  return (
    <figure className="editorial-card relative flex h-full w-full flex-col justify-between rounded-sm border-2 border-primary/25 bg-card p-6 sm:p-8 shadow-[4px_4px_0_#162850] sm:shadow-[6px_6px_0_#162850] hover:border-primary hover:shadow-[7px_7px_0_#162850] transition-all duration-300">
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
            {Array.from({ length: 5 }).map((_, idx) => (
              <Star
                key={idx}
                className={`size-4 ${
                  idx < review.rating
                    ? "text-gold fill-gold"
                    : "text-primary/15"
                }`}
              />
            ))}
          </div>
          <span className="font-mono text-[10px] uppercase tracking-wider text-primary/70 font-semibold border border-primary/15 bg-background px-2 py-0.5 rounded-xs">
            {review.category}
          </span>
        </div>

        <span className="font-serif text-4xl sm:text-5xl text-gold/75 leading-none select-none block -mb-2">
          &ldquo;
        </span>
        <blockquote className="font-serif text-base sm:text-lg italic leading-relaxed text-foreground/90">
          {review.message}
        </blockquote>
      </div>

      <figcaption className="mt-6 border-t border-border/70 pt-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-base font-bold text-primary truncate">
            {review.memberName}
          </p>
          {dateLabel && (
            <p className="font-mono text-[11px] text-muted-foreground mt-0.5">{dateLabel}</p>
          )}
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 px-2.5 py-1 rounded-sm bg-sage/15 border border-sage/40 text-primary font-mono text-[11px] font-semibold">
          <ShieldCheck className="size-3.5 text-sage" />
          Verified Member
        </span>
      </figcaption>
    </figure>
  );
}

export function VerifiedMemberStories({
  reviews,
}: {
  reviews: PublicFeaturedReview[];
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [showAllGrid, setShowAllGrid] = useState(false);

  if (!reviews || reviews.length === 0) {
    return null;
  }

  const count = reviews.length;
  const isCarouselMode = count >= 4 && !showAllGrid;

  const scrollTrack = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(320, Math.round(el.clientWidth * 0.85));
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  const gridClass =
    count === 1
      ? "mt-10 sm:mt-14 grid grid-cols-1 max-w-xl mx-auto gap-6"
      : count === 2
      ? "mt-10 sm:mt-14 grid grid-cols-1 md:grid-cols-2 max-w-4xl mx-auto gap-6 sm:gap-8 items-stretch"
      : "mt-10 sm:mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8 items-stretch";

  return (
    <section
      id="member-reviews"
      aria-label="Verified Member Stories"
      className="relative overflow-hidden py-16 sm:py-24 lg:py-28 bg-background border-t border-border/50"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-8">
        <Reveal variant="mask" className="text-center">
          <Eyebrow>Verified Member Stories</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
            Trusted by Families
          </h2>
          <p className="mx-auto mt-4 max-w-2xl font-serif text-base sm:text-lg text-foreground/80">
            Authentic experiences shared by Sunshine Eldercare members and families across Kolkata.
          </p>
        </Reveal>

        {count >= 4 && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-xs uppercase tracking-widest text-primary/70 font-semibold">
              {count} Verified Member Reviews
            </span>
            <div className="flex items-center gap-2">
              {!showAllGrid && (
                <>
                  <button
                    type="button"
                    onClick={() => scrollTrack(-1)}
                    aria-label="Previous member reviews"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm border-2 border-primary/30 bg-card text-primary hover:border-primary hover:bg-primary hover:text-ivory transition-colors"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollTrack(1)}
                    aria-label="Next member reviews"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm border-2 border-primary/30 bg-card text-primary hover:border-primary hover:bg-primary hover:text-ivory transition-colors"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setShowAllGrid((prev) => !prev)}
                className="inline-flex h-9 items-center gap-1.5 rounded-sm border-2 border-primary/30 bg-card px-3 text-xs font-mono font-bold uppercase tracking-wider text-primary hover:border-primary hover:bg-primary hover:text-ivory transition-colors"
              >
                {showAllGrid ? (
                  <>
                    <Rows3 className="size-3.5" /> Show Slider
                  </>
                ) : (
                  <>
                    <LayoutGrid className="size-3.5" /> View All ({count})
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {isCarouselMode ? (
          <div
            ref={trackRef}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") scrollTrack(-1);
              if (e.key === "ArrowRight") scrollTrack(1);
            }}
            className="mt-6 flex gap-6 overflow-x-auto pb-4 snap-x snap-mandatory scroll-smooth focus:outline-none"
          >
            {reviews.map((review) => (
              <div
                key={review.id}
                className="snap-start shrink-0 w-[88%] sm:w-[48%] lg:w-[32%] flex"
              >
                <ReviewCard review={review} />
              </div>
            ))}
          </div>
        ) : (
          <div className={gridClass}>
            {reviews.map((review, i) => (
              <Reveal key={review.id} delay={Math.min(i, 5) * 80} variant="scale" className="flex">
                <ReviewCard review={review} />
              </Reveal>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
