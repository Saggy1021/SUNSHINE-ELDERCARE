'use client'

import React, { useState, useEffect } from 'react'
import { Menu, X, LogOut, ChevronRight } from 'lucide-react'
import { signOut } from 'next-auth/react'
import { usePathname } from 'next/navigation'

interface WorkspaceShellProps {
  portalName: string
  userDisplay: string
  sidebarNav: React.ReactNode
  children: React.ReactNode
}

export function WorkspaceShell({ portalName, userDisplay, sidebarNav, children }: WorkspaceShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const pathname = usePathname()

  // Close sidebar on path change
  useEffect(() => {
    setSidebarOpen(false)
  }, [pathname])

  // Derive a basic page title from pathname
  const pathSegments = (pathname || '').split('/').filter(Boolean)
  const lastSegment = pathSegments[pathSegments.length - 1]
  const pageTitle = lastSegment
    ? lastSegment.charAt(0).toUpperCase() + lastSegment.slice(1).replace(/-/g, ' ')
    : 'Overview'

  return (
    <div className="flex h-screen h-[100dvh] min-h-[100dvh] w-full bg-background font-sans text-foreground overflow-hidden">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0B172B]/80 backdrop-blur-sm lg:hidden transition-opacity"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 h-full bg-gradient-to-b from-[#0F2347]/95 via-[#162850]/95 to-[#0b162c]/95 backdrop-blur-2xl text-primary-foreground transform transition-transform duration-200 ease-in-out lg:translate-x-0 lg:static flex flex-col border-r border-white/10 shadow-[8px_0_32px_rgba(11,23,43,0.35)] lg:shadow-none flex-shrink-0 relative overflow-hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label={`${portalName} navigation`}
      >
        {/* Sidebar Header */}
        <div className="flex h-16 flex-shrink-0 items-center px-6 border-b border-white/10 relative z-10">
          <div className="flex items-center gap-3 text-gold font-display font-bold text-lg">
             <div className="h-8 w-8 rounded-lg bg-gold/20 flex items-center justify-center text-gold border border-gold/40 shadow-[0_0_12px_rgba(176,138,74,0.25)] font-bold text-sm tracking-wider">
               SE
             </div>
             <span className="font-serif tracking-wide text-white">Sunshine Care</span>
          </div>
          <button
            className="ml-auto lg:hidden text-slate-400 hover:text-white p-1 rounded-md transition-colors"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="px-6 py-4 border-b border-white/10 bg-black/20 backdrop-blur-md relative z-10">
          <div className="flex items-center justify-between mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wider uppercase bg-gold/15 text-gold border border-gold/30">
              <span className="h-1.5 w-1.5 rounded-full bg-gold animate-pulse" />
              {portalName}
            </span>
          </div>
          <div className="text-sm font-semibold text-slate-100 truncate tracking-wide" title={userDisplay}>
            {userDisplay}
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-1.5 custom-scrollbar relative z-10">
          {sidebarNav}
        </nav>

        <div className="p-4 border-t border-white/10 bg-black/30 backdrop-blur-md flex-shrink-0 relative z-10">
          <button
            onClick={() => signOut({ callbackUrl: '/login' })}
            className="flex w-full items-center gap-3 px-3.5 py-2.5 text-sm font-semibold text-slate-300 rounded-lg hover:bg-white/10 hover:text-gold transition-all duration-150"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
        {/* Workspace Header with Blurred Sticky Top Bar */}
        <header className="sticky top-0 h-16 flex-shrink-0 flex items-center gap-4 border-b border-primary/10 bg-card/80 backdrop-blur-xl px-4 sm:px-6 lg:px-8 shadow-[0_4px_24px_-4px_rgba(16,30,50,0.06)] z-20">
          <button
            className="lg:hidden text-primary/70 hover:text-primary p-2 rounded-lg hover:bg-primary/5 transition-colors"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open sidebar navigation"
            aria-expanded={sidebarOpen}
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="flex items-center text-sm">
            <span className="hidden sm:inline-block text-xs uppercase tracking-wider font-bold text-foreground/50">{portalName}</span>
            <ChevronRight className="h-4 w-4 mx-2 hidden sm:inline-block text-primary/30" />
            <span className="text-primary font-display font-bold text-base sm:text-lg">{pageTitle}</span>
          </div>
        </header>

        {/* Scrollable Content Area */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden bg-background p-4 sm:p-6 lg:p-8 relative custom-scrollbar">
          <div className="mx-auto max-w-6xl w-full relative z-10">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
