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
      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-md text-sm transition-all duration-150 ${
        isActive
          ? 'bg-white/10 text-gold font-bold border-l-2 border-gold shadow-xs'
          : 'text-slate-300 hover:bg-white/5 hover:text-white font-medium'
      }`}
    >
      <div className={`flex items-center justify-center shrink-0 ${isActive ? 'text-gold' : 'text-slate-400'}`}>
        {icon}
      </div>
      <span className="truncate">{children}</span>
    </Link>
  )
}
