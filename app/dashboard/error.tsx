'use client'

import { useEffect } from 'react'
import Link from 'next/link'

export default function MemberDashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('MEMBER_PORTAL_ERROR:', error)
  }, [error])

  return (
    <div className="max-w-xl mx-auto my-12 rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm space-y-4">
      <p className="text-xs font-semibold uppercase tracking-widest text-[#B08A4A]">Member Portal</p>
      <h2 className="text-xl font-bold text-[#091329]">Unable to load portal section</h2>
      <p className="text-sm text-slate-600">
        A temporary connection issue interrupted loading your portal data. Please retry or navigate to another section.
      </p>
      {error?.digest && (
        <p className="text-xs font-mono text-slate-400">Error Ref: {error.digest}</p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-lg bg-[#091329] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#162850] transition-colors"
        >
          Retry
        </button>
        <Link
          href="/membership"
          className="rounded-lg border border-slate-200 px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
        >
          Browse Plans
        </Link>
      </div>
    </div>
  )
}
