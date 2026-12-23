import { PracticeCollection } from "@/components/yoga/practice-collection"
import { MedicalNetwork } from "@/components/yoga/medical-network"
import { CaregiverNetwork } from "@/components/yoga/caregiver-network"
import { EmergencyAssistance } from "@/components/yoga/emergency-assistance"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { Metadata } from "next"

export const revalidate = 1800

import { buildPublicPageMetadata } from "@/lib/seo"

export const metadata: Metadata = buildPublicPageMetadata({
  title: "Senior Care & Home Healthcare Services in Kolkata | Sunshine Eldercare",
  description:
    "Explore Sunshine Eldercare services in Kolkata: 24/7 emergency response, home healthcare coordination, wellness calls, veteran companionship, and bedside support.",
  canonicalPath: "/services",
})

export default function ServicesPage() {
  return (
    <main className="relative overflow-x-clip min-h-screen pt-24">
      <PracticeCollection hideCta={true} />
      <MedicalNetwork />
      <CaregiverNetwork />
      <EmergencyAssistance />

      {/* Clean Ivory Closing Transition Band before single Footer */}
      <section className="bg-background py-14 sm:py-20 border-t border-border/50">
        <div className="mx-auto max-w-4xl px-4 sm:px-8 text-center">
          <p className="font-mono text-xs font-bold uppercase tracking-[0.25em] text-gold">
            Personalized Care Guidance
          </p>
          <h2 className="mt-3 font-display text-2xl sm:text-4xl font-bold text-primary">
            Ready to Choose the Right Care Plan?
          </h2>
          <p className="mx-auto mt-3 max-w-2xl font-serif text-base sm:text-lg text-foreground/75 leading-relaxed">
            Compare our monthly Shield Shine, Semi Shield Shine, and Life Line Care memberships or share your family&apos;s requirements for a tailored assessment.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link
              href="/membership"
              className="group inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center gap-2 rounded-sm bg-primary px-7 py-3 text-sm font-bold text-primary-foreground shadow-[4px_4px_0_#B08A4A] transition-transform hover:translate-x-[1px] hover:translate-y-[1px]"
            >
              <span>Explore Membership Plans</span>
              <ArrowRight className="size-4 text-gold transition-transform group-hover:translate-x-1" />
            </Link>
            <Link
              href="/care-assessment"
              className="inline-flex min-h-[48px] w-full sm:w-auto items-center justify-center rounded-sm border-2 border-primary bg-card px-7 py-3 text-sm font-bold text-primary hover:bg-secondary/60 transition-colors"
            >
              Request Care Assessment
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}
