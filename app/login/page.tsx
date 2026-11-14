import { Metadata } from "next"
import { Suspense } from "react"
import { LoginForm } from "./login-form"

export const metadata: Metadata = {
  title: "Login | Sunshine Eldercare",
  description: "Login to your Sunshine Eldercare member dashboard.",
}

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-background paper-texture px-5 py-24 sm:px-8">
      <div className="w-full max-w-md rounded-md border-2 border-primary bg-card p-8 sm:p-10 shadow-[6px_6px_0_#162850]">
        <div className="mb-8 text-center">
          <h1 className="font-display text-3xl font-bold text-primary">Welcome Back</h1>
          <p className="mt-2 font-serif text-foreground/70">
            Sign in to access your dashboard.
          </p>
        </div>
        <Suspense fallback={<div className="h-40 skeleton-shimmer rounded-md" />}>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  )
}
