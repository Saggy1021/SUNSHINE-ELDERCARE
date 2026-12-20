export default function FaqsLoading() {
  return (
    <main className="min-h-screen bg-background pt-28 pb-20">
      <div className="mx-auto max-w-4xl px-4 sm:px-8 space-y-6">
        <div className="h-10 w-72 mx-auto rounded bg-muted animate-pulse" />
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 rounded-md border-2 border-primary/15 bg-card animate-pulse" />
        ))}
      </div>
    </main>
  )
}
