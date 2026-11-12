import Link from "next/link"
import { ArrowLeft, Home } from "lucide-react"

export default function NotFound() {
  return (
    <main className="relative flex min-h-[85vh] items-center justify-center px-6 py-24 sm:py-32">
      <div className="mx-auto max-w-xl text-center space-y-6">
        <p className="font-mono text-sm font-bold uppercase tracking-[0.3em] text-gold">
          404 · Page Not Found
        </p>
        <h1 className="font-display text-4xl sm:text-6xl font-bold text-primary tracking-tight">
          Care Path Not Found
        </h1>
        <p className="font-serif text-lg text-foreground/80 leading-relaxed max-w-md mx-auto">
          The page you are looking for may have been moved or does not exist. Our care coordinators are always ready to assist you.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-sm bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-[3px_3px_0_#B08A4A] transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none active:scale-[0.98]"
          >
            <Home className="size-4 text-gold" />
            <span>Return to Home</span>
          </Link>
          <Link
            href="/contact-us"
            className="inline-flex items-center gap-2 rounded-sm border-2 border-primary bg-card px-6 py-3 text-sm font-semibold text-primary transition-all hover:bg-primary/5 active:scale-[0.98]"
          >
            <ArrowLeft className="size-4" />
            <span>Contact Care Desk</span>
          </Link>
        </div>
      </div>
    </main>
  )
}

