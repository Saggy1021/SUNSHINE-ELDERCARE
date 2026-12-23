'use client'

import { Mail, Phone, MapPin } from 'lucide-react'
import { businessData } from '@/lib/config/business-data'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

const columns = [
  {
    title: 'Explore',
    links: [
      { label: 'About Us', href: '/about-us' },
      { label: 'Services', href: '/services' },
      { label: 'Moments of Care', href: '/moments-of-care' },
      { label: 'Download Apps', href: '/apps' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { label: 'Membership', href: '/membership' },
      { label: 'FAQs', href: '/faqs' },
      { label: 'Contact Us', href: '/contact-us' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Terms & Conditions', href: '/legal/terms-and-conditions' },
      { label: 'Privacy Policy', href: '/legal/privacy-policy' },
      { label: 'Refund & Cancellation', href: '/legal/refund-cancellation' },
    ],
  },
]

export function Footer({ settings }: { settings?: Record<string, string> }) {
  const pathname = usePathname()

  // Do not render public marketing footer inside authenticated portals
  const isPortal =
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/dashboard') ||
    pathname?.startsWith('/employee') ||
    pathname?.startsWith('/emergencyos')
  if (isPortal) return null

  const address = settings?.['public_address'] || businessData.address
  const email = settings?.['public_email'] || businessData.email
  const phone = settings?.['public_phone'] || businessData.phone
  const footerText = settings?.['footer_text'] || 'Compassionate Care. Exceptional Companionship.'
  const name = settings?.['public_name'] || businessData.name

  return (
    <footer className="relative overflow-hidden border-t-2 border-gold/60 bg-primary text-primary-foreground">
      {/* Cropped Giant Ghost Wordmark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -right-10 select-none font-display text-[140px] sm:text-[220px] lg:text-[280px] font-black uppercase tracking-tighter text-white/[0.03] leading-none z-0"
      >
        SUNSHINE
      </div>

      <div className="relative mx-auto max-w-7xl px-5 py-16 sm:px-8 z-10">
        <div className="grid gap-12 lg:grid-cols-5">
          {/* Brand */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-3">
              <Image
                src="/images/emblem-nav.webp"
                alt="Sunshine Eldercare Logo"
                width={56}
                height={56}
                quality={90}
                className="h-14 w-14 rounded-sm object-cover shadow-sm bg-white p-1 border border-gold/40"
              />
              <span className="font-display text-2xl font-bold tracking-[0.18em] text-ivory">
                {name.toUpperCase()}
              </span>
            </div>
            <p className="max-w-sm font-serif text-lg leading-relaxed text-ivory/80">
              Providing comprehensive, compassionate care and companionship for seniors.
            </p>
            <ul className="space-y-3 pt-2 text-sm text-ivory/80">
              <li className="flex items-start gap-3">
                <MapPin className="size-4 text-gold shrink-0 mt-0.5" />
                <span className="font-serif leading-snug">{address}</span>
              </li>
              <li className="flex items-center gap-3">
                <Mail className="size-4 text-gold shrink-0" />
                <a href={`mailto:${email.toLowerCase()}`} className="transition-colors hover:text-gold hover:underline">
                  {email}
                </a>
              </li>
              {phone && (
                <li className="flex items-center gap-3">
                  <Phone className="size-4 text-gold shrink-0" />
                  <a
                    href={`tel:${phone.replace(/[^0-9+]/g, '')}`}
                    className="font-mono text-base font-semibold text-gold transition-colors hover:underline"
                  >
                    {phone}
                  </a>
                </li>
              )}
            </ul>
          </div>

          {columns.map((col) => (
            <div key={col.title}>
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.25em] text-gold border-b-2 border-gold/40 pb-2 mb-4 inline-block">
                {col.title}
              </h3>
              <ul className="space-y-2">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="inline-flex min-h-[36px] items-center font-serif text-base text-ivory/75 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:text-gold hover:translate-x-1"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-14 flex flex-col items-center gap-3 border-t border-ivory/15 pt-8">
          <p className="text-center font-serif text-xl italic text-gold">
            {footerText}
          </p>
          <p className="text-center text-xs tracking-wider text-ivory/60 font-mono">
            © {new Date().getFullYear()} {name}. All Rights Reserved.
          </p>
        </div>
      </div>
    </footer>
  )
}
