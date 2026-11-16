import { getFeedback } from "@/app/actions/admin"
import { MessageSquare, Star } from "lucide-react"

export default async function AdminFeedbackPage() {
  const feedback = await getFeedback()

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end pb-2 border-b border-primary/10">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary flex items-center gap-2">
            <MessageSquare className="h-6 w-6 text-gold" /> Member Feedback
          </h1>
          <p className="text-sm text-foreground/60 mt-1">Review ratings, suggestions, and member satisfaction feedback.</p>
        </div>
      </div>

      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-primary/5 border-b border-primary/10 text-primary text-xs font-bold uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Member</th>
                <th className="px-5 py-3.5">Category / Rating</th>
                <th className="px-5 py-3.5">Message</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-primary/10">
              {feedback.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-foreground/60">
                    No feedback found.
                  </td>
                </tr>
              ) : feedback.map((fb) => (
                <tr key={fb.id} className="hover:bg-primary/[0.03] transition-colors">
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-primary">{fb.user.name || "Unknown"}</p>
                    <p className="text-xs text-foreground/60 mt-0.5">{fb.user.email}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <p className="text-xs font-bold text-foreground/80">{fb.category}</p>
                    <div className="flex items-center gap-0.5 mt-1">
                      {[...Array(5)].map((_, i) => (
                        <Star key={i} className={`h-3 w-3 ${i < fb.rating ? 'text-gold fill-gold' : 'text-primary/20'}`} />
                      ))}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 max-w-md">
                    <p className="text-foreground/80 text-sm whitespace-pre-wrap">{fb.message}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold
                      ${fb.status === 'RESOLVED' ? 'bg-emerald-500/10 text-emerald-800 border border-emerald-500/30' :
                        fb.status === 'RESPONDED' ? 'bg-sky-500/10 text-sky-800 border border-sky-500/30' :
                        'bg-amber-500/10 text-amber-800 border border-amber-500/30'}`}
                    >
                      {fb.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-foreground/60 text-xs font-mono">
                    {fb.createdAt.toLocaleDateString('en-GB')}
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
