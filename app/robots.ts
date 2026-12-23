import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/seo'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin',
          '/admin/*',
          '/member',
          '/member/*',
          '/dashboard',
          '/dashboard/*',
          '/employee',
          '/employee/*',
          '/emergencyos',
          '/emergencyos/*',
          '/api/*',
          '/checkout',
          '/checkout/*',
          '/login',
          '/signup',
          '/verify-email',
          '/forgot-password',
          '/reset-password',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}
