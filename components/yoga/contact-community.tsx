'use client'

import { useState, type FormEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Mail, Phone, Send, Check, AlertCircle, ArrowUpRight } from 'lucide-react'
import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import { submitContactForm, submitUpdatesSubscription } from '@/app/actions/contact'
import { businessData } from '@/lib/config/business-data'

const contactInfo = {
  address: businessData.address,
  email: businessData.email,
  phone: businessData.phone,
}

export function ContactCommunity() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [subEmail, setSubEmail] = useState('')
  const [subscribed, setSubscribed] = useState(false)
  const [subLoading, setSubLoading] = useState(false)
  const [subError, setSubError] = useState<string | null>(null)

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (loading || sent) return
    setFormError(null)

    if (name.trim().length < 2) {
      setFormError('Please enter your full name (at least 2 characters).')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid email address.')
      return
    }
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 10) {
      setFormError('Please enter a valid 10-digit phone number.')
      return
    }
    if (message.trim().length < 10) {
      setFormError('Please enter a brief message (at least 10 characters).')
      return
    }

    setLoading(true)
    try {
      const formData = new FormData()
      formData.set('name', name.trim())
      formData.set('email', email.trim())
      formData.set('phone', phone.trim())
      formData.set('message', message.trim())

      const result = await submitContactForm(formData)
      if (result.success) {
        setSent(true)
      } else {
        setFormError((result as any).error || 'Failed to send message. Please check the fields.')
      }
    } catch {
      setFormError('Unable to submit right now. Please try again or call our care desk.')
    } finally {
      setLoading(false)
    }
  }

  const onSubscribe = async (e: FormEvent) => {
    e.preventDefault()
    if (subLoading || subscribed) return
    setSubError(null)

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subEmail.trim())) {
      setSubError('Please enter a valid email address.')
      return
    }

    setSubLoading(true)
    try {
      const res = await submitUpdatesSubscription(subEmail.trim())
      if (res.success) {
        setSubscribed(true)
      } else {
        setSubError(res.error || 'Could not subscribe. Please try again.')
      }
    } catch {
      setSubError('Network error while subscribing. Please try again.')
    } finally {
      setSubLoading(false)
    }
  }

  return (
    <section
      id="contact"
      className="relative overflow-hidden bg-background py-24 sm:py-32 border-t border-border/40"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal variant="mask" className="text-center">
          <Eyebrow>We&apos;re Here for You</Eyebrow>
          <h2 className="mx-auto mt-4 max-w-3xl text-balance font-display text-3xl font-bold leading-tight sm:text-5xl text-primary">
            Reach Out to Us
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-pretty font-serif text-lg text-foreground/80">
            Whether you need immediate care, have questions about our plans, or simply want to speak with a counselor — we are here to help.
          </p>
        </Reveal>

        <div className="mt-16 grid gap-8 lg:grid-cols-12 items-stretch">
          {/* Left Column: Atmospheric Photo Stage with Glass Info Card */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            <Reveal delay={80} variant="image" className="relative h-full flex flex-col justify-between overflow-hidden rounded-sm border-2 border-primary/30 min-h-[420px] shadow-[6px_6px_0_#162850]">
              <Image
                src="/images/warm-apartment-arrival.webp"
                alt="Sunshine Eldercare Welcoming Presence"
                fill
                sizes="(max-width: 1024px) 100vw, 480px"
                quality={90}
                className="object-cover object-center filter brightness-[0.75]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-primary/95 via-primary/50 to-transparent" />

              <div className="relative z-10 p-6 sm:p-8 flex flex-col justify-between h-full">
                <div className="glass-dark rounded-sm border border-gold/40 p-6 shadow-[4px_4px_0_#0F1D38]">
                  <h3 className="font-display text-xl font-bold text-ivory mb-4 border-b border-gold/30 pb-2">
                    Head Office
                  </h3>
                  <div className="space-y-4">
                    <div>
                      <p className="font-mono text-xs uppercase tracking-wider font-bold text-gold">Address</p>
                      <p className="text-sm text-ivory/85 font-serif mt-1 leading-relaxed">
                        {contactInfo.address}
                      </p>
                    </div>
                    <div>
                      <p className="font-mono text-xs uppercase tracking-wider font-bold text-gold">Email</p>
                      <a
                        href={`mailto:${contactInfo.email.toLowerCase()}`}
                        className="text-sm font-semibold text-ivory hover:text-gold hover:underline mt-1 block"
                      >
                        {contactInfo.email}
                      </a>
                    </div>
                    <div>
                      <p className="font-mono text-xs uppercase tracking-wider font-bold text-gold">Phone / Care Desk</p>
                      <a
                        href={`tel:${contactInfo.phone.replace(/[^0-9+]/g, '')}`}
                        className="text-base font-mono font-bold text-gold hover:text-ivory hover:underline mt-1 block"
                      >
                        {contactInfo.phone}
                      </a>
                    </div>
                  </div>
                </div>

                {/* Updates Subscription Box */}
                <div className="mt-6 glass-dark rounded-sm border border-gold/40 p-5 sm:p-6 shadow-[4px_4px_0_#0F1D38] text-ivory">
                  <h3 className="font-display text-lg font-bold text-ivory">
                    Subscribe to Updates
                  </h3>
                  <p className="mt-1 font-serif text-xs text-ivory/80 leading-relaxed">
                    Receive eldercare tips, health advice, and community news directly in your inbox.
                  </p>
                  <form onSubmit={onSubscribe} className="mt-4 flex flex-col sm:flex-row gap-2.5 sm:gap-2">
                    <input
                      type="email"
                      required
                      disabled={subscribed || subLoading}
                      value={subEmail}
                      onChange={(e) => setSubEmail(e.target.value)}
                      placeholder="Your email"
                      aria-label="Subscribe email address"
                      className="w-full rounded-sm border border-ivory/25 bg-ivory/10 px-3.5 py-2.5 text-sm text-ivory placeholder:text-ivory/50 outline-none transition-all focus:border-gold focus:ring-1 focus:ring-gold/50 disabled:opacity-70"
                    />
                    <button
                      type="submit"
                      disabled={subscribed || subLoading}
                      className="shrink-0 rounded-sm bg-gold px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-primary transition-all hover:bg-ivory active:scale-[0.98] disabled:opacity-75"
                    >
                      {subscribed ? <Check className="size-4" /> : subLoading ? '...' : 'Join'}
                    </button>
                  </form>
                  {subscribed && (
                    <p className="mt-2 text-xs font-medium text-emerald-300">
                      Thank you — you are subscribed to Sunshine Eldercare updates.
                    </p>
                  )}
                  {subError && (
                    <p className="mt-2 text-xs font-medium text-rose-300">
                      {subError}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <a
                      href={`tel:${contactInfo.phone.replace(/[^0-9+]/g, '')}`}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-ivory/25 px-3 py-1.5 text-xs font-semibold text-ivory transition-all hover:border-gold hover:text-gold"
                    >
                      <Phone className="size-3.5" /> Call Desk
                    </a>
                    <a
                      href={`mailto:${contactInfo.email.toLowerCase()}`}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-ivory/25 px-3 py-1.5 text-xs font-semibold text-ivory transition-all hover:border-gold hover:text-gold"
                    >
                      <Mail className="size-3.5" /> Email Us
                    </a>
                    <Link
                      href="/care-assessment"
                      className="inline-flex items-center gap-1.5 rounded-sm border border-gold/40 bg-gold/15 px-3 py-1.5 text-xs font-semibold text-gold transition-all hover:bg-gold hover:text-primary"
                    >
                      Care Assessment <ArrowUpRight className="size-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>

          {/* Right Column: Brutal Contact Form */}
          <Reveal className="lg:col-span-7 flex">
            <form
              onSubmit={onSubmit}
              className="w-full flex flex-col justify-between rounded-sm border-2 border-primary bg-card p-5 sm:p-10 shadow-[5px_5px_0_#162850] sm:shadow-[8px_8px_0_#162850]"
            >
              <div>
                <h3 className="font-display text-2xl sm:text-3xl font-bold text-primary">Send a message</h3>
                <p className="mt-1 font-serif text-sm text-foreground/70">
                  Fields marked with * are required. Our coordinators respond promptly during care desk hours.
                </p>

                {formError && (
                  <div
                    role="alert"
                    className="mt-4 flex items-center gap-2 rounded-sm border-2 border-rose-500/40 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                  >
                    <AlertCircle className="size-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {sent && (
                  <div
                    role="status"
                    className="mt-4 flex items-center gap-2 rounded-sm border-2 border-emerald-500/40 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
                  >
                    <Check className="size-4 shrink-0 text-emerald-700" />
                    <span>Thank you! Your inquiry has been recorded and our team will reach out shortly.</span>
                  </div>
                )}

                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="contact-name" className="mb-2 block text-sm font-semibold text-foreground/85">
                      Your Name *
                    </label>
                    <input
                      id="contact-name"
                      name="name"
                      type="text"
                      required
                      disabled={sent || loading}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Maya Sharma"
                      className="w-full rounded-sm border-2 border-border/80 bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-200 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-gold/40 disabled:opacity-70"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-phone" className="mb-2 block text-sm font-semibold text-foreground/85">
                      Phone Number *
                    </label>
                    <input
                      id="contact-phone"
                      name="phone"
                      type="tel"
                      required
                      disabled={sent || loading}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98300 00000"
                      className="w-full rounded-sm border-2 border-border/80 bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-200 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-gold/40 disabled:opacity-70"
                    />
                  </div>
                </div>

                <div className="mt-5">
                  <label htmlFor="contact-email" className="mb-2 block text-sm font-semibold text-foreground/85">
                    Email Address *
                  </label>
                  <input
                    id="contact-email"
                    name="email"
                    type="email"
                    required
                    disabled={sent || loading}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-sm border-2 border-border/80 bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-200 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-gold/40 disabled:opacity-70"
                  />
                </div>

                <div className="mt-5">
                  <label htmlFor="contact-message" className="mb-2 block text-sm font-semibold text-foreground/85">
                    How can we guide you? *
                  </label>
                  <textarea
                    id="contact-message"
                    name="message"
                    rows={4}
                    required
                    disabled={sent || loading}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="I would love to learn more about the Shield Shine plan for my parents..."
                    className="w-full rounded-sm border-2 border-border/80 bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-200 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-gold/40 disabled:opacity-70"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="mt-8 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-sm bg-primary px-8 py-3.5 text-base font-semibold text-primary-foreground shadow-[3px_3px_0_#B08A4A] transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none active:scale-[0.98] disabled:opacity-70 disabled:hover:translate-x-0 disabled:hover:translate-y-0"
                disabled={sent || loading}
              >
                {sent ? (
                  <>
                    <Check className="size-4 text-gold" /> Message received
                  </>
                ) : loading ? (
                  <>Sending...</>
                ) : (
                  <>
                    <Send className="size-4 text-gold" /> Send Message
                  </>
                )}
              </button>
            </form>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
