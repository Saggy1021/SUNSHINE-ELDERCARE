import React from "react";
import { Activity } from "lucide-react";

export default function CareLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading Care Operations">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-primary/10">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="h-6 w-6 text-gold" />
            <div className="h-7 w-44 skeleton-shimmer rounded-sm" />
          </div>
          <div className="h-4 w-72 skeleton-shimmer rounded-sm mt-1.5" />
        </div>
      </div>

      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden p-6 space-y-4">
        <div className="h-9 w-64 skeleton-shimmer rounded-sm mb-4" />
        {[1, 2, 3, 4, 5].map((row) => (
          <div key={row} className="flex items-center justify-between py-3 border-b border-primary/10 last:border-0">
            <div className="space-y-1">
              <div className="h-4 w-44 skeleton-shimmer rounded" />
              <div className="h-3 w-32 skeleton-shimmer rounded" />
            </div>
            <div className="h-5 w-24 skeleton-shimmer rounded" />
            <div className="h-6 w-20 skeleton-shimmer rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
