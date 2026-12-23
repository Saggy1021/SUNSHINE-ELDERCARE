import { Metadata } from "next"
import { Suspense } from "react"
import Image from "next/image"
import { ResetPasswordForm } from "./reset-password-form"

export const metadata: Metadata = {
  title: "Reset Password | Sunshine Eldercare",
  description: "Set a new password for your Sunshine Eldercare account.",
  robots: { index: false, follow: false },
}

export default function ResetPasswordPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-24 sm:px-8">
      <Image
        src="/images/warm-apartment-arrival.webp"
        alt="Sunshine Eldercare Atmosphere"
        fill
        priority
        sizes="100vw"
        quality={90}
        className="object-cover object-center filter brightness-[0.45] contrast-[1.05]"
      />
      <div className="absolute inset-0 bg-primary/40 backdrop-blur-[2px]" />

      <div className="relative z-10 w-full max-w-md rounded-sm border-2 border-gold/40 bg-card p-8 sm:p-10 shadow-[8px_8px_0_#0F1D38]">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-sm bg-primary/10 border border-gold/40">
            <span className="size-3 rounded-full bg-gold" />
          </div>
          <h1 className="font-display text-3xl font-bold text-primary">New Password</h1>
          <p className="mt-2 font-serif text-foreground/70">
            Create a secure new password for your account.
          </p>
        </div>
        <Suspense fallback={<div className="h-40 skeleton-shimmer rounded-sm" />}>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </main>
  )
}

