import { Metadata } from "next"
import { Suspense } from "react"
import { SignupForm } from "./signup-form"
import { db } from "@/lib/db"
import { getAddOnCatalogCore } from "@/lib/services/add-ons/catalog"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Sign Up | Sunshine Eldercare",
  description: "Create an account to manage your Sunshine Eldercare services.",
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
    <main className="relative flex min-h-screen items-center justify-center bg-secondary/50 paper-texture px-5 py-24 sm:px-8">
      <div className="w-full max-w-4xl rounded-[1.75rem] border border-gold/40 bg-card p-8 shadow-xl">
        <div className="mb-8 text-center">
          <h1 className="font-display text-3xl font-bold">Join the Family</h1>
          <p className="mt-2 font-serif text-foreground/70">
            Create an account to access our care portal.
          </p>
        </div>
        <Suspense fallback={<div className="h-40 animate-pulse bg-gold/10 rounded-xl" />}>
          <SignupForm addOns={addOns} />
        </Suspense>
      </div>
    </main>
  )
}
