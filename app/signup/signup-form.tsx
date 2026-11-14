'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { registerUser } from '@/app/actions/auth'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'

type SignupState = 'idle' | 'submitting' | 'redirecting' | 'completed'

export function SignupForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [error, setError] = useState<string | null>(null)
  const [state, setState] = useState<SignupState>('idle')
  const [sameAsSponsor, setSameAsSponsor] = useState(false)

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
    if (isPending) return

    setState('submitting')
    setError(null)

    const formData = new FormData(e.currentTarget)
    const email = formData.get('email') as string
    const password = formData.get('password') as string

    if (sameAsSponsor) {
      formData.set('emergencyContactName', formData.get('sponsorName') as string || '')
      formData.set('emergencyContactRelationship', formData.get('sponsorRelationship') as string || '')
      formData.set('emergencyContactMobile', formData.get('sponsorMobile') as string || '')
      formData.set('emergencyContactOther', formData.get('sponsorOther') as string || '')
      formData.set('emergencyContactEmail', formData.get('sponsorEmail') as string || '')
    }

    try {
      const result = await registerUser(formData)

      if (!result.success) {
        setError(result.error || "Failed to create account")
        setState('idle')
        return
      }

      // Redirect to OTP verification page and keep in redirecting state
      setState('redirecting')
      router.push(`/verify-email?email=${encodeURIComponent(email)}&callbackUrl=${encodeURIComponent(callbackUrl)}`)
    } catch (err) {
      setError("An unexpected error occurred.")
      setState('idle')
    }
  }

  const getButtonText = () => {
    switch (state) {
      case 'submitting':
        return 'Creating Account...'
      case 'redirecting':
      case 'completed':
        return 'Redirecting to verification...'
      default:
        return 'Submit Registration'
    }
  }

  const inputClasses = "w-full rounded-md border-2 border-primary/20 bg-background px-4 py-2.5 font-sans text-base text-foreground outline-none transition-colors focus:border-gold focus:ring-1 focus:ring-gold"
  const labelClasses = "mb-1.5 block text-xs uppercase tracking-wider font-bold text-primary"
  const sectionHeaderClasses = "font-display text-lg font-bold text-primary border-b-2 border-primary/10 pb-2"

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 w-full" aria-busy={isPending}>
      {error && (
        <div className="rounded-md bg-red-50 p-3.5 text-sm font-semibold text-red-800 border-2 border-red-500/40">
          {error}
        </div>
      )}

      {/* Account Info */}
      <div className="space-y-4">
        <h3 className={sectionHeaderClasses}>Account Login</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClasses}>Email Address *</label>
            <input name="email" type="email" required className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Password *</label>
            <input name="password" type="password" required minLength={8} className={inputClasses} />
          </div>
        </div>
      </div>

      {/* SECTION A: MEMBER DETAILS */}
      <div className="space-y-4">
        <h3 className={sectionHeaderClasses}>Section A: Member Details</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClasses}>First Name *</label>
            <input name="firstName" type="text" required className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Surname / Last Name *</label>
            <input name="lastName" type="text" required className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>ID Proof Type</label>
            <select name="idProofType" className={inputClasses}>
              <option value="">Select ID Proof</option>
              <option value="Voter ID">Voter ID</option>
              <option value="Passport">Passport</option>
              <option value="PAN">PAN</option>
              <option value="Driving Licence">Driving Licence</option>
            </select>
          </div>
          <div>
            <label className={labelClasses}>ID Proof Number</label>
            <input name="idProofNumber" type="text" className={inputClasses} />
          </div>
          <div className="md:col-span-2">
            <label className={labelClasses}>Upload ID Proof (Max 2MB)</label>
            <input name="idProofFile" type="file" accept=".pdf,image/jpeg,image/png" className={inputClasses} />
            <p className="mt-1 text-xs text-foreground/60">Accepted formats: PDF, JPEG, PNG. Size limit: 2MB.</p>
          </div>
          <div>
            <label className={labelClasses}>Date of Birth *</label>
            <input name="dateOfBirth" type="date" required className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Gender *</label>
            <select name="gender" required className={inputClasses}>
              <option value="">Select Gender</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className={labelClasses}>Service Address *</label>
            <textarea name="serviceAddress" required rows={2} className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Nearest Landmark</label>
            <input name="nearestLandmark" type="text" className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Primary Mobile Number *</label>
            <input name="mobileNumber" type="tel" required className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Alternate Number</label>
            <input name="alternateNumber" type="tel" className={inputClasses} />
          </div>
        </div>
      </div>

      {/* SECTION B: HEALTH / MEDICAL INFORMATION */}
      <div className="space-y-4">
        <h3 className={sectionHeaderClasses}>Section B: Health / Medical Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className={labelClasses}>Existing Medical Conditions (Optional)</label>
            <textarea name="medicalConditions" rows={3} placeholder="Please list any existing medical conditions..." className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Blood Group *</label>
            <input name="bloodGroup" type="text" required placeholder="e.g., O+" className={inputClasses} />
          </div>
        </div>
      </div>

      {/* SECTION C: HEALTH INSURANCE */}
      <div className="space-y-4">
        <h3 className={sectionHeaderClasses}>Section C: Health Insurance</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClasses}>Insurance Provider</label>
            <input name="insuranceProvider" type="text" className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Card / Policy Number</label>
            <input name="policyNumber" type="text" className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Coverage Amount</label>
            <input name="coverageAmount" type="text" className={inputClasses} />
          </div>
        </div>
      </div>

      {/* SECTION D: SPONSOR DETAILS */}
      <div className="space-y-4">
        <h3 className={sectionHeaderClasses}>Section D: Sponsor Details</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClasses}>Sponsor Name *</label>
            <input name="sponsorName" type="text" required className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Relationship *</label>
            <input name="sponsorRelationship" type="text" required className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Primary Mobile *</label>
            <input name="sponsorMobile" type="tel" required className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Other Contact</label>
            <input name="sponsorOther" type="tel" className={inputClasses} />
          </div>
          <div className="md:col-span-2">
            <label className={labelClasses}>Email</label>
            <input name="sponsorEmail" type="email" className={inputClasses} />
          </div>
        </div>
      </div>

      {/* SECTION E: EMERGENCY CONTACT */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b-2 border-primary/10 pb-2 gap-2">
          <h3 className="font-display text-lg font-bold text-primary">Section E: Emergency Contact</h3>
          <label className="flex items-center gap-2 cursor-pointer">
            <input 
              type="checkbox" 
              checked={sameAsSponsor}
              onChange={(e) => setSameAsSponsor(e.target.checked)}
              className="h-4 w-4 rounded-xs border-primary text-gold focus:ring-gold"
            />
            <span className="text-xs font-semibold text-primary">Same as Sponsor Details</span>
          </label>
        </div>
        
        {!sameAsSponsor && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClasses}>Contact Name *</label>
              <input name="emergencyContactName" type="text" required={!sameAsSponsor} className={inputClasses} />
            </div>
            <div>
              <label className={labelClasses}>Relationship *</label>
              <input name="emergencyContactRelationship" type="text" required={!sameAsSponsor} className={inputClasses} />
            </div>
            <div>
              <label className={labelClasses}>Primary Mobile *</label>
              <input name="emergencyContactMobile" type="tel" required={!sameAsSponsor} className={inputClasses} />
            </div>
            <div>
              <label className={labelClasses}>Other Contact</label>
              <input name="emergencyContactOther" type="tel" className={inputClasses} />
            </div>
            <div className="md:col-span-2">
              <label className={labelClasses}>Email</label>
              <input name="emergencyContactEmail" type="email" className={inputClasses} />
            </div>
          </div>
        )}
      </div>

      {/* SECTION F: MEDICAL ALERT / HOSPITAL AUTHORIZATION */}
      <div className="space-y-4">
        <h3 className={sectionHeaderClasses}>Section F: Medical Alert / Hospital Auth</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={labelClasses}>Hospital for SOS</label>
            <input name="hospitalForSos" type="text" className={inputClasses} />
          </div>
          <div>
            <label className={labelClasses}>Nominee Local Contact Number</label>
            <input name="nomineeLocalContact" type="tel" className={inputClasses} />
          </div>
          <div className="md:col-span-2 mt-2">
            <label className="flex items-start gap-3 cursor-pointer">
              <input name="shiftAuthorization" type="checkbox" className="mt-1 h-4 w-4 rounded-xs border-primary text-gold focus:ring-gold" />
              <span className="text-xs text-foreground/80 leading-relaxed">
                I authorize Sunshine Eldercare personnel to shift the member to a hospital recommended by Sunshine Eldercare or chosen by the member in case of an emergency.
              </span>
            </label>
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="mt-4 w-full rounded-md bg-gold px-7 py-3.5 text-sm font-bold text-primary shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150 disabled:opacity-70 disabled:hover:translate-x-0 disabled:hover:translate-y-0 flex items-center justify-center gap-2"
      >
        {isPending && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
        <span>{getButtonText()}</span>
      </button>

      <div className="mt-2 text-center text-sm text-foreground/70">
        Already have an account?{' '}
        <Link href="/login" className="font-bold text-primary hover:text-gold transition-colors underline underline-offset-4">
          Sign in
        </Link>
      </div>
    </form>
  )
}
