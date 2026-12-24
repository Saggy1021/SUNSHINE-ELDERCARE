import { DailyRitual } from "@/components/yoga/daily-ritual"
import { VerifiedMemberStoriesSection } from "@/components/yoga/cms-sections"
import { Metadata } from "next"
import { buildPublicPageMetadata } from "@/lib/seo"

export const revalidate = 300

export const metadata: Metadata = buildPublicPageMetadata({
  title: "Moments of Care & Family Stories | Sunshine Eldercare",
  description:
    "Experience daily eldercare with Sunshine Eldercare in Kolkata. Read family testimonials and see how our team brings warmth and peace of mind.",
  canonicalPath: "/moments-of-care",
})

export default function MomentsOfCarePage() {
  return (
    <main className="relative overflow-x-clip min-h-screen pt-24">
      <DailyRitual />
      <VerifiedMemberStoriesSection />
    </main>
  )
}
