'use client'

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { verifyEmail, resendVerificationEmail } from '@/app/actions/auth'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'

type VerifyState = 'idle' | 'verifying' | 'redirecting' | 'completed'

export function VerifyEmailForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const email = searchParams.get('email') || ''
  const callbackUrl = searchParams.get('callbackUrl') || '/login'
  
  const [otp, setOtp] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [state, setState] = useState<VerifyState>('idle')
  const [cooldown, setCooldown] = useState(0)

  const isPending = state !== 'idle'

  useEffect(() => {
    if (cooldown > 0) {
      const timer = setTimeout(() => setCooldown(cooldown - 1), 1000)
      return () => clearTimeout(timer)
    }
  }, [cooldown])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isPending || !email) {
      if (!email) setError("Email address is missing. Please sign up again.")
      return
    }

    setState('verifying')
    setError(null)
    setSuccess(null)

    try {
      const result = await verifyEmail(email, otp)

      if (result.success) {
        setState('redirecting')
        setSuccess("Email verified successfully! Redirecting...")
        setTimeout(() => {
          router.push(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`)
        }, 1200)
      } else {
        setError(result.error || "Invalid or expired OTP.")
        setState('idle')
      }
    } catch (err) {
      setError("An unexpected error occurred.")
      setState('idle')
    }
  }

  const handleResend = async () => {
    if (cooldown > 0 || !email) return
    setError(null)
    setSuccess(null)
    
    try {
      const result = await resendVerificationEmail(email)
      if (result.success) {
        setSuccess("A new OTP has been sent to your email.")
        setCooldown(60)
      } else {
        setError(result.error || "Failed to resend OTP.")
      }
    } catch (err) {
      setError("An unexpected error occurred.")
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <div className="rounded-md bg-red-50 p-3.5 text-sm font-semibold text-red-800 border-2 border-red-500/40">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-md bg-sage/15 p-3.5 text-sm font-semibold text-primary border-2 border-sage">
          {success}
        </div>
      )}

      {email && (
        <div className="text-center text-xs font-mono font-bold text-primary bg-primary/5 p-2.5 rounded-md border border-primary/10">
          VERIFYING: {email}
        </div>
      )}
      
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div>
          <label htmlFor="otp" className="mb-2 block text-xs uppercase tracking-wider font-bold text-primary text-center">
            Enter 6-Digit Code
          </label>
          <input
            id="otp"
            name="otp"
            type="text"
            required
            maxLength={6}
            pattern="\d{6}"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            placeholder="000000"
            className="w-full text-center tracking-[0.5em] text-3xl font-mono font-bold rounded-md border-2 border-primary/25 bg-background px-4 py-3 text-primary outline-none transition-colors focus:border-gold focus:ring-1 focus:ring-gold"
          />
        </div>

        <button
          type="submit"
          disabled={isPending || otp.length !== 6 || !email}
          className="mt-2 w-full rounded-md bg-gold px-7 py-3.5 text-sm font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150 disabled:opacity-60 disabled:hover:translate-x-0 disabled:hover:translate-y-0 flex items-center justify-center gap-2"
        >
          {isPending && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
          <span>
            {state === 'verifying'
              ? 'Verifying code...'
              : state === 'redirecting'
              ? 'Redirecting to login...'
              : 'Confirm & Verify'}
          </span>
        </button>
      </form>

      <div className="mt-2 text-center text-xs text-foreground/70">
        Didn't receive the code?{' '}
        <button 
          onClick={handleResend}
          disabled={cooldown > 0 || !email}
          className="font-bold text-primary hover:text-gold transition-colors underline disabled:opacity-50 disabled:no-underline"
        >
          {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
        </button>
      </div>

      <div className="text-center text-xs text-foreground/70">
        <Link href="/signup" className="font-semibold text-primary hover:text-gold transition-colors underline underline-offset-4">
          Return to Sign Up
        </Link>
      </div>
    </div>
  )
}
