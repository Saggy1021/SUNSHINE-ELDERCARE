'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { registerUser } from '@/app/actions/auth'
import { signIn } from 'next-auth/react'
import Link from 'next/link'
import {
  decodeAddOnConfigParam,
  encodeAddOnConfigParam,
  extractSubscriptionParamsFromCallback,
} from '@/lib/services/add-ons/selection-helpers'

export function SignupForm({ addOns = [] }: { addOns?: any[] }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [sameAsSponsor, setSameAsSponsor] = useState(false)

  // Validate callback url to prevent open redirects (including protocol-relative and backslash bypasses)
  const rawCallback = searchParams.get('callbackUrl')
  const isValidCallback = rawCallback && 
    rawCallback.startsWith('/') && 
    !rawCallback.startsWith('//') && 
    !rawCallback.startsWith('/\\')
  
  const baseCallbackUrl = isValidCallback ? rawCallback : '/dashboard'
  const callbackCtx = extractSubscriptionParamsFromCallback(baseCallbackUrl)
  const directSelections = decodeAddOnConfigParam(
    searchParams.get('addOnConfig'),
    searchParams.get('addOns')
  )
  const initialSelections =
    callbackCtx.selections.length > 0 ? callbackCtx.selections : directSelections

  const carriedPlanSlug = callbackCtx.planSlug || searchParams.get('plan')
  const carriedVariant = callbackCtx.variant || searchParams.get('variant')?.toUpperCase() || null
  const carriedDuration =
    callbackCtx.duration ||
    (searchParams.get('duration') ? parseInt(searchParams.get('duration')!, 10) : null)

  const [selectedAddOns, setSelectedAddOns] = useState<string[]>(() =>
    initialSelections.map((s) => s.addOnId)
  )
  const [addOnDurations, setAddOnDurations] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {}
    for (const s of initialSelections) {
      if (s.durationMonths) init[s.addOnId] = s.durationMonths
    }
    return init
  })
  const [addOnQuantities, setAddOnQuantities] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {}
    for (const s of initialSelections) {
      if (s.quantity && s.quantity > 1) init[s.addOnId] = s.quantity
    }
    return init
  })

  const buildEffectiveCallbackUrl = () => {
    const hasPackageSelectionFlow = callbackCtx.isCheckoutFlow || callbackCtx.isRenewalFlow
    if (!hasPackageSelectionFlow && !carriedPlanSlug) return baseCallbackUrl
    const targetPath = callbackCtx.isRenewalFlow ? '/dashboard/renew' : '/checkout'
    const target = hasPackageSelectionFlow
      ? new URL(baseCallbackUrl, 'https://www.sunshineeldercare.in')
      : new URL(targetPath, 'https://www.sunshineeldercare.in')

    if (!hasPackageSelectionFlow && carriedPlanSlug) {
      target.searchParams.set('plan', carriedPlanSlug)
      if (carriedVariant) target.searchParams.set('variant', carriedVariant)
      if (carriedDuration) target.searchParams.set('duration', String(carriedDuration))
    }

    if (selectedAddOns.length > 0) {
      target.searchParams.set('addOns', selectedAddOns.join(','))
      const encoded = encodeAddOnConfigParam(
        selectedAddOns.map((id) => ({
          addOnId: id,
          durationMonths: addOnDurations[id] || null,
          quantity: addOnQuantities[id] || 1,
        }))
      )
      if (encoded) target.searchParams.set('addOnConfig', encoded)
    } else {
      target.searchParams.delete('addOns')
      target.searchParams.delete('addOnConfig')
    }

    return `${target.pathname}${target.search}`
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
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

    const effectiveCallbackUrl = buildEffectiveCallbackUrl()
    const isRenewContinuation =
      effectiveCallbackUrl.startsWith('/dashboard/renew') ||
      effectiveCallbackUrl.startsWith('/checkout')

    if (selectedAddOns.length > 0) {
      formData.set(
        'optionalAddOns',
        JSON.stringify(
          selectedAddOns.map((id) => ({
            addOnId: id,
            durationMonths: addOnDurations[id] || null,
            quantity: addOnQuantities[id] || 1,
          }))
        )
      )
    }
    if (isRenewContinuation) {
      formData.set('carriedRenewFlow', '1')
    }

    try {
      const result = await registerUser(formData)

      if (!result.success) {
        setError(result.error || "Failed to create account")
        setLoading(false)
        return
      }

      // Redirect to OTP verification page preserving full membership + add-on selection callback
      router.push(`/verify-email?email=${encodeURIComponent(email)}&callbackUrl=${encodeURIComponent(effectiveCallbackUrl)}`)
    } catch (err) {
      setError("An unexpected error occurred.")
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 w-full">
      {carriedPlanSlug && (
        <div className="rounded-xl border border-gold/40 bg-gold/10 p-4 text-sm space-y-1">
          <p className="font-semibold text-foreground">
            Selected Membership Ready for Checkout After Registration
          </p>
          <p className="text-xs text-foreground/75 capitalize">
            Plan: <strong>{carriedPlanSlug.replaceAll('-', ' ')}</strong>
            {carriedVariant ? ` · ${carriedVariant.toLowerCase()}` : ''}
            {carriedDuration ? ` · ${carriedDuration} Month${carriedDuration > 1 ? 's' : ''}` : ''}
            {selectedAddOns.length > 0 ? ` · ${selectedAddOns.length} Optional Add-On(s) selected below` : ''}
          </p>
        </div>
      )}
      {error && (
        <div className="rounded-md bg-red-500/10 p-3 text-sm text-red-600 border border-red-500/20">
          {error}
        </div>
      )}

      {/* Account Info */}
      <div className="space-y-4">
        <h3 className="font-serif text-xl border-b border-border pb-2">Account Login</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Email Address *</label>
            <input name="email" type="email" required className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Password *</label>
            <input name="password" type="password" required minLength={8} className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
        </div>
      </div>

      {/* SECTION A: MEMBER DETAILS */}
      <div className="space-y-4">
        <h3 className="font-serif text-xl border-b border-border pb-2">Section A: Member Details</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">First Name *</label>
            <input name="firstName" type="text" required className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Surname / Last Name *</label>
            <input name="lastName" type="text" required className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">ID Proof Type</label>
            <select name="idProofType" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md">
              <option value="">Select ID Proof</option>

              <option value="Voter ID">Voter ID</option>
              <option value="Passport">Passport</option>
              <option value="PAN">PAN</option>
              <option value="Driving Licence">Driving Licence</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">ID Proof Number</label>
            <input name="idProofNumber" type="text" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Upload ID Proof (Max 2MB)</label>
            <input name="idProofFile" type="file" accept=".pdf,image/jpeg,image/png" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
            <p className="mt-1 text-xs text-foreground/60">Accepted formats: PDF, JPEG, PNG. Size limit: 2MB.</p>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Date of Birth *</label>
            <input name="dateOfBirth" type="date" required className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Gender *</label>
            <select name="gender" required className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md">
              <option value="">Select Gender</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Service Address *</label>
            <textarea name="serviceAddress" required rows={2} className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Nearest Landmark</label>
            <input name="nearestLandmark" type="text" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Primary Mobile Number *</label>
            <input name="mobileNumber" type="tel" required className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Alternate Number</label>
            <input name="alternateNumber" type="tel" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
        </div>
      </div>

      {/* SECTION B: HEALTH / MEDICAL INFORMATION */}
      <div className="space-y-4">
        <h3 className="font-serif text-xl border-b border-border pb-2">Section B: Health / Medical Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Existing Medical Conditions (Optional)</label>
            <textarea name="medicalConditions" rows={3} placeholder="Please list any existing medical conditions..." className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Blood Group *</label>
            <input name="bloodGroup" type="text" required placeholder="e.g., O+" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
        </div>
      </div>

      {/* SECTION C: HEALTH INSURANCE */}
      <div className="space-y-4">
        <h3 className="font-serif text-xl border-b border-border pb-2">Section C: Health Insurance</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Insurance Provider</label>
            <input name="insuranceProvider" type="text" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Card / Policy Number</label>
            <input name="policyNumber" type="text" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Coverage Amount</label>
            <input name="coverageAmount" type="text" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
        </div>
      </div>

      {/* SECTION D: SPONSOR DETAILS */}
      <div className="space-y-4">
        <h3 className="font-serif text-xl border-b border-border pb-2">Section D: Sponsor Details</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Sponsor Name *</label>
            <input name="sponsorName" type="text" required className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Relationship *</label>
            <input name="sponsorRelationship" type="text" required className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Primary Mobile *</label>
            <input name="sponsorMobile" type="tel" required className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Other Contact</label>
            <input name="sponsorOther" type="tel" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div className="md:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Email</label>
            <input name="sponsorEmail" type="email" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
        </div>
      </div>

      {/* SECTION E: EMERGENCY CONTACT */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border pb-2 gap-2">
          <h3 className="font-serif text-xl">Section E: Emergency Contact</h3>
          <label className="flex items-center gap-2 cursor-pointer">
            <input 
              type="checkbox" 
              checked={sameAsSponsor}
              onChange={(e) => setSameAsSponsor(e.target.checked)}
              className="h-4 w-4 rounded border-input text-primary focus:ring-primary/20"
            />
            <span className="text-sm font-medium text-foreground/80">Same as Sponsor Details</span>
          </label>
        </div>
        
        {!sameAsSponsor && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground/80">Contact Name *</label>
              <input name="emergencyContactName" type="text" required={!sameAsSponsor} className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground/80">Relationship *</label>
              <input name="emergencyContactRelationship" type="text" required={!sameAsSponsor} className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground/80">Primary Mobile *</label>
              <input name="emergencyContactMobile" type="tel" required={!sameAsSponsor} className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground/80">Other Contact</label>
              <input name="emergencyContactOther" type="tel" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-foreground/80">Email</label>
              <input name="emergencyContactEmail" type="email" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
            </div>
          </div>
        )}
      </div>

      {/* SECTION F: MEDICAL ALERT / HOSPITAL AUTHORIZATION */}
      <div className="space-y-4">
        <h3 className="font-serif text-xl border-b border-border pb-2">Section F: Medical Alert / Hospital Auth</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Hospital for SOS</label>
            <input name="hospitalForSos" type="text" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Nominee Local Contact Number</label>
            <input name="nomineeLocalContact" type="tel" className="w-full rounded-xl border border-input bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-300 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-primary/20 focus:shadow-md" />
          </div>
          <div className="md:col-span-2 mt-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input name="shiftAuthorization" type="checkbox" className="mt-1 h-5 w-5 rounded border-input text-primary focus:ring-primary/20" />
              <span className="text-sm text-foreground/80">
                I authorize Sunshine Eldercare personnel to shift the member to a hospital recommended by Sunshine Eldercare or chosen by the member in case of an emergency.
              </span>
            </label>
          </div>
        </div>
      </div>

      {addOns.length > 0 && (
        <div className="space-y-4">
          <h3 className="font-serif text-xl border-b border-border pb-2">
            Section G: Optional Add-On Services (OHA)
          </h3>
          <p className="text-xs text-foreground/70">
            Optional — you can also browse and purchase add-ons later from your Member Portal dashboard.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {addOns.map((addon) => {
              const checked = selectedAddOns.includes(addon.id)
              return (
                <div
                  key={addon.id}
                  className={`rounded-xl border p-4 transition-all ${
                    checked ? 'border-primary bg-primary/5' : 'border-input bg-background'
                  }`}
                >
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedAddOns((prev) =>
                          prev.includes(addon.id) ? prev.filter((x) => x !== addon.id) : [...prev, addon.id]
                        )
                      }
                      className="mt-1 h-4 w-4 rounded border-input text-primary"
                    />
                    <div className="flex-1">
                      <div className="font-semibold text-sm">{addon.name}</div>
                      {addon.description && (
                        <div className="text-xs text-foreground/70 mt-0.5">{addon.description}</div>
                      )}
                      {addon.billingModel === 'RECURRING_DURATION' && (
                        <div className="text-[11px] font-semibold text-amber-800 mt-1">
                          {addon.slug === 'oha-lite'
                            ? 'Includes 5 dedicated service hours per month.'
                            : addon.slug === 'oha'
                            ? 'Includes 10 dedicated service hours per month.'
                            : null}
                        </div>
                      )}
                      <div className="text-xs font-semibold text-primary mt-1">
                        From ₹{Number(addon.price).toLocaleString('en-IN')}
                      </div>
                    </div>
                  </label>
                  {checked && addon.billingModel === 'RECURRING_DURATION' && addon.durationOptions?.length > 0 && (
                    <select
                      value={addOnDurations[addon.id] || addon.durationOptions[0]?.durationMonths || 1}
                      onChange={(e) =>
                        setAddOnDurations((prev) => ({ ...prev, [addon.id]: Number(e.target.value) }))
                      }
                      className="mt-2 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                    >
                      {addon.durationOptions.map((o: any) => (
                        <option key={o.id} value={o.durationMonths}>
                          {o.label} — ₹{Number(o.totalPrice).toLocaleString('en-IN')}
                        </option>
                      ))}
                    </select>
                  )}
                  {checked && addon.billingModel === 'ADHOC_HOURLY' && (
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={addOnQuantities[addon.id] || 1}
                      onChange={(e) =>
                        setAddOnQuantities((prev) => ({
                          ...prev,
                          [addon.id]: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                      className="mt-2 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                      placeholder="Hours"
                    />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="mt-6 w-full rounded-full bg-primary px-7 py-3.5 text-base font-medium text-primary-foreground shadow-md transition-transform hover:-translate-y-0.5 disabled:opacity-70 disabled:hover:translate-y-0"
      >
        {loading ? 'Creating Account...' : 'Submit Registration'}
      </button>

      <div className="mt-2 text-center text-sm text-foreground/70">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </div>
    </form>
  )
}
