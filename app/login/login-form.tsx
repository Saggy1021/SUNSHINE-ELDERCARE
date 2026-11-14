'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'

type AuthState = 'idle' | 'submitting' | 'authenticating' | 'redirecting' | 'completed'

export function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [error, setError] = useState<string | null>(null)
  const [state, setState] = useState<AuthState>('idle')

  // Validate callback url to prevent open redirects (including protocol-relative and backslash bypasses)
  const rawCallback = searchParams.get('callbackUrl')
  const isValidCallback = rawCallback && 
    rawCallback.startsWith('/') && 
    !rawCallback.startsWith('//') && 
    !rawCallback.startsWith('/\\')
  
  const callbackUrl = isValidCallback ? rawCallback : '/dashboard'
  const isPending = state !== 'idle'

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isPending) return // Prevent duplicate submission

    setState('submitting')
    setError(null)

    const formData = new FormData(e.currentTarget)
    const email = formData.get('email') as string
    const password = formData.get('password') as string

    try {
      setState('authenticating')
      const result = await signIn('credentials', {
        redirect: false,
        email,
        password,
      })

      if (result?.error || !result?.ok) {
        if (result?.error?.includes('Too many login attempts')) {
          setError("Too many login attempts. Please try again later.")
        } else {
          setError("Invalid email or password.")
        }
        setState('idle')
      } else {
        setState('redirecting')
        router.push(callbackUrl)
        router.refresh()
        // Intentionally keep in redirecting state to prevent button reset during page navigation
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : ''
      if (message.includes('Too many login attempts')) {
        setError("Too many login attempts. Please try again later.")
      } else {
        setError("Invalid email or password.")
      }
      setState('idle')
    }
  }

  const getButtonText = () => {
    switch (state) {
      case 'submitting':
        return 'Submitting...'
      case 'authenticating':
        return 'Verifying credentials...'
      case 'redirecting':
      case 'completed':
        return 'Redirecting to portal...'
      default:
        return 'Sign In'
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" aria-busy={isPending}>
      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-md bg-red-50 p-3.5 text-sm font-semibold text-red-800 border-2 border-red-500/40"
        >
          {error}
        </div>
      )}
      
      <div>
        <label
          htmlFor="email"
          className="mb-1.5 block text-xs uppercase tracking-wider font-bold text-primary"
        >
          Email Address
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          disabled={isPending}
          placeholder="you@example.com"
          className="w-full rounded-md border-2 border-primary/20 bg-background px-4 py-3 font-sans text-base text-foreground outline-none transition-colors focus:border-gold focus:ring-1 focus:ring-gold disabled:opacity-60"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="mb-1.5 block text-xs uppercase tracking-wider font-bold text-primary"
        >
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          disabled={isPending}
          className="w-full rounded-md border-2 border-primary/20 bg-background px-4 py-3 font-sans text-base text-foreground outline-none transition-colors focus:border-gold focus:ring-1 focus:ring-gold disabled:opacity-60"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="mt-2 w-full rounded-md bg-gold px-7 py-3.5 text-base font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150 disabled:opacity-70 disabled:hover:translate-x-0 disabled:hover:translate-y-0 flex items-center justify-center gap-2"
      >
        {isPending && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
        <span>{getButtonText()}</span>
      </button>

      <div className="mt-2 text-center text-sm text-foreground/70">
        Don't have an account?{' '}
        <Link href="/signup" className="font-bold text-primary hover:text-gold transition-colors underline underline-offset-4">
          Sign up
        </Link>
      </div>
    </form>
  )
}
