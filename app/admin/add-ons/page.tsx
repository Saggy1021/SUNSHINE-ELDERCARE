import { getAddOns } from "@/app/actions/admin"
import { Package, AlertCircle } from "lucide-react"

export default async function AdminAddOnsPage() {
  const addOns = await getAddOns()

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end pb-2 border-b border-primary/10">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary flex items-center gap-2">
            <Package className="h-6 w-6 text-gold" /> Add-ons Catalog
          </h1>
          <p className="text-sm text-foreground/60 mt-1">View available membership add-ons and ancillary services.</p>
        </div>
      </div>

      <div className="bg-gold/10 border border-gold/30 p-4 rounded-xl flex gap-3 text-primary backdrop-blur-xs">
        <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-gold" />
        <div className="text-sm">
          <p className="font-bold mb-0.5 font-serif text-primary">Catalog Governance Notice</p>
          <p className="text-foreground/75 text-xs">These add-ons are managed centrally. Modifying unit prices or changing commercial tiers is restricted to authoritative Care Plan catalog releases.</p>
        </div>
      </div>

      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-primary/5 border-b border-primary/10 text-primary text-xs font-bold uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Name</th>
                <th className="px-5 py-3.5">Description</th>
                <th className="px-5 py-3.5">Price</th>
                <th className="px-5 py-3.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-primary/10">
              {addOns.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-foreground/60">
                    No add-ons found.
                  </td>
                </tr>
              ) : addOns.map((addon) => (
                <tr key={addon.id} className="hover:bg-primary/[0.03] transition-colors">
                  <td className="px-5 py-3.5 font-semibold text-primary">
                    {addon.name}
                  </td>
                  <td className="px-5 py-3.5 text-foreground/70">
                    {addon.description || "N/A"}
                  </td>
                  <td className="px-5 py-3.5 font-bold font-mono tabular-nums text-primary">
                    ₹{addon.price}
                  </td>
                  <td className="px-5 py-3.5">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold
                      ${addon.active ? 'bg-emerald-500/10 text-emerald-800 border border-emerald-500/30' : 'bg-muted text-foreground/60 border border-border'}`}
                    >
                      {addon.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
