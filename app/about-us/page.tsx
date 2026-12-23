import { AboutSunshine } from "@/components/yoga/about-sunshine"
import { ArmyTeam } from "@/components/yoga/army-team"
import { Credentials } from "@/components/yoga/credentials"
import { Metadata } from "next"
import { CmsService } from "@/lib/services/cms"
import { buildPublicPageMetadata } from "@/lib/seo"

export const revalidate = 1800

export async function generateMetadata(): Promise<Metadata> {
  const page = await CmsService.getPageBySlug('about-us').catch(() => null);
  const seo = page?.seoMetadata;
  return buildPublicPageMetadata({
    title: seo?.title || "About Us | Sunshine Eldercare Kolkata",
    description:
      seo?.description ||
      "Learn about Sunshine Eldercare in Kolkata, India — led by retired Army personnel with unwavering discipline, 24/7 preparedness, and compassionate senior care.",
    canonicalPath: "/about-us",
    noIndex: Boolean(seo?.noIndex),
  });
}

export default async function AboutUsPage() {

  return (
    <main className="relative overflow-x-clip min-h-screen pt-24">
      <AboutSunshine />
      <ArmyTeam />
      <Credentials />
    </main>
  )
}
