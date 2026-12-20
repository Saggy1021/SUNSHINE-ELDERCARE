export default function ServicesLoading() {
  return (
    <main className="min-h-screen bg-background pt-28 pb-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-8 space-y-8">
        <div className="h-10 w-80 mx-auto rounded bg-muted animate-pulse" />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-64 rounded-sm border-2 border-primary/15 bg-card animate-pulse" />
          ))}
        </div>
      </div>
    </main>
  )
}
