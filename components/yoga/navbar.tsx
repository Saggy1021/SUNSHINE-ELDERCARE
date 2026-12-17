'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Lotus } from './ornaments'

const links = [
  { label: 'About Us', href: '/about-us' },
  { label: 'Services', href: '/services' },
  { label: 'Moments of Care', href: '/moments-of-care' },
  { label: 'Membership', href: '/membership' },
  { label: 'Apps', href: '/apps' },
  { label: 'FAQs', href: '/faqs' },
]

export function Navbar({ isAuthenticated = false }: { isAuthenticated?: boolean }) {
  const pathname = usePathname()
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  // Portal routes have their own workspace navigation header; do not render public marketing navbar
  const isPortal = pathname?.startsWith('/admin') || pathname?.startsWith('/dashboard') || pathname?.startsWith('/employee')

  useEffect(() => {
    if (isPortal) return
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [isPortal])

  if (isPortal) return null

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-all duration-500',
        scrolled
          ? 'border-b border-gold/25 bg-background/85 backdrop-blur-md'
          : 'bg-transparent',
      )}
    >
      <nav className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
        <Link
          href="/"
          className={cn(
            'flex items-center gap-2.5 transition-colors',
            scrolled ? 'text-foreground' : 'text-ivory',
          )}
        >
          <div className="relative h-12 w-[180px] sm:h-14 sm:w-[200px] lg:h-16 lg:w-[220px] max-w-[70vw] shrink-0">
            <Image 
              src="/images/logo-new.png" 
              alt="Sunshine Eldercare Logo"
              fill
              priority
              sizes="(max-width: 640px) 170px, (max-width: 1024px) 200px, 220px"
              className="object-contain object-left" 
            />
          </div>
        </Link>

        <div className="hidden items-center gap-8 lg:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="text-sm font-medium tracking-wide text-gold/90 transition-all hover:text-gold hover:underline hover:underline-offset-4"
            >
              {l.label}
            </Link>
          ))}
          {isAuthenticated ? (
            <Link
              href="/dashboard"
              className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98]"
            >
              My Portal
            </Link>
          ) : (
            <div className="flex items-center gap-4">
              <Link
                href="/login"
                className="text-sm font-medium tracking-wide text-gold/90 transition-all hover:text-gold hover:underline hover:underline-offset-4"
              >
                Sign In
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98]"
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>

        <button
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'lg:hidden transition-colors',
            scrolled ? 'text-gold' : 'text-gold/90',
          )}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="mobile-menu"
        >
          {open ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </nav>

      {open && (
        <div id="mobile-menu" className="absolute top-full left-0 w-full border-t border-gold/20 bg-background/95 px-6 py-6 backdrop-blur-md lg:hidden shadow-lg shadow-black/5 animate-in slide-in-from-top-2 fade-in duration-200">
          <div className="flex flex-col gap-4">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="font-serif text-lg font-medium text-gold/90 transition-colors hover:text-gold"
              >
                {l.label}
              </Link>
            ))}
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                onClick={() => setOpen(false)}
                className="mt-2 rounded-full bg-primary px-5 py-2.5 text-center text-sm font-medium text-primary-foreground"
              >
                My Portal
              </Link>
            ) : (
              <div className="flex flex-col gap-3 mt-2">
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="rounded-full border border-gold/50 px-5 py-2.5 text-center text-sm font-medium text-gold transition-all hover:bg-gold/10 active:scale-[0.98]"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setOpen(false)}
                  className="rounded-full bg-primary px-5 py-2.5 text-center text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 active:scale-[0.98]"
                >
                  Sign Up
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  )
}
