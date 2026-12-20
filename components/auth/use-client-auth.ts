'use client'

import { useEffect, useState } from 'react'

let cachedAuthenticated: boolean | null = null
let inFlightSessionCheck: Promise<boolean> | null = null

async function fetchSessionStatus(): Promise<boolean> {
  if (cachedAuthenticated !== null) {
    return cachedAuthenticated
  }
  if (!inFlightSessionCheck) {
    inFlightSessionCheck = fetch('/api/auth/session', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const authed = Boolean(data?.user?.id || data?.user?.email)
        cachedAuthenticated = authed
        return authed
      })
      .catch(() => false)
      .finally(() => {
        inFlightSessionCheck = null
      })
  }
  return inFlightSessionCheck
}

export function resetClientAuthCache() {
  cachedAuthenticated = null
}

/**
 * Lightweight client-side session check used on public marketing/catalog pages
 * so RootLayout and public routes remain statically cacheable at the CDN edge.
 */
export function useClientAuthStatus(initialValue: boolean = false): boolean {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(
    () => (initialValue ? true : cachedAuthenticated ?? false)
  )

  useEffect(() => {
    if (initialValue) {
      cachedAuthenticated = true
      setIsAuthenticated(true)
      return
    }
    let active = true
    fetchSessionStatus().then((authed) => {
      if (active && authed !== isAuthenticated) {
        setIsAuthenticated(authed)
      }
    })
    return () => {
      active = false
    }
  }, [initialValue, isAuthenticated])

  return isAuthenticated
}
