import type { Metadata } from 'next'
import {
  OFFICIAL_COMPANY_NAME,
  OFFICIAL_COMPANY_LEGAL_NAME,
  OFFICIAL_COMPANY_CONTACT_EMAIL,
  OFFICIAL_COMPANY_PHONE,
} from '@/lib/config/business-data'

export const SITE_URL = 'https://www.sunshineeldercare.in'
export const SITE_NAME = OFFICIAL_COMPANY_NAME

export const DEFAULT_OG_IMAGE = {
  url: '/images/bright-sunrise.webp',
  width: 1600,
  height: 893,
  alt: `${OFFICIAL_COMPANY_NAME} — Senior Care & Home Healthcare in Kolkata, India`,
}

interface PublicMetadataOptions {
  title: string
  description: string
  canonicalPath: string
  noIndex?: boolean
}

/** Builds consistent canonical, OpenGraph, and Twitter metadata for public routes. */
export function buildPublicPageMetadata({
  title,
  description,
  canonicalPath,
  noIndex = false,
}: PublicMetadataOptions): Metadata {
  const canonicalUrl = canonicalPath === '/' ? SITE_URL : `${SITE_URL}${canonicalPath}`

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: 'website',
      locale: 'en_IN',
      siteName: SITE_NAME,
      title,
      description,
      url: canonicalUrl,
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [DEFAULT_OG_IMAGE.url],
    },
    ...(noIndex ? { robots: { index: false, follow: false } } : {}),
  }
}

/** Builds authoritative Organization, LocalBusiness/MedicalBusiness, and WebSite JSON-LD. */
export function buildOrganizationJsonLd() {
  const kolkataAddress = {
    '@type': 'PostalAddress',
    streetAddress: '1/67 Naktala, N.S.C Bose Road',
    addressLocality: 'Kolkata',
    addressRegion: 'West Bengal',
    postalCode: '700047',
    addressCountry: 'IN',
  }

  const areaServed = [
    { '@type': 'City', name: 'Kolkata' },
    { '@type': 'State', name: 'West Bengal' },
    { '@type': 'Country', name: 'India' },
  ]

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: OFFICIAL_COMPANY_NAME,
        legalName: OFFICIAL_COMPANY_LEGAL_NAME,
        url: SITE_URL,
        logo: {
          '@type': 'ImageObject',
          url: `${SITE_URL}/icon.png`,
          width: 192,
          height: 192,
        },
        email: OFFICIAL_COMPANY_CONTACT_EMAIL,
        telephone: OFFICIAL_COMPANY_PHONE,
        address: kolkataAddress,
        areaServed,
      },
      {
        '@type': ['LocalBusiness', 'MedicalBusiness'],
        '@id': `${SITE_URL}/#localbusiness`,
        name: OFFICIAL_COMPANY_NAME,
        description:
          'Structured senior care, 24/7 emergency coordination, home healthcare, and retired Army veteran companionship services in Kolkata, West Bengal, India.',
        url: SITE_URL,
        image: `${SITE_URL}/images/bright-sunrise.webp`,
        telephone: OFFICIAL_COMPANY_PHONE,
        email: OFFICIAL_COMPANY_CONTACT_EMAIL,
        address: kolkataAddress,
        areaServed,
        parentOrganization: {
          '@id': `${SITE_URL}/#organization`,
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        name: OFFICIAL_COMPANY_NAME,
        url: SITE_URL,
        inLanguage: 'en-IN',
        publisher: {
          '@id': `${SITE_URL}/#organization`,
        },
      },
    ],
  }
}
