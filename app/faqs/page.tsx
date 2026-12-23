import { FaqList } from "@/components/yoga/faq-list"
import { Metadata } from "next"
import { CmsService } from "@/lib/services/cms"

export const revalidate = 300

import { buildPublicPageMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const page = await CmsService.getPageBySlug('faqs').catch(() => null);
  const seo = page?.seoMetadata;
  return buildPublicPageMetadata({
    title: seo?.title || "Frequently Asked Questions | Sunshine Eldercare",
    description:
      seo?.description ||
      "Answers to common questions about Sunshine Eldercare membership plans, 24/7 emergency coordination, home visits, and NRI family onboarding in Kolkata.",
    canonicalPath: "/faqs",
    noIndex: Boolean(seo?.noIndex),
  });
}

export default async function FAQsPage() {
  const faqs = await CmsService.getFaqs().catch(() => []);
  
  return (
    <main className="relative overflow-x-clip">
      <FaqList faqs={faqs} />
    </main>
  )
}
