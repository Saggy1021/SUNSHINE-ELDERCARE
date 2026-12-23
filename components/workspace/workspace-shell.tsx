'use client'

import React, { useState, useEffect } from 'react'
import Image from 'next/image'
import { Menu, X, LogOut, ChevronRight } from 'lucide-react'
import { signOut } from 'next-auth/react'
import { usePathname } from 'next/navigation'
import { WorkspaceNavigationProvider, useWorkspaceNavigation } from './workspace-nav-context'

interface WorkspaceShellProps {
  portalName: string
  userDisplay: string
  sidebarNav: React.ReactNode
  children: React.ReactNode
  defaultCollapsed?: boolean
  autoCollapseOnNavigate?: boolean
}

function TopProgressBar() {
  const { isNavigating } = useWorkspaceNavigation()
  const [visible, setVisible] = useState(false)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    let timer1: NodeJS.Timeout
    let timer2: NodeJS.Timeout
    if (isNavigating) {
      setVisible(true)
      setProgress(30)
      timer1 = setTimeout(() => setProgress(70), 200)
      timer2 = setTimeout(() => setProgress(90), 600)
    } else {
      setProgress(100)
      const hideTimer = setTimeout(() => {
        setVisible(false)
        setProgress(0)
      }, 250)
      return () => clearTimeout(hideTimer)
    }
    return () => {
      clearTimeout(timer1)
      clearTimeout(timer2)
    }
  }, [isNavigating])

  if (!visible) return null

  return (
    <div className="fixed top-0 left-0 right-0 z-[100] h-[3px] bg-transparent pointer-events-none">
      <div
        className="h-full bg-gradient-to-r from-[#B08A4A] via-amber-300 to-[#B08A4A] transition-all duration-300 ease-out shadow-[0_0_8px_rgba(176,138,74,0.6)]"
        style={{ width: `${progress}%` }}
      />
    </div>
  )
}

