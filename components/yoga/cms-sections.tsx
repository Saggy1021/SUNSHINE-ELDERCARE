import { Suspense } from "react"
import { Testimonials } from "./testimonials"
import { PhilosophyLibrary } from "./philosophy-library"
import { VerifiedMemberStories } from "./verified-member-stories"
import { CmsService } from "@/lib/services/cms"
import { getPublicFeaturedReviews } from "@/lib/services/reviews"
import { Activity } from "lucide-react"

function SectionLoader() {
  return (
    <div className="py-24 flex justify-center items-center">
      <Activity className="h-8 w-8 animate-pulse text-amber-600/50" />
    </div>
  )
}

export async function VerifiedMemberStoriesServer() {
  const reviews = await getPublicFeaturedReviews().catch(() => [])
  return <VerifiedMemberStories reviews={reviews} />
}

export function VerifiedMemberStoriesSection() {
  return (
    <Suspense fallback={null}>
      <VerifiedMemberStoriesServer />
    </Suspense>
  )
}

export async function TestimonialsServer() {
  const testimonials = await CmsService.getTestimonials().catch(() => [])
  return <Testimonials testimonials={testimonials} />
}

export async function FaqsServer() {
  const faqs = await CmsService.getFaqs().catch(() => [])
  return <PhilosophyLibrary faqs={faqs} />
}

export function TestimonialsSection() {
  return (
    <Suspense fallback={<SectionLoader />}>
      <TestimonialsServer />
    </Suspense>
  )
}

export function FaqsSection() {
  return (
    <Suspense fallback={<SectionLoader />}>
      <FaqsServer />
    </Suspense>
  )
}
