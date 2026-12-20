export default function AdminRouteLoading() {
  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      <div className="pb-3 border-b border-primary/10 space-y-2">
        <div className="h-8 w-56 rounded bg-muted animate-pulse" />
        <div className="h-4 w-80 max-w-full rounded bg-muted/70 animate-pulse" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 rounded-sm border-2 border-primary/15 bg-card animate-pulse" />
        ))}
      </div>
      <div className="h-[360px] rounded-sm border-2 border-primary/15 bg-card animate-pulse" />
    </div>
  );
}
