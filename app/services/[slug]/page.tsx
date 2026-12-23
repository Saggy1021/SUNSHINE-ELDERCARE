import { businessData } from '@/lib/config/business-data'
import { notFound } from 'next/navigation'
import { Metadata } from 'next'
import Link from 'next/link'
import Image from 'next/image'
import { Reveal } from '@/components/yoga/reveal'
import { Eyebrow } from '@/components/yoga/ornaments'
import { CheckCircle2, ArrowLeft } from 'lucide-react'
import { buildPublicPageMetadata } from '@/lib/seo'

interface PageProps {
  params: Promise<{
    slug: string
  }>
}

export const revalidate = 1800

export async function generateStaticParams() {
  return businessData.programs.map((p) => ({ slug: p.slug }))
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const service = businessData.programs.find(p => p.slug === slug)
  
  if (!service) {
    return {
      title: 'Service Not Found | Sunshine Eldercare',
    }
  }

  return buildPublicPageMetadata({
    title: `${service.title} — Senior Care Program | ${businessData.name}`,
    description: `${service.description} Structured senior support in Kolkata, West Bengal by Sunshine Eldercare.`,
    canonicalPath: `/services/${service.slug}`,
  })
}

export default async function ServicePage({ params }: PageProps) {
  const { slug } = await params
  const service = businessData.programs.find(p => p.slug === slug)

  if (!service) {
    notFound()
  }

  return (
    <main className="min-h-screen bg-background pt-32 pb-24">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl">
        <Link
          href="/services"
          className="inline-flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground hover:text-gold transition-colors mb-8"
        >
          <ArrowLeft className="size-4" />
          <span>Back to All Services</span>
        </Link>

        <div className="grid lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          
          {/* Content Side */}
          <Reveal className="lg:col-span-7">
            <Eyebrow>Sunshine Eldercare Program</Eyebrow>
            <h1 className="mt-4 text-4xl sm:text-6xl font-display font-bold text-primary leading-tight">
              {service.title}
            </h1>
            <p className="mt-6 text-lg sm:text-xl font-serif text-foreground/85 leading-relaxed border-l-2 border-gold/50 pl-4">
              {service.fullDescription}
            </p>

            <div className="mt-10">
              <h3 className="text-xl font-display font-bold text-primary mb-4 pb-2 border-b border-border/50">
                Key Features Included
              </h3>
              <ul className="grid sm:grid-cols-2 gap-3">
                {service.features?.map((feature, index) => (
                  <li key={index} className="flex items-start gap-2.5 rounded-sm border border-border/70 bg-card p-3 shadow-xs">
                    <CheckCircle2 className="h-5 w-5 text-gold shrink-0 mt-0.5" />
                    <span className="font-serif text-sm text-foreground/90 leading-snug">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-10 flex flex-wrap gap-4 pt-2">
              <Link
                href="/membership"
                className="inline-flex min-h-[48px] items-center justify-center rounded-sm bg-primary px-8 py-3 text-base font-semibold text-primary-foreground shadow-[4px_4px_0_#B08A4A] transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none active:scale-[0.98]"
              >
                View Care Plans
              </Link>
              <Link
                href="/contact-us"
                className="inline-flex min-h-[48px] items-center justify-center rounded-sm border-2 border-primary bg-card px-8 py-3 text-base font-semibold text-primary transition-all hover:bg-primary/5 active:scale-[0.98]"
              >
                Contact Care Desk
              </Link>
            </div>
          </Reveal>

          {/* Image Side */}
          <Reveal delay={200} className="lg:col-span-5 relative">
            <div className="relative aspect-[4/5] w-full overflow-hidden rounded-sm border-2 border-primary bg-card p-2 shadow-[6px_6px_0_#162850]">
              <div className="relative h-full w-full overflow-hidden rounded-xs bg-muted">
                <Image 
                  src={service.image || '/images/compassionate-care-over-tea.webp'} 
                  alt={service.title}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 480px"
                  quality={90}
                  className="object-cover transition-transform duration-700 hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-primary/70 via-transparent to-transparent" />
                <div className="absolute bottom-4 left-4 right-4 text-ivory">
                  <p className="font-mono text-xs uppercase tracking-wider text-gold font-bold">Standard of Care</p>
                  <p className="font-display text-lg font-bold">{service.title}</p>
                </div>
              </div>
            </div>
          </Reveal>

        </div>
      </div>
    </main>
  )
}