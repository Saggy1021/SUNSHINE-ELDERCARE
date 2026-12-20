export default function MembershipLoading() {
  return (
    <main className="min-h-screen bg-background pt-28 pb-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-8 space-y-10">
        <div className="mx-auto max-w-2xl text-center space-y-4">
          <div className="mx-auto h-4 w-40 rounded bg-muted animate-pulse" />
          <div className="mx-auto h-12 w-3/4 rounded bg-muted animate-pulse" />
          <div className="mx-auto h-5 w-full rounded bg-muted/70 animate-pulse" />
        </div>
        <div className="grid gap-8 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[520px] rounded-sm border-2 border-primary/20 bg-card animate-pulse" />
          ))}
        </div>
      </div>
    </main>
  )
}
