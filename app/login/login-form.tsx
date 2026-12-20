'use client'

import { useState, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { Loader2, Eye, EyeOff } from 'lucide-react'
import { requestLoginOtp } from '@/app/actions/auth'

type AuthState = 'idle' | 'submitting' | 'authenticating' | 'redirecting' | 'completed'

async function executeCredentialsSignIn(payload: Record<string, string>) {
  let result = await signIn('credentials', {
    redirect: false,
    ...payload,
  });

  // Recover transparently once if a stale/rotated CSRF cookie caused MissingCSRF on first submit
  if (result?.error === 'MissingCSRF' || result?.code === 'MissingCSRF') {
    await fetch('/api/auth/csrf', { cache: 'no-store' }).catch(() => null);
    result = await signIn('credentials', {
      redirect: false,
      ...payload,
    });
  }

  return result;
}

export function LoginForm() {
  const searchParams = useSearchParams()
  const [authMode, setAuthMode] = useState<'password' | 'otp'>('password')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [state, setState] = useState<AuthState>('idle')
  const [showPassword, setShowPassword] = useState(false)

  // Password reset success banner
  const isResetSuccess = searchParams.get('reset') === 'success'

  // OTP-specific states
  const [otpEmail, setOtpEmail] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [cooldown, setCooldown] = useState(0)

  // Validate callback url to prevent open redirects (including protocol-relative and backslash bypasses)
  const rawCallback = searchParams.get('callbackUrl')
  const isValidCallback = rawCallback && 
    rawCallback.startsWith('/') && 
    !rawCallback.startsWith('//') && 
    !rawCallback.startsWith('/\\')
  
  const callbackUrl = isValidCallback ? rawCallback : '/api/auth/landing'
  const isPending = state !== 'idle'

  // Handle cooldown timer
  useEffect(() => {
    if (cooldown <= 0) return
    const timer = setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldown])

  // Password submission
  const handlePasswordSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isPending) return

    setState('submitting')
    setError(null)
    setSuccess(null)

    const formData = new FormData(e.currentTarget)
    const email = formData.get('email') as string
    const password = formData.get('password') as string

    try {
      setState('authenticating')
      const result = await executeCredentialsSignIn({
        email,
        password,
        authType: 'password',
      })

      if (result?.error || !result?.ok) {
        if (result?.error?.includes('Too many login attempts')) {
          setError("Too many login attempts. Please try again later.")
        } else if (result?.error === 'Configuration' || result?.error === 'Default') {
          setError("Unable to complete sign-in right now. Please try again.")
        } else {
          setError("Invalid email or password.")
        }
        setState('idle')
      } else {
        setState('redirecting')
        window.location.assign(callbackUrl)
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : ''
      if (message.includes('Too many login attempts')) {
        setError("Too many login attempts. Please try again later.")
      } else {
        setError("Unable to connect to authentication service. Please try again.")
      }
      setState('idle')
    }
  }

  // Request OTP
  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!otpEmail || cooldown > 0 || isPending) return

    setState('submitting')
    setError(null)
    setSuccess(null)

    try {
      const res = await requestLoginOtp(otpEmail)
      if (res.success) {
        setOtpSent(true)
        setSuccess(res.message || "A 6-digit login code has been sent to your email.")
        setCooldown(60)
      } else {
        setError(res.error || "Failed to send login code. Please try again.")
      }
    } catch (err: any) {
      setError(err?.message || "Failed to send login code.")
    } finally {
      setState('idle')
    }
  }

  // Verify OTP submission
  const handleOtpVerifySubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!otpEmail || otpCode.length !== 6 || isPending) return

    setState('authenticating')
    setError(null)
    setSuccess(null)

    try {
      const result = await executeCredentialsSignIn({
        email: otpEmail,
        otp: otpCode,
        authType: 'otp',
      })

      if (result?.error || !result?.ok) {
        if (result?.error?.includes('expired')) {
          setError("Your login code has expired. Please request a new code.")
        } else if (result?.error?.includes('Too many')) {
          setError("Too many attempts. Your code was invalidated. Please request a new code.")
        } else if (result?.error === 'Configuration' || result?.error === 'Default') {
          setError("Unable to complete verification right now. Please try again.")
        } else {
          setError("Invalid login code. Please verify the 6-digit code and try again.")
        }
        setState('idle')
      } else {
        setState('redirecting')
        window.location.assign(callbackUrl)
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : ''
      if (message.includes('expired')) {
        setError("Your login code has expired. Please request a new code.")
      } else if (message.includes('Too many')) {
        setError("Too many attempts. Your code was invalidated. Please request a new code.")
      } else {
        setError("Unable to connect to authentication service. Please try again.")
      }
      setState('idle')
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Auth Mode Toggle */}
      <div className="grid grid-cols-2 rounded-md bg-secondary/80 p-1 border-2 border-primary/15">
        <button
          type="button"
          onClick={() => {
            setAuthMode('password')
            setError(null)
            setSuccess(null)
          }}
          className={`rounded-sm py-2 text-xs uppercase tracking-wider font-bold transition-all ${
            authMode === 'password'
              ? 'bg-primary text-primary-foreground shadow-[2px_2px_0_#B08A4A]'
              : 'text-foreground/70 hover:text-primary'
          }`}
        >
          Password
        </button>
        <button
          type="button"
          onClick={() => {
            setAuthMode('otp')
            setError(null)
            setSuccess(null)
          }}
          className={`rounded-sm py-2 text-xs uppercase tracking-wider font-bold transition-all ${
            authMode === 'otp'
              ? 'bg-primary text-primary-foreground shadow-[2px_2px_0_#B08A4A]'
              : 'text-foreground/70 hover:text-primary'
          }`}
        >
          Email OTP
        </button>
      </div>

      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-md bg-red-50 p-3.5 text-sm font-semibold text-red-800 border-2 border-red-500/40"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-800 border-2 border-emerald-600/30"
        >
          {success}
        </div>
      )}

      {isResetSuccess && !error && !success && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-md bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-800 border-2 border-emerald-600/30"
        >
          Your password has been reset successfully. Please sign in with your new password.
        </div>
      )}

      {authMode === 'password' ? (
        /* PASSWORD LOGIN FORM */
        <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-5" aria-busy={isPending}>
          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-xs uppercase tracking-wider font-bold text-primary"
            >
              Email Address <span className="text-red-600">*</span>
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
              Password <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                disabled={isPending}
                className="w-full rounded-md border-2 border-primary/20 bg-background px-4 py-3 pr-11 font-sans text-base text-foreground outline-none transition-colors focus:border-gold focus:ring-1 focus:ring-gold disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={isPending}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-foreground/50 hover:text-primary focus:outline-none focus:ring-2 focus:ring-gold/40 rounded-md transition-colors disabled:opacity-50"
                aria-label={showPassword ? "Hide password" : "Show password"}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
            <div className="flex justify-end mt-1.5">
              <Link
                href="/forgot-password"
                className="text-xs sm:text-sm font-bold text-primary hover:text-gold transition-colors underline underline-offset-4 focus:outline-none focus:ring-2 focus:ring-gold/40 rounded"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="mt-2 w-full rounded-md bg-gold px-7 py-3.5 text-base font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150 disabled:opacity-70 disabled:hover:translate-x-0 disabled:hover:translate-y-0 flex items-center justify-center gap-2"
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
            <span>{isPending ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>
      ) : (
        /* OTP LOGIN FORM */
        <div>
          {!otpSent ? (
            <form onSubmit={handleRequestOtp} className="flex flex-col gap-5" aria-busy={isPending}>
              <div>
                <label
                  htmlFor="otpEmail"
                  className="mb-1.5 block text-xs uppercase tracking-wider font-bold text-primary"
                >
                  Email Address <span className="text-red-600">*</span>
                </label>
                <input
                  id="otpEmail"
                  name="otpEmail"
                  type="email"
                  required
                  disabled={isPending}
                  value={otpEmail}
                  onChange={(e) => setOtpEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-md border-2 border-primary/20 bg-background px-4 py-3 font-sans text-base text-foreground outline-none transition-colors focus:border-gold focus:ring-1 focus:ring-gold disabled:opacity-60"
                />
              </div>

              <button
                type="submit"
                disabled={isPending || !otpEmail}
                className="mt-2 w-full rounded-md bg-gold px-7 py-3.5 text-base font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150 disabled:opacity-70 disabled:hover:translate-x-0 disabled:hover:translate-y-0 flex items-center justify-center gap-2"
              >
                {isPending && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
                <span>{isPending ? 'Sending Code...' : 'Send Login Code'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleOtpVerifySubmit} className="flex flex-col gap-5" aria-busy={isPending}>
              <div className="flex items-center justify-between text-xs text-foreground/70">
                <span>Code sent to <strong>{otpEmail}</strong></span>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    setOtpSent(false)
                    setOtpCode('')
                    setError(null)
                    setSuccess(null)
                  }}
                  className="text-primary hover:text-gold underline underline-offset-4 font-bold"
                >
                  Change email
                </button>
              </div>

              <div>
                <label
                  htmlFor="otpCode"
                  className="mb-1.5 block text-xs uppercase tracking-wider font-bold text-primary"
                >
                  6-Digit Login Code <span className="text-red-600">*</span>
                </label>
                <input
                  id="otpCode"
                  name="otpCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  disabled={isPending}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••••"
                  className="w-full rounded-md border-2 border-primary/20 bg-background px-4 py-3 text-center text-2xl font-mono tracking-[0.5em] text-primary outline-none transition-colors focus:border-gold focus:ring-1 focus:ring-gold disabled:opacity-60"
                />
                <p className="mt-1 text-xs text-foreground/60">Code expires in 5 minutes.</p>
              </div>

              <button
                type="submit"
                disabled={isPending || otpCode.length !== 6}
                className="mt-2 w-full rounded-md bg-gold px-7 py-3.5 text-base font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150 disabled:opacity-70 disabled:hover:translate-x-0 disabled:hover:translate-y-0 flex items-center justify-center gap-2"
              >
                {isPending && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
                <span>{isPending ? 'Verifying...' : 'Verify & Sign In'}</span>
              </button>

              <div className="text-center">
                <button
                  type="button"
                  disabled={isPending || cooldown > 0}
                  onClick={() => handleRequestOtp()}
                  className="text-sm font-bold text-primary hover:text-gold underline underline-offset-4 disabled:opacity-50 disabled:no-underline"
                >
                  {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend Code'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <div className="mt-2 text-center text-sm text-foreground/70">
        Don&apos;t have an account?{' '}
        <Link
          href={rawCallback ? `/signup?callbackUrl=${encodeURIComponent(callbackUrl)}` : '/signup'}
          className="font-bold text-primary hover:text-gold transition-colors underline underline-offset-4"
        >
          Sign up
        </Link>
      </div>
    </div>
  )
}
