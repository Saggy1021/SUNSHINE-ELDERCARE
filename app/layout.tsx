import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Cinzel, Cormorant_Garamond, Forum, Inter } from 'next/font/google'
import './globals.css'
import { Navbar } from "@/components/yoga/navbar"
import { Footer } from "@/components/yoga/footer"
import { CmsService } from "@/lib/services/cms"
import {
  SITE_URL,
  SITE_NAME,
  DEFAULT_OG_IMAGE,
  buildOrganizationJsonLd,
} from "@/lib/seo"

const cinzel = Cinzel({
  variable: '--font-cinzel',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
})
const cormorant = Cormorant_Garamond({
  variable: '--font-cormorant',
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  style: ['normal', 'italic'],
})
const forum = Forum({
  variable: '--font-forum',
  subsets: ['latin'],
  weight: ['400'],
})
const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Sunshine Eldercare | Premium Senior Care & Home Healthcare in Kolkata, India',
  description:
    'Sunshine Eldercare in Kolkata, India provides 24/7 emergency assistance, home healthcare, retired Army veteran caregivers, and dedicated senior care programs.',
  keywords: [
    'Sunshine Eldercare',
    'Senior Care Kolkata',
    'Eldercare India',
    'Home Healthcare Kolkata',
    '24/7 Senior Emergency Support',
    'Elderly Care Services West Bengal',
    'Retired Army Caregivers',
  ],
  alternates: {
    canonical: SITE_URL,
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: SITE_URL,
    siteName: SITE_NAME,
    title: 'Sunshine Eldercare | Premium Senior Care & Home Healthcare in Kolkata, India',
    description:
      'Structured senior care, 24/7 emergency response, home healthcare, and retired Army veteran companionship in Kolkata, West Bengal, India.',
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sunshine Eldercare | Premium Senior Care & Home Healthcare in Kolkata, India',
    description:
      'Structured senior care, 24/7 emergency response, home healthcare, and retired Army veteran companionship in Kolkata, India.',
    images: [DEFAULT_OG_IMAGE.url],
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/icon.png', type: 'image/png', sizes: '192x192' },
    ],
    apple: [{ url: '/apple-icon.png', sizes: '180x180', type: 'image/png' }],
    shortcut: '/favicon.ico',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
}

export const viewport: Viewport = {
  themeColor: '#162850',
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const settingsMap = await CmsService.getSettingsMap().catch(() => ({}));
  const organizationJsonLd = buildOrganizationJsonLd();
  return (
    <html
      lang="en-IN"
      className={`${cinzel.variable} ${cormorant.variable} ${forum.variable} ${inter.variable} bg-background`}
    >
      <body className="font-sans antialiased flex flex-col min-h-screen">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
        <Navbar />
        <div className="flex-1 flex flex-col min-w-0">
          {children}
        </div>
        <Footer settings={settingsMap} />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
