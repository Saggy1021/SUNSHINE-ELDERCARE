import { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CmsService } from '@/lib/services/cms'
import { Eyebrow } from '@/components/yoga/ornaments'
import { buildPublicPageMetadata } from '@/lib/seo'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const page = await CmsService.getPageBySlug(slug, true).catch(() => null)
  if (!page) return {}
  
  return buildPublicPageMetadata({
    title: page.seoMetadata?.title || `${page.title} | Sunshine Eldercare`,
    description: page.seoMetadata?.description || `${page.title} — Sunshine Eldercare senior care in Kolkata, India.`,
    canonicalPath: `/${slug}`,
    noIndex: Boolean(page.seoMetadata?.noIndex),
  })
}

export default async function DynamicCmsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const page = await CmsService.getPageBySlug(slug, true).catch(() => null)
  
  if (!page) {
    notFound()
  }

  return (
    <main className="min-h-screen bg-background pt-28 pb-24">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-4xl">
        <div className="bg-card p-8 sm:p-14 rounded-md shadow-[6px_6px_0_#162850] border-2 border-primary">
          <Eyebrow>Page</Eyebrow>
          <h1 className="mt-4 text-4xl font-display font-bold text-primary mb-8">
            {page.title}
          </h1>

          <div 
            className="prose prose-lg prose-headings:font-display prose-headings:text-primary prose-p:font-serif prose-p:text-foreground/80 max-w-none"
            dangerouslySetInnerHTML={{ __html: page.content || '' }}
          />
        </div>
      </div>
    </main>
  )
}