function WorkspaceShellContent({
  portalName,
  userDisplay,
  sidebarNav,
  children,
  defaultCollapsed = false,
  autoCollapseOnNavigate = false,
}: WorkspaceShellProps) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(defaultCollapsed)
  const pathname = usePathname()

  const storageKey = `sunshine.portal.sidebar.collapsed.${portalName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

  // Only restore localStorage collapse preference when defaultCollapsed is not enforced
  useEffect(() => {
    if (defaultCollapsed) {
      setDesktopSidebarCollapsed(true)
      return
    }
    try {
      const saved = window.localStorage.getItem(storageKey)
      if (saved === 'true') {
        setDesktopSidebarCollapsed(true)
      }
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  }, [storageKey, defaultCollapsed])

  // Close mobile drawer on route change; also auto-collapse desktop sidebar when configured (Admin Portal)
  useEffect(() => {
    setMobileSidebarOpen(false)
    if (autoCollapseOnNavigate || defaultCollapsed) {
      setDesktopSidebarCollapsed(true)
    }
  }, [pathname, autoCollapseOnNavigate, defaultCollapsed])

  // Support Escape key to dismiss open drawer/sidebar when auto-collapsed portals are used
  useEffect(() => {
    if (!mobileSidebarOpen && desktopSidebarCollapsed) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSidebarOpen(false)
        if (autoCollapseOnNavigate || defaultCollapsed) {
          setDesktopSidebarCollapsed(true)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileSidebarOpen, desktopSidebarCollapsed, autoCollapseOnNavigate, defaultCollapsed])

  const closeSidebar = () => {
    setMobileSidebarOpen(false)
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setDesktopSidebarCollapsed(true)
    }
  }

  const handleToggleSidebar = () => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      setDesktopSidebarCollapsed((prev) => {
        const next = !prev
        if (!defaultCollapsed) {
          try {
            window.localStorage.setItem(storageKey, next ? 'true' : 'false')
          } catch {
            // Ignore storage errors
          }
        }
        return next
      })
    } else {
      setMobileSidebarOpen((prev) => !prev)
    }
  }

  // Derive a basic page title from pathname
  const pathSegments = (pathname || '').split('/').filter(Boolean)
  const lastSegment = pathSegments[pathSegments.length - 1]
  const pageTitle = lastSegment
    ? lastSegment.charAt(0).toUpperCase() + lastSegment.slice(1).replace(/-/g, ' ')
    : 'Overview'

  return (
    <div className="flex flex-1 min-h-screen min-w-0 overflow-x-clip relative bg-[#FAF9F5] font-sans text-[#172033]">
      <TopProgressBar />

      {/* Mobile overlay backdrop */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0B172B]/80 lg:hidden transition-opacity"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Responsive + Collapsible Sidebar */}
      <aside
        data-desktop-collapsed={desktopSidebarCollapsed ? 'true' : 'false'}
        aria-label={`${portalName} navigation`}
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-gradient-to-b from-[#0F2347] via-[#162850] to-[#0b162c] text-primary-foreground transition-[width,transform,opacity] duration-200 ease-out lg:sticky lg:top-0 lg:h-screen flex flex-col border-r border-white/10 shadow-[8px_0_32px_rgba(11,23,43,0.35)] lg:shadow-none flex-shrink-0 ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } ${
          desktopSidebarCollapsed
            ? 'lg:w-0 lg:overflow-hidden lg:border-r-0 lg:opacity-0 lg:pointer-events-none lg:invisible'
            : 'lg:w-64 lg:translate-x-0 lg:opacity-100'
        }`}
      >
        <div className="flex h-16 flex-shrink-0 items-center px-5 border-b border-white/10 min-w-[16rem]">
          <div className="flex items-center gap-2.5 whitespace-nowrap">
            <div className="h-9 w-9 shrink-0 rounded-full bg-white/95 p-0.5 ring-1 ring-gold/60 overflow-hidden flex items-center justify-center">
              <Image
                src="/images/emblem-nav.webp"
                alt="Sunshine Eldercare"
                width={36}
                height={36}
                quality={90}
                className="size-full object-contain"
              />
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-display text-sm font-bold tracking-[0.14em] text-white">
                SUNSHINE
              </span>
              <span className="mt-0.5 font-mono text-[9px] font-semibold tracking-[0.24em] text-gold uppercase">
                ELDERCARE
              </span>
            </div>
          </div>
          <button
            type="button"
            className="ml-auto text-slate-400 hover:text-white p-1 rounded-md transition-colors cursor-pointer"
            onClick={closeSidebar}
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-4 border-b border-white/10 bg-[#0b162c]/60 min-w-[16rem]">
          <div className="flex items-center justify-between mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-gold/15 text-gold border border-gold/30">
              <span className="h-1.5 w-1.5 rounded-full bg-gold" />
              {portalName}
            </span>
          </div>
          <div className="text-sm font-semibold text-slate-100 truncate tracking-wide" title={userDisplay}>
            {userDisplay}
          </div>
        </div>

        <nav
          onClick={(e) => {
            if ((e.target as HTMLElement)?.closest('a')) {
              setMobileSidebarOpen(false)
              if (autoCollapseOnNavigate || defaultCollapsed) {
                setDesktopSidebarCollapsed(true)
              }
            }
          }}
          className="flex-1 overflow-y-auto px-3.5 py-4 space-y-1.5 custom-scrollbar min-w-[16rem]"
        >
          {sidebarNav}
        </nav>

        <div className="p-4 border-t border-white/10 bg-[#0b162c]/80 min-w-[16rem]">
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="flex w-full items-center gap-3 px-3.5 py-2.5 text-sm font-semibold text-slate-300 rounded-lg hover:bg-white/10 hover:text-gold transition-all duration-150 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        {/* Workspace Header with Crisp Solid Sticky Top Bar (avoids GPU blur stalls during large table scroll) */}
        <header className="h-16 flex-shrink-0 flex items-center gap-4 border-b border-primary/10 bg-card px-4 sm:px-6 lg:px-8 shadow-xs z-20 sticky top-0">
          <button
            type="button"
            onClick={handleToggleSidebar}
            aria-label="Toggle navigation sidebar"
            aria-expanded={mobileSidebarOpen || !desktopSidebarCollapsed}
            title={desktopSidebarCollapsed ? 'Show navigation sidebar' : 'Hide navigation sidebar'}
            className="inline-flex items-center justify-center p-2 -ml-1 rounded-lg text-primary/75 hover:text-primary hover:bg-primary/5 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-colors cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="flex items-center text-sm font-medium text-foreground/60 min-w-0">
            <span className="hidden sm:inline-block shrink-0 font-serif">{portalName}</span>
            <ChevronRight className="h-4 w-4 mx-2 hidden sm:inline-block text-gold/50 shrink-0" />
            <span className="font-display font-bold text-primary truncate tracking-tight">{pageTitle}</span>
          </div>
        </header>

        {/* Scrollable Content Area */}
        <main className="flex-1 min-w-0 bg-[#FAF9F5] p-4 sm:p-6 lg:p-8 relative">
          <div className="w-full max-w-full">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}

export function WorkspaceShell(props: WorkspaceShellProps) {
  return (
    <WorkspaceNavigationProvider>
      <WorkspaceShellContent {...props} />
    </WorkspaceNavigationProvider>
  )
}
