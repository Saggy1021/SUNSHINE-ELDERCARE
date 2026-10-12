import { Skeleton, TableSkeleton } from "@/components/ui/loading-primitives"
import { Calendar } from "lucide-react"

export default function CareOperationsLoading() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
            <Calendar className="h-6 w-6 text-[#091329]" /> Care Operations
          </h1>
          <p className="text-sm text-slate-500 mt-1">Schedule and manage care visits with operational employee assignments.</p>
        </div>
        <Skeleton className="h-9 w-40 rounded-lg self-start sm:self-auto" />
      </div>

      <TableSkeleton columns={5} rows={6} />
    </div>
  )
}
