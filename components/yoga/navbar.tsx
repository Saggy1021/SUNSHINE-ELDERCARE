'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { resetClientAuthCache, useClientAuthStatus } from '@/components/auth/use-client-auth'

const links = [
  { label: 'About Us', href: '/about-us' },
  { label: 'Services', href: '/services' },
  { label: 'Moments of Care', href: '/moments-of-care' },
  { label: 'Membership', href: '/membership' },
  { label: 'Apps', href: '/apps' },
  { label: 'FAQs', href: '/faqs' },
]

export function Navbar({ isAuthenticated: initialAuthenticated = false }: { isAuthenticated?: boolean }) {
  const pathname = usePathname()
  const isAuthenticated = useClientAuthStatus(initialAuthenticated)
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  // Clear cached auth status when traversing login/portal boundaries
  useEffect(() => {
    if (pathname?.startsWith('/login') || pathname?.startsWith('/signup') || pathname?.startsWith('/dashboard') || pathname?.startsWith('/admin')) {
      resetClientAuthCache()
    }
  }, [pathname])

  // Portal routes have their own workspace navigation header; do not render public marketing navbar
  const isPortal =
    pathname?.startsWith('/admin') ||
    pathname?.startsWith('/dashboard') ||
    pathname?.startsWith('/employee') ||
    pathname?.startsWith('/emergencyos')

  useEffect(() => {
    if (isPortal) return
    const onScroll = () => setScrolled(window.scrollY > 40)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [isPortal])

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  if (isPortal) return null

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] px-3 sm:px-6 pt-2.5 sm:pt-4 pointer-events-none'
      )}
    >
      {/* Subtle Top Scroll Reading Hairline (pure CSS scroll timeline) */}
      <div
        aria-hidden="true"
        className="fixed top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-gold via-[#D8C08A] to-gold scroll-progress-bar pointer-events-none z-50"
      />
      <nav
        className={cn(
          'mx-auto flex items-center justify-between gap-3 px-3.5 sm:px-7 py-2.5 sm:py-3 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] pointer-events-auto',
          'glass-dark border border-white/25 shadow-xl',
          scrolled ? 'sm:py-2.5 max-w-5xl shadow-2xl bg-[#162850]/95 border-gold/35' : 'max-w-6xl bg-[#162850]/82'
        )}
      >
        <Link
          href="/"
          aria-label="Sunshine Eldercare Home"
          className="group flex items-center gap-2.5 sm:gap-3 transition-colors shrink-0 min-w-0"
        >
          <div className="relative flex size-9 sm:size-11 shrink-0 items-center justify-center rounded-full bg-white/95 p-0.5 ring-1 ring-gold/70 shadow-xs overflow-hidden transition-transform duration-300 group-hover:scale-[1.03]">
            <Image
              src="/images/emblem-transparent.png"
              alt="Sunshine Eldercare Emblem"
              width={88}
              height={88}
              priority
              quality={100}
              className="size-full object-contain"
            />
          </div>
          <div className="flex flex-col leading-none min-w-0">
            <span className="font-display text-[15px] sm:text-[18px] font-bold tracking-[0.14em] text-ivory transition-colors duration-200 group-hover:text-gold whitespace-nowrap">
              SUNSHINE
            </span>
            <span className="mt-0.5 sm:mt-1 font-mono text-[8.5px] sm:text-[10px] font-semibold tracking-[0.26em] sm:tracking-[0.28em] text-gold uppercase whitespace-nowrap">
              ELDERCARE
            </span>
          </div>
        </Link>

        <div className="hidden items-center gap-5 xl:gap-6 lg:flex">
          {links.map((l) => {
            const isActive = pathname === l.href || (l.href !== '/' && pathname?.startsWith(`${l.href}/`))
            return (
              <Link
                key={l.href}
                href={l.href}
                data-active={isActive ? 'true' : 'false'}
                className={cn(
                  'nav-link-sweep whitespace-nowrap py-1 text-sm font-semibold tracking-wide transition-colors duration-200',
                  isActive
                    ? 'text-gold'
                    : 'text-ivory/90 hover:text-gold'
                )}
              >
                {l.label}
              </Link>
            )
          })}
          {isAuthenticated ? (
            <Link
              href="/dashboard"
              className="cta-sheen inline-flex min-h-[40px] items-center justify-center rounded-sm bg-gold px-5 py-2 text-sm font-bold text-primary shadow-[2px_2px_0_#FAF9F5] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none active:scale-[0.98]"
            >
              My Portal
            </Link>
          ) : (
            <div className="flex items-center gap-4">
              <Link
                href="/login"
                className="nav-link-sweep inline-flex min-h-[40px] items-center justify-center px-3 py-1.5 text-sm font-semibold text-ivory/90 transition-colors duration-200 hover:text-gold"
              >
                Sign In
              </Link>
              <Link
                href="/signup"
                className="cta-sheen inline-flex min-h-[40px] items-center justify-center rounded-sm bg-primary px-5 py-2 text-sm font-bold text-primary-foreground border border-gold/40 shadow-[3px_3px_0_#B08A4A] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[1px_1px_0_#B08A4A] active:scale-[0.98]"
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-sm border border-gold/40 p-2 lg:hidden transition-colors text-ivory bg-primary/40"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="mobile-menu"
        >
          {open ? <X className="size-6 text-gold" /> : <Menu className="size-6 text-gold" />}
        </button>
      </nav>

      {open && (
        <div
          id="mobile-menu"
          className="mx-auto mt-2 max-w-6xl max-h-[calc(100svh-5.5rem)] overflow-y-auto rounded-2xl bg-[#162850]/95 backdrop-blur-xl border border-gold/35 px-5 py-5 lg:hidden shadow-2xl animate-in slide-in-from-top-2 fade-in duration-200 pointer-events-auto"
        >
          <div className="flex flex-col gap-2">
            {links.map((l) => {
              const isActive = pathname === l.href || (l.href !== '/' && pathname?.startsWith(`${l.href}/`))
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    'flex min-h-[44px] items-center rounded-sm px-3 font-serif text-lg font-medium transition-colors',
                    isActive
                      ? 'bg-gold/15 text-gold font-bold border-l-2 border-gold'
                      : 'text-ivory/90 hover:text-gold hover:bg-white/5'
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
                className="mt-3 flex min-h-[48px] items-center justify-center rounded-sm bg-gold px-5 py-3 text-center text-sm font-bold text-primary shadow-[3px_3px_0_#FAF9F5]"
              >
                My Portal
              </Link>
            ) : (
              <div className="flex flex-col gap-3 mt-3 pt-3 border-t border-white/15">
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="flex min-h-[44px] items-center justify-center rounded-sm border border-gold/50 bg-white/5 px-5 py-2.5 text-center text-sm font-semibold text-ivory transition-all hover:bg-white/10 active:scale-[0.98]"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setOpen(false)}
                  className="flex min-h-[48px] items-center justify-center rounded-sm bg-gold px-5 py-2.5 text-center text-sm font-bold text-primary shadow-[3px_3px_0_#FAF9F5] transition-all hover:bg-gold/95 active:scale-[0.98]"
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
