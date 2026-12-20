export default function AdminLoading() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading admin dashboard">
      {/* Page Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-primary/10">
        <div className="space-y-2">
          <div className="h-8 w-56 skeleton-shimmer rounded-sm" />
          <div className="h-4 w-80 skeleton-shimmer rounded-sm" />
        </div>
        <div className="h-10 w-40 skeleton-shimmer rounded-md" />
      </div>

      {/* Metrics Grid Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="bg-card p-5 rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] flex items-center justify-between">
            <div className="space-y-2">
              <div className="h-3 w-24 skeleton-shimmer rounded" />
              <div className="h-7 w-12 skeleton-shimmer rounded-sm" />
            </div>
            <div className="h-10 w-10 skeleton-shimmer rounded-sm" />
          </div>
        ))}
      </div>

      {/* Content Grid Skeleton */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden flex flex-col h-full">
          <div className="px-6 py-4 border-b-2 border-primary/10 flex items-center justify-between bg-muted/40">
            <div className="h-4 w-32 skeleton-shimmer rounded" />
            <div className="h-4 w-16 skeleton-shimmer rounded-full" />
          </div>
          <div className="p-6 space-y-6 flex-1">
            {[1, 2, 3].map((section) => (
              <div key={section} className="space-y-3">
                <div className="flex justify-between">
                  <div className="h-3 w-36 skeleton-shimmer rounded" />
                  <div className="h-3 w-12 skeleton-shimmer rounded" />
                </div>
                <div className="h-16 skeleton-shimmer rounded-sm" />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6 space-y-4">
            <div className="h-4 w-48 skeleton-shimmer rounded" />
            <div className="divide-y divide-primary/10">
              {[1, 2, 3].map((row) => (
                <div key={row} className="flex justify-between items-center py-3">
                  <div className="h-4 w-40 skeleton-shimmer rounded" />
                  <div className="h-5 w-10 skeleton-shimmer rounded-full" />
                </div>
              ))}
            </div>
          </div>

          <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6 space-y-4">
            <div className="flex justify-between items-center">
              <div className="h-4 w-36 skeleton-shimmer rounded" />
              <div className="h-3 w-12 skeleton-shimmer rounded" />
            </div>
            <div className="h-16 skeleton-shimmer rounded-sm" />
          </div>
        </div>
      </div>
    </div>
  )
}
