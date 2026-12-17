'use client'

import { useEffect } from 'react'
import Link from 'next/link'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('APPLICATION_ERROR:', error)
  }, [error])

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-6 py-24 bg-background">
      <div className="max-w-lg w-full rounded-2xl border border-gold/30 bg-card p-8 text-center shadow-lg space-y-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-gold">Sunshine Eldercare</p>
        <h1 className="font-display text-2xl font-bold text-foreground">Something went wrong</h1>
        <p className="text-sm text-foreground/70 font-serif">
          We encountered a temporary issue loading this page. Your session and account data remain safe.
        </p>
        {error?.digest && (
          <p className="text-xs font-mono text-muted-foreground">Reference: {error.digest}</p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-lg bg-[#091329] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#162850] transition-colors"
          >
            Try Again
          </button>
          <Link
            href="/"
            className="rounded-lg border border-border px-5 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            Return Home
          </Link>
        </div>
      </div>
    </div>
  )
}
