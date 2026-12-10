'use client'

import React, { useState, useEffect } from 'react'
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
          className="fixed inset-0 z-40 bg-[#091329]/60 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Responsive + Collapsible Sidebar */}
      <aside
        data-desktop-collapsed={desktopSidebarCollapsed ? 'true' : 'false'}
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#091329] text-white transition-[width,transform,opacity] duration-200 ease-in-out lg:sticky lg:top-0 lg:h-screen flex flex-col border-r border-[#162850] shadow-xl lg:shadow-none flex-shrink-0 ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } ${
          desktopSidebarCollapsed
            ? 'lg:w-0 lg:overflow-hidden lg:border-r-0 lg:opacity-0 lg:pointer-events-none lg:invisible'
            : 'lg:w-64 lg:translate-x-0 lg:opacity-100'
        }`}
      >
        <div className="flex h-16 flex-shrink-0 items-center px-6 border-b border-[#162850] min-w-[16rem]">
          <div className="flex items-center gap-3 text-[#B08A4A] font-serif font-bold text-lg whitespace-nowrap">
             <div className="h-8 w-8 rounded bg-[#162850] flex items-center justify-center text-[#B08A4A] border border-[#B08A4A]/30">
               S
             </div>
             Sunshine Care
          </div>
          <button
            type="button"
            className="ml-auto text-slate-400 hover:text-white cursor-pointer"
            onClick={closeSidebar}
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-5 border-b border-[#162850] bg-[#091329] min-w-[16rem]">
          <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold mb-1.5">{portalName}</div>
          <div className="text-sm font-medium text-slate-200 truncate">{userDisplay}</div>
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
          className="flex-1 overflow-y-auto px-4 py-4 space-y-1 min-w-[16rem]"
        >
          {sidebarNav}
        </nav>

        <div className="p-4 border-t border-[#162850] bg-[#0a152e] min-w-[16rem]">
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="flex w-full items-center gap-3 px-3 py-2 text-sm font-medium text-slate-400 rounded-md hover:bg-[#162850] hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        {/* Workspace Header */}
        <header className="h-16 flex-shrink-0 flex items-center gap-4 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 lg:px-8 shadow-sm z-20 sticky top-0">
          <button
            type="button"
            onClick={handleToggleSidebar}
            aria-label="Toggle navigation sidebar"
            aria-expanded={mobileSidebarOpen || !desktopSidebarCollapsed}
            title={desktopSidebarCollapsed ? 'Show navigation sidebar' : 'Hide navigation sidebar'}
            className="inline-flex items-center justify-center p-2 -ml-1 rounded-lg text-slate-600 hover:text-[#091329] hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#091329]/20 transition-colors cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="flex items-center text-sm font-medium text-[#64748B] min-w-0">
            <span className="hidden sm:inline-block shrink-0">{portalName}</span>
            <ChevronRight className="h-4 w-4 mx-2 hidden sm:inline-block text-[#E2E8F0] shrink-0" />
            <span className="text-[#162850] font-semibold truncate">{pageTitle}</span>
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
