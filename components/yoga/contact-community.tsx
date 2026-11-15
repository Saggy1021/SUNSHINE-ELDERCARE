'use client'

import { useState, type FormEvent, type SVGProps } from 'react'
import Image from 'next/image'
import { Calendar, Send, Check } from 'lucide-react'
import { Reveal } from './reveal'
import { Eyebrow } from './ornaments'
import { submitContactForm } from '@/app/actions/contact'

const contactInfo = {
  address: "1/67 NAKTALA, N.S.C BOSE ROAD, KOLKATA - 700047, WEST BENGAL, INDIA",
  email: "INFO.SUNSHINEELDERCARE@GMAIL.COM",
  phone: "033-40585515",
}

function InstagramIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

function FacebookIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M13.5 21v-8h2.7l.4-3.1h-3.1V7.9c0-.9.25-1.5 1.55-1.5h1.65V3.6c-.8-.1-1.6-.15-2.4-.15-2.4 0-4.05 1.45-4.05 4.15v2.3H7.5V13h2.75v8h3.25z" />
    </svg>
  )
}

function YoutubeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M22 8.2a3 3 0 0 0-2.1-2.1C18.05 5.6 12 5.6 12 5.6s-6.05 0-7.9.5A3 3 0 0 0 2 8.2 31 31 0 0 0 1.6 12 31 31 0 0 0 2 15.8a3 3 0 0 0 2.1 2.1c1.85.5 7.9.5 7.9.5s6.05 0 7.9-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 22.4 12 31 31 0 0 0 22 8.2zM10 15V9l5.2 3-5.2 3z" />
    </svg>
  )
}

const socials = [
  { Icon: InstagramIcon, label: 'Instagram' },
  { Icon: FacebookIcon, label: 'Facebook' },
  { Icon: YoutubeIcon, label: 'YouTube' },
]

export function ContactCommunity() {
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [subscribed, setSubscribed] = useState(false)

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    const formData = new FormData(e.currentTarget)
    const result = await submitContactForm(formData)
    setLoading(false)
    if (result.success) {
      setSent(true)
    } else {
      alert("Failed to send message. Please check the fields.")
    }
  }

  const onSubscribe = (e: FormEvent) => {
    e.preventDefault()
    setSubscribed(true)
  }

  return (
    <section
      id="contact"
      className="relative overflow-hidden bg-background py-24 sm:py-32 border-t border-border/40"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="text-center">
          <Eyebrow>We're Here for You</Eyebrow>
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
            {/* Contact Details Stage with Glass-Dark Panel */}
            <Reveal delay={80} className="relative h-full flex flex-col justify-between overflow-hidden rounded-sm border-2 border-primary/30 min-h-[420px] shadow-[6px_6px_0_#162850]">
              <Image
                src="/images/Warm Apartment Arrival.png"
                alt="Sunshine Eldercare Welcoming Presence"
                fill
                sizes="(max-width: 1024px) 100vw, 480px"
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
                      <a href={`mailto:${contactInfo.email.toLowerCase()}`} className="text-sm font-semibold text-ivory hover:text-gold hover:underline mt-1 block">
                        {contactInfo.email}
                      </a>
                    </div>
                    <div>
                      <p className="font-mono text-xs uppercase tracking-wider font-bold text-gold">Phone / Care Desk</p>
                      <a href={`tel:${contactInfo.phone.replace(/[^0-9+]/g, '')}`} className="text-base font-mono font-bold text-gold hover:text-ivory hover:underline mt-1 block">
                        {contactInfo.phone}
                      </a>
                    </div>
                  </div>
                </div>

                {/* Newsletter Box in Glass-Dark */}
                <div className="mt-6 glass-dark rounded-sm border border-gold/40 p-6 shadow-[4px_4px_0_#0F1D38] text-ivory">
                  <h3 className="font-display text-lg font-bold text-ivory">
                    Subscribe to Updates
                  </h3>
                  <p className="mt-1 font-serif text-xs text-ivory/80 leading-relaxed">
                    Receive eldercare tips, health advice, and community news directly in your inbox.
                  </p>
                  <form onSubmit={onSubscribe} className="mt-4 flex gap-2">
                    <input
                      type="email"
                      required
                      placeholder="Your email"
                      className="w-full rounded-sm border border-ivory/25 bg-ivory/10 px-3.5 py-2.5 text-base text-ivory placeholder:text-ivory/50 outline-none transition-all focus:border-gold focus:ring-1 focus:ring-gold/50"
                    />
                    <button
                      type="submit"
                      className="shrink-0 rounded-sm bg-gold px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-primary transition-all hover:bg-ivory active:scale-[0.98]"
                    >
                      {subscribed ? <Check className="size-4" /> : 'Join'}
                    </button>
                  </form>
                  <div className="mt-4 flex gap-3">
                    {socials.map(({ Icon, label }) => (
                      <a
                        key={label}
                        href="#"
                        aria-label={label}
                        className="flex size-9 items-center justify-center rounded-sm border border-ivory/25 text-ivory transition-all hover:border-gold hover:text-gold hover:-translate-y-0.5 active:scale-[0.98]"
                      >
                        <Icon className="size-4" />
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </Reveal>
          </div>

          {/* Right Column: Brutal Contact Form */}
          <Reveal className="lg:col-span-7 flex">
            <form
              onSubmit={onSubmit}
              className="w-full flex flex-col justify-between rounded-sm border-2 border-primary bg-card p-7 sm:p-10 shadow-[8px_8px_0_#162850]"
            >
              <div>
                <h3 className="font-display text-2xl sm:text-3xl font-bold text-primary">Send a message</h3>
                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <Field label="Your name" id="name" placeholder="Maya Sharma" />
                  <Field
                    label="Email"
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                  />
                </div>
                <div className="mt-5">
                  <label
                    htmlFor="message"
                    className="mb-2 block text-sm font-semibold text-foreground/85"
                  >
                    How can we guide you?
                  </label>
                  <textarea
                    id="message"
                    name="message"
                    rows={5}
                    required
                    placeholder="I would love to learn more about the eldercare plans for my parents..."
                    className="w-full rounded-sm border-2 border-border/80 bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-200 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-gold/40 focus:shadow-xs"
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

function Field({
  label,
  id,
  type = 'text',
  placeholder,
}: {
  label: string
  id: string
  type?: string
  placeholder?: string
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-semibold text-foreground/85"
      >
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        required
        placeholder={placeholder}
        className="w-full rounded-sm border-2 border-border/80 bg-background px-4 py-3 font-serif text-base outline-none transition-all duration-200 hover:border-primary/50 focus:border-primary focus:ring-2 focus:ring-gold/40 focus:shadow-xs"
      />
    </div>
  )
}
