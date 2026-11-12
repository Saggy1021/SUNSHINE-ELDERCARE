import { Skeleton, CardSkeleton } from "@/components/ui/loading-primitives"

export default function RootLoading() {
  return (
    <div className="min-h-screen bg-background" role="status" aria-busy="true">
      {/* Top Navigation skeleton */}
      <div className="h-20 border-b border-border/30 bg-background/80 px-6 sm:px-8 flex items-center justify-between">
        <Skeleton className="h-10 w-44 rounded-sm" />
        <div className="hidden lg:flex items-center gap-6">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-16" />
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-20 rounded-full" />
          <Skeleton className="h-9 w-24 rounded-full" />
        </div>
      </div>

      {/* Hero Section skeleton */}
      <div className="mx-auto max-w-7xl px-6 py-20 lg:py-28 grid gap-12 lg:grid-cols-2 items-center">
        <div className="space-y-6">
          <Skeleton className="h-6 w-36 rounded-full" />
          <div className="space-y-3">
            <Skeleton className="h-14 w-full sm:w-4/5 rounded-sm" />
            <Skeleton className="h-10 w-2/3 rounded-sm" />
          </div>
          <div className="space-y-2 pt-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-3/4" />
          </div>
          <div className="flex gap-4 pt-4">
            <Skeleton className="h-12 w-44 rounded-full" />
            <Skeleton className="h-12 w-36 rounded-full" />
          </div>
        </div>
        <div className="hidden lg:flex justify-center">
          <Skeleton className="h-96 w-96 rounded-full" />
        </div>
      </div>

      {/* Content grid preview */}
      <div className="mx-auto max-w-7xl px-6 py-12">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <CardSkeleton lines={3} />
          <CardSkeleton lines={3} />
          <CardSkeleton lines={3} />
        </div>
      </div>
    </div>
  )
}

