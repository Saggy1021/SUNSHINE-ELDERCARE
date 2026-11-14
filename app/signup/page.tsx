import { Metadata } from "next"
import { Suspense } from "react"
import { SignupForm } from "./signup-form"

export const metadata: Metadata = {
  title: "Sign Up | Sunshine Eldercare",
  description: "Create an account to manage your Sunshine Eldercare services.",
}

export default function SignupPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-background paper-texture px-5 py-24 sm:px-8">
      <div className="w-full max-w-4xl rounded-md border-2 border-primary bg-card p-8 sm:p-12 shadow-[6px_6px_0_#162850]">
        <div className="mb-8 text-center">
          <h1 className="font-display text-3xl font-bold text-primary">Join the Family</h1>
          <p className="mt-2 font-serif text-foreground/70">
            Create an account to access our care portal.
          </p>
        </div>
        <Suspense fallback={<div className="h-40 skeleton-shimmer rounded-md" />}>
          <SignupForm />
        </Suspense>
      </div>
    </main>
  )
}
