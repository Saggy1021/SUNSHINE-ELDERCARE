import { getInquiries } from "@/app/actions/admin"
import { ClipboardList } from "lucide-react"

export default async function AdminInquiriesPage() {
  const inquiries = await getInquiries()

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end pb-2 border-b border-primary/10">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary flex items-center gap-2">
            <ClipboardList className="h-6 w-6 text-gold" /> Inquiries
          </h1>
          <p className="text-sm text-foreground/60 mt-1">Manage incoming public inquiries and consult requests.</p>
        </div>
      </div>

      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-primary/5 border-b border-primary/10 text-primary text-xs font-bold uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Name / Contact</th>
                <th className="px-5 py-3.5">Message</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-primary/10">
              {inquiries.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-foreground/60">
                    No inquiries found.
                  </td>
                </tr>
              ) : inquiries.map((inq) => (
                <tr key={inq.id} className="hover:bg-primary/[0.03] transition-colors">
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-primary">{inq.fullName}</p>
                    <p className="text-xs text-foreground/60 mt-0.5">{inq.email}</p>
                    {inq.phone && <p className="text-xs text-foreground/60 font-mono">{inq.phone}</p>}
                  </td>
                  <td className="px-5 py-3.5 max-w-md">
                    <p className="text-foreground/80 text-sm whitespace-pre-wrap">{inq.message}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold
                      ${inq.status === 'RESOLVED' ? 'bg-emerald-500/10 text-emerald-800 border border-emerald-500/30' :
                        inq.status === 'IN_PROGRESS' ? 'bg-sky-500/10 text-sky-800 border border-sky-500/30' :
                        'bg-amber-500/10 text-amber-800 border border-amber-500/30'}`}
                    >
                      {inq.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-foreground/60 text-xs font-mono">
                    {inq.createdAt.toLocaleDateString('en-GB')}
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
