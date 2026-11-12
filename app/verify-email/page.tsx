import { Metadata } from "next"
import { Suspense } from "react"
import { VerifyEmailForm } from "./verify-email-form"

export const metadata: Metadata = {
  title: "Verify Email | Sunshine Eldercare",
  description: "Verify your email address for Sunshine Eldercare.",
}

export default function VerifyEmailPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-background paper-texture px-5 py-24 sm:px-8">
      <div className="w-full max-w-md rounded-md border-2 border-primary bg-card p-8 sm:p-10 shadow-[6px_6px_0_#162850]">
        <div className="mb-8 text-center">
          <p className="text-xs uppercase tracking-widest text-gold font-bold mb-2">Security Verification</p>
          <h1 className="font-display text-3xl font-bold text-primary">Verify Your Email</h1>
          <p className="mt-2 font-serif text-foreground/70 text-sm">
            Please enter the 6-digit verification code sent to your registered email.
          </p>
        </div>
        <Suspense fallback={<div className="h-40 skeleton-shimmer rounded-md" />}>
          <VerifyEmailForm />
        </Suspense>
      </div>
    </main>
  )
}
