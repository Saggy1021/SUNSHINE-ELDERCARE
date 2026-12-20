export default function MembershipDetailLoading() {
  return (
    <main className="min-h-screen pt-20 sm:pt-24 bg-background">
      <section className="py-10 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-8 space-y-8">
          <div className="space-y-4">
            <div className="h-4 w-32 rounded bg-muted animate-pulse" />
            <div className="h-10 w-64 rounded bg-muted animate-pulse" />
          </div>
          <div className="grid gap-8 lg:gap-12 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="aspect-[16/9] w-full rounded-md border-2 border-primary/20 bg-muted animate-pulse" />
              <div className="h-56 w-full rounded-md border-2 border-primary/20 bg-card animate-pulse" />
            </div>
            <div className="lg:col-span-5 h-[520px] rounded-md border-2 border-primary/20 bg-card animate-pulse" />
          </div>
        </div>
      </section>
    </main>
  )
}
