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
  { label: 'FAQs', href: '/faqs' },
]

export function Navbar({ isAuthenticated = false }: { isAuthenticated?: boolean }) {
  const pathname = usePathname()
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  // Do not render public marketing navbar inside authenticated portals
  const isPortal = pathname?.startsWith('/admin') || pathname?.startsWith('/dashboard') || pathname?.startsWith('/employee')
  if (isPortal) return null

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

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

        <div className="hidden items-center gap-7 lg:flex">
          {links.map((l) => {
            const isActive = pathname === l.href
            return (
              <Link
                key={l.href}
                href={l.href}
                className={cn(
                  'relative py-1 text-sm font-semibold tracking-wide transition-all',
                  isActive
                    ? 'text-gold underline underline-offset-8 decoration-2'
                    : 'text-foreground/80 hover:text-gold'
                )}
              >
                {l.label}
              </Link>
            )
          })}
          {isAuthenticated ? (
            <Link
              href="/dashboard"
              className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-[3px_3px_0_#B08A4A] transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none active:scale-[0.98]"
            >
              My Portal
            </Link>
          ) : (
            <div className="flex items-center gap-3">
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 text-sm font-semibold text-foreground/80 transition-colors hover:text-gold"
              >
                Sign In
              </Link>
              <Link
                href="/signup"
                className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-[3px_3px_0_#B08A4A] transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none active:scale-[0.98]"
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>

        <button
          onClick={() => setOpen((o) => !o)}
          className={cn(
            'flex min-h-[44px] min-w-[44px] items-center justify-center rounded-sm border border-gold/40 p-2 lg:hidden transition-colors',
            scrolled ? 'text-foreground bg-card/60' : 'text-foreground bg-background/60 backdrop-blur-xs'
          )}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="mobile-menu"
        >
          {open ? <X className="size-6 text-gold" /> : <Menu className="size-6 text-gold" />}
        </button>
      </nav>

      {open && (
        <div id="mobile-menu" className="absolute top-full left-0 w-full border-t border-b-2 border-primary/20 bg-background/95 px-6 py-6 backdrop-blur-md lg:hidden shadow-xl animate-in slide-in-from-top-2 fade-in duration-200">
          <div className="flex flex-col gap-3">
            {links.map((l) => {
              const isActive = pathname === l.href
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    'flex min-h-[44px] items-center rounded-sm px-3 font-serif text-lg font-medium transition-colors',
                    isActive ? 'bg-primary/10 text-primary font-bold' : 'text-foreground/85 hover:text-gold hover:bg-gold/5'
                  )}
                >
                  {l.label}
                </Link>
              )
            })}
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                onClick={() => setOpen(false)}
                className="mt-3 flex min-h-[48px] items-center justify-center rounded-sm bg-primary px-5 py-3 text-center text-sm font-semibold text-primary-foreground shadow-[3px_3px_0_#B08A4A]"
              >
                My Portal
              </Link>
            ) : (
              <div className="flex flex-col gap-3 mt-3 pt-3 border-t border-border/60">
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="flex min-h-[44px] items-center justify-center rounded-sm border-2 border-primary bg-card px-5 py-2.5 text-center text-sm font-semibold text-primary transition-all hover:bg-primary/5 active:scale-[0.98]"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setOpen(false)}
                  className="flex min-h-[48px] items-center justify-center rounded-sm bg-primary px-5 py-2.5 text-center text-sm font-semibold text-primary-foreground shadow-[3px_3px_0_#B08A4A] transition-all hover:bg-primary/95 active:scale-[0.98]"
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
