'use client'

import React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

interface WorkspaceNavLinkProps {
  href: string
  icon: React.ReactNode
  children: React.ReactNode
}

export function WorkspaceNavLink({ href, icon, children }: WorkspaceNavLinkProps) {
  const pathname = usePathname()

  // Strict matching for root paths to prevent them from always highlighting
  const isRootPath = href === '/admin' || href === '/dashboard' || href === '/employee'
  const isActive = isRootPath
    ? pathname === href
    : pathname === href || pathname?.startsWith(`${href}/`)

  return (
    <Link
      href={href}
      className={`group relative flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm transition-colors duration-150 overflow-hidden ${
        isActive
          ? 'bg-gold/15 text-gold font-bold border-l-2 border-gold'
          : 'text-slate-300 hover:text-white hover:bg-white/[0.07] font-medium'
      }`}
    >
      <div className={`flex items-center justify-center shrink-0 transition-colors duration-150 ${isActive ? 'text-gold' : 'text-slate-400 group-hover:text-gold'}`}>
        {icon}
      </div>
      <span className="truncate tracking-wide">{children}</span>
    </Link>
  )
}
