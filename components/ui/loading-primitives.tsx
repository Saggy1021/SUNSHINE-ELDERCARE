import React from "react"
import { Loader2 } from "lucide-react"

export function Skeleton({
  className = "",
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={`skeleton-shimmer animate-pulse rounded-sm bg-muted/80 ${className}`}
      {...props}
    />
  )
}

export function CardSkeleton({
  className = "",
  lines = 3,
}: {
  className?: string
  lines?: number
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={`bg-card rounded-md border border-border/60 shadow-xs p-6 space-y-4 ${className}`}
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-4 w-12 rounded-sm" />
      </div>
      <div className="space-y-2.5 pt-2">
        {Array.from({ length: lines }).map((_, i) => (
          <Skeleton
            key={i}
            className={`h-4 ${i === lines - 1 ? "w-2/3" : "w-full"}`}
          />
        ))}
      </div>
    </div>
  )
}

export function TableSkeleton({
  columns = 5,
  rows = 5,
  className = "",
}: {
  columns?: number
  rows?: number
  className?: string
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={`bg-card rounded-md border border-border/60 shadow-xs overflow-hidden ${className}`}
    >
      <div className="p-4 border-b border-border/40 flex items-center justify-between bg-muted/30">
        <Skeleton className="h-8 w-64 rounded-sm" />
        <Skeleton className="h-8 w-24 rounded-sm" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/40 border-b border-border/50">
            <tr>
              {Array.from({ length: columns }).map((_, i) => (
                <th key={i} className="px-5 py-3.5">
                  <Skeleton className="h-4 w-20" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/30">
            {Array.from({ length: rows }).map((_, r) => (
              <tr key={r}>
                {Array.from({ length: columns }).map((_, c) => (
                  <td key={c} className="px-5 py-4">
                    <Skeleton className={`h-4 ${c === 0 ? "w-32" : c === columns - 1 ? "w-16" : "w-24"}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function MetricsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div role="status" aria-busy="true" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-card p-5 rounded-md border border-border/60 shadow-xs flex items-center justify-between"
        >
          <div className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-12" />
          </div>
          <Skeleton className="h-10 w-10 rounded-sm" />
        </div>
      ))}
    </div>
  )
}

export function ButtonSpinner({ className = "" }: { className?: string }) {
  return <Loader2 className={`h-4 w-4 animate-spin text-current ${className}`} aria-hidden="true" />
}
