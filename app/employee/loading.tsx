import { Skeleton } from "@/components/ui/loading-primitives"
import { CalendarDays } from "lucide-react"

export default function EmployeeLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
        <div className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
            <CalendarDays className="h-6 w-6 text-[#091329]" /> My Schedule
          </h1>
          <Skeleton className="h-4 w-72" />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Upcoming Section Skeleton */}
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-border/40">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-4 w-20" />
          </div>
          {[1, 2].map((i) => (
            <div key={i} className="bg-card p-5 rounded-xl border border-border/60 shadow-xs space-y-3">
              <div className="flex justify-between items-start">
                <div className="space-y-1.5">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <div className="p-3 bg-slate-50 rounded-lg space-y-2">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          ))}
        </div>

        {/* Past Section Skeleton */}
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-border/40">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-20" />
          </div>
          {[1, 2].map((i) => (
            <div key={i} className="bg-card p-5 rounded-xl border border-border/60 shadow-xs space-y-3">
              <div className="flex justify-between items-start">
                <div className="space-y-1.5">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
              <div className="p-3 bg-slate-50 rounded-lg space-y-2">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
