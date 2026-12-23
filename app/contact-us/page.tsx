import { ContactCommunity } from "@/components/yoga/contact-community"
import { Metadata } from "next"
import { buildPublicPageMetadata } from "@/lib/seo"

export const revalidate = 1800

export const metadata: Metadata = buildPublicPageMetadata({
  title: "Contact Sunshine Eldercare Kolkata | 1/67 Naktala Head Office",
  description:
    "Contact Sunshine Eldercare at 1/67 Naktala, N.S.C Bose Road, Kolkata - 700047 (033-40585515) for senior care inquiries, memberships, and emergency coordination.",
  canonicalPath: "/contact-us",
})

export default function ContactUsPage() {
  return (
    <main className="relative overflow-x-clip min-h-screen pt-24">
      <ContactCommunity />
    </main>
  )
}
