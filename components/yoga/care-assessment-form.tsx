'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react'
import {
  submitCareAssessmentAction,
  type CareAssessmentActionResult,
} from '@/app/actions/care-assessment-submit'

export function CareAssessmentForm() {
  const [customerName, setCustomerName] = useState('')
  const [elderName, setElderName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [city, setCity] = useState('')
  const [urgency, setUrgency] = useState<'routine' | 'soon' | 'immediate'>('routine')
  const [requirements, setRequirements] = useState('')

  const [pending, setPending] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<CareAssessmentActionResult['fieldErrors']>({})

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (pending || submitted) return

    setError(null)
    setFieldErrors({})

    const cleanPhone = customerPhone.replace(/[\s\-()]/g, '')
    const localErrors: CareAssessmentActionResult['fieldErrors'] = {}
    if (customerName.trim().length < 2) {
      localErrors.customerName = 'Please enter your full name (at least 2 characters).'
    }
    if (!/^(\+91|91|0)?[6-9]\d{9}$/.test(cleanPhone)) {
      localErrors.customerPhone = 'Please enter a valid 10-digit Indian mobile number.'
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      localErrors.customerEmail = 'Please enter a valid email address.'
    }
    if (requirements.trim().length < 10) {
      localErrors.requirements = 'Please describe the care requirements (at least 10 characters).'
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors)
      setError('Please fix the highlighted fields below before submitting.')
      return
    }

    setPending(true)
    try {
      const formData = new FormData()
      formData.set('customerName', customerName.trim())
      formData.set('elderName', elderName.trim())
      formData.set('customerPhone', customerPhone.trim())
      formData.set('customerEmail', customerEmail.trim())
      formData.set('city', city.trim())
      formData.set('urgency', urgency)
      formData.set('requirements', requirements.trim())

      const res = await submitCareAssessmentAction(formData)
      if (!res.success) {
        setError(res.error || 'Unable to submit assessment. Please try again.')
        if (res.fieldErrors) setFieldErrors(res.fieldErrors)
        return
      }

      setSubmitted(true)
    } catch {
      setError('Network issue while submitting. Your entered details have been preserved — please retry.')
    } finally {
      setPending(false)
    }
  }

  if (submitted) {
    return (
      <div className="bg-card p-5 sm:p-12 rounded-md shadow-[4px_4px_0_#162850] sm:shadow-[6px_6px_0_#162850] border-2 border-primary text-center space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-sm bg-emerald-50 border-2 border-emerald-700 text-emerald-700">
          <CheckCircle2 className="h-7 w-7" />
        </div>
        <h2 className="text-3xl font-display font-bold text-primary">Request Received</h2>
        <p className="text-foreground/75 font-serif text-base max-w-lg mx-auto">
          Thank you, <span className="font-semibold text-primary">{customerName}</span>. Our care coordination team is reviewing your details and will contact you shortly with a personalized care plan.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href="/"
            className="inline-flex items-center justify-center bg-gold hover:bg-gold/90 text-primary font-bold shadow-[3px_3px_0_#162850] rounded-md px-6 py-3 transition-all"
          >
            Return to Homepage
          </Link>
          <button
            type="button"
            onClick={() => {
              setSubmitted(false)
              setRequirements('')
            }}
            className="inline-flex items-center justify-center border-2 border-primary bg-card hover:bg-secondary text-primary font-bold rounded-md px-6 py-3 transition-all"
          >
            Submit Another Assessment
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-card p-5 sm:p-12 rounded-md shadow-[4px_4px_0_#162850] sm:shadow-[6px_6px_0_#162850] border-2 border-primary">
      <h1 className="text-2xl sm:text-3xl font-display font-bold text-primary mb-2">Custom Care Assessment</h1>
      <p className="text-foreground/70 font-serif mb-8 border-b-2 border-primary/10 pb-4">
        Tell us about the care requirements for your loved one. This allows us to create an accurate plan, confirm pricing, and determine applicable care support based on your exact needs.
      </p>

      <form onSubmit={handleSubmit} noValidate className="space-y-6" aria-busy={pending}>
        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="flex items-start gap-2.5 rounded-md border-2 border-red-600/40 bg-red-50 p-3.5 text-sm font-medium text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-700" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider font-bold text-primary block" htmlFor="customerName">
              Your Name <span className="text-red-600">*</span>
            </label>
            <input
              id="customerName"
              name="customerName"
              required
              disabled={pending}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full p-3 border-2 border-primary/20 rounded-md bg-background focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold text-foreground text-base disabled:opacity-60"
              placeholder="E.g. Rajesh Kumar"
            />
            {fieldErrors?.customerName && (
              <p className="text-xs font-medium text-red-700">{fieldErrors.customerName}</p>
            )}
          </div>
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider font-bold text-primary block" htmlFor="elderName">
              Elder&apos;s Name (Optional)
            </label>
            <input
              id="elderName"
              name="elderName"
              disabled={pending}
              value={elderName}
              onChange={(e) => setElderName(e.target.value)}
              className="w-full p-3 border-2 border-primary/20 rounded-md bg-background focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold text-foreground text-base disabled:opacity-60"
              placeholder="E.g. Sunita Kumar"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider font-bold text-primary block" htmlFor="customerPhone">
              Phone Number <span className="text-red-600">*</span>
            </label>
            <input
              id="customerPhone"
              name="customerPhone"
              required
              type="tel"
              disabled={pending}
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="w-full p-3 border-2 border-primary/20 rounded-md bg-background focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold text-foreground text-base font-mono disabled:opacity-60"
              placeholder="+91 98300 00000"
            />
            {fieldErrors?.customerPhone && (
              <p className="text-xs font-medium text-red-700">{fieldErrors.customerPhone}</p>
            )}
          </div>
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider font-bold text-primary block" htmlFor="customerEmail">
              Email Address <span className="text-red-600">*</span>
            </label>
            <input
              id="customerEmail"
              name="customerEmail"
              required
              type="email"
              disabled={pending}
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              className="w-full p-3 border-2 border-primary/20 rounded-md bg-background focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold text-foreground text-base disabled:opacity-60"
              placeholder="rajesh@example.com"
            />
            {fieldErrors?.customerEmail && (
              <p className="text-xs font-medium text-red-700">{fieldErrors.customerEmail}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider font-bold text-primary block" htmlFor="city">
              City / Location
            </label>
            <input
              id="city"
              name="city"
              disabled={pending}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full p-3 border-2 border-primary/20 rounded-md bg-background focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold text-foreground text-base disabled:opacity-60"
              placeholder="E.g. Kolkata, South City"
            />
          </div>
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider font-bold text-primary block" htmlFor="urgency">
              Urgency
            </label>
            <select
              id="urgency"
              name="urgency"
              disabled={pending}
              value={urgency}
              onChange={(e) => setUrgency(e.target.value as 'routine' | 'soon' | 'immediate')}
              className="w-full p-3 border-2 border-primary/20 rounded-md bg-background focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold text-foreground text-base disabled:opacity-60"
            >
              <option value="routine">Routine Planning (1-2 weeks)</option>
              <option value="soon">Soon (Within 3-5 days)</option>
              <option value="immediate">Immediate Need (24-48 hours)</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-xs uppercase tracking-wider font-bold text-primary block" htmlFor="requirements">
            Care Requirements &amp; Medical Notes <span className="text-red-600">*</span>
          </label>
          <textarea
            id="requirements"
            name="requirements"
            required
            rows={4}
            disabled={pending}
            value={requirements}
            onChange={(e) => setRequirements(e.target.value)}
            className="w-full p-3 border-2 border-primary/20 rounded-md bg-background focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold text-foreground text-base disabled:opacity-60"
            placeholder="Please describe the daily needs, medical conditions, mobility issues, or any specific requests..."
          />
          {fieldErrors?.requirements && (
            <p className="text-xs font-medium text-red-700">{fieldErrors.requirements}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={pending}
          className="w-full bg-gold hover:bg-gold/90 text-primary font-bold text-base py-3.5 px-6 rounded-md shadow-[3px_3px_0_#162850] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_#162850] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all duration-150 mt-4 disabled:opacity-60 flex items-center justify-center gap-2"
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{pending ? 'Submitting Assessment...' : 'Submit Care Requirements'}</span>
        </button>

        <p className="text-center text-xs text-foreground/55 mt-4 font-serif">
          We respect your privacy. All medical information is kept strictly confidential.
        </p>
      </form>
    </div>
  )
}
