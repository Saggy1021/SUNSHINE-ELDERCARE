import { Metadata } from "next"
import { Suspense } from "react"
import Image from "next/image"
import { SignupForm } from "./signup-form"
import { db } from "@/lib/db"
import { getAddOnCatalogCore } from "@/lib/services/add-ons/catalog"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Sign Up | Sunshine Eldercare",
  description: "Create an account to manage your Sunshine Eldercare services.",
  robots: { index: false, follow: false },
}

export default async function SignupPage() {
  const { addOns: rawAddOns } = await getAddOnCatalogCore(
    { includeInactive: false, publicOnly: true },
    db
  ).catch(() => ({
    addOns: [],
  }))
  const addOns = (rawAddOns || []).map((a: any) => ({
    id: a.id,
    slug: a.slug || "",
    name: a.name,
    description: a.description,
    billingModel: a.billingModel,
    price: Number(a.price || 0),
    durationOptions: (a.options || []).map((o: any) => ({
      id: o.id,
      label:
        o.durationMonths > 0
          ? `${o.durationMonths} Month${o.durationMonths > 1 ? "s" : ""}`
          : o.hoursIncluded
          ? `${o.hoursIncluded} Hour${o.hoursIncluded > 1 ? "s" : ""}`
          : "Standard",
      durationMonths: o.durationMonths ?? 0,
      hoursIncluded: o.hoursIncluded ?? null,
      basePrice: Number(o.storedBaseAmount || 0),
      taxRate: Number(o.storedTaxRate || 0),
      totalPrice: Number(o.storedTotalAmount || 0),
    })),
  }))

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-24 sm:px-8">
      {/* Real Photographic Stage Backdrop */}
      <Image
        src="/images/sunlit-wicker-chair.webp"
        alt="Sunshine Eldercare Atmosphere"
        fill
        priority
        sizes="100vw"
        quality={90}
        className="object-cover object-center filter brightness-[0.45] contrast-[1.05]"
      />
      <div className="absolute inset-0 bg-primary/40 backdrop-blur-[2px]" />

      {/* Floating Brutal Card with Glass Halo */}
      <div className="relative z-10 w-full max-w-4xl rounded-sm border-2 border-gold/40 bg-card p-5 sm:p-12 shadow-[5px_5px_0_#0F1D38] sm:shadow-[8px_8px_0_#0F1D38]">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-sm bg-primary/10 border border-gold/40">
            <span className="size-3 rounded-full bg-gold" />
          </div>
          <h1 className="font-display text-3xl font-bold text-primary">Join the Family</h1>
          <p className="mt-2 font-serif text-foreground/70">
            Create an account to access our care portal.
          </p>
        </div>
        <Suspense fallback={<div className="h-40 skeleton-shimmer rounded-sm" />}>
          <SignupForm addOns={addOns} />
        </Suspense>
      </div>
    </main>
  )
}
