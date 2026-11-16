import { auth } from "@/auth"
import { db } from "@/lib/db"
import { redirect } from "next/navigation"

export default async function MemberCarePage() {
  const session = await auth()
  
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/dashboard/care")
  }

  // Fetch care cases related to the member's elders
  const elders = await db.elder.findMany({
    where: { userId: session.user.id },
    include: {
      cases: {
        include: {
          subscription: {
            include: {
              carePlan: true,
              customPlan: true,
            }
          },
          visits: {
            where: {
              status: { in: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED'] }
            },
            orderBy: { scheduledStart: 'desc' },
            take: 5,
          },
          notes: {
            where: { visibility: 'MEMBER_VISIBLE' },
            orderBy: { createdAt: 'desc' },
            take: 5,
            include: { author: true }
          }
        }
      }
    }
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/50 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">Care Tracking</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">Care Tracking</h1>
          <p className="text-sm text-foreground/70 mt-0.5">Monitor care activities, scheduled visits, and operational logs for your loved ones.</p>
        </div>
      </div>

      {elders.length === 0 ? (
        <div className="bg-card p-10 rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] text-center text-foreground/60 text-sm max-w-lg mx-auto">
          No care recipients registered under your family account yet.
        </div>
      ) : (
        <div className="space-y-6">
          {elders.map(elder => (
            <div key={elder.id} className="bg-card rounded-sm border-2 border-primary/20 overflow-hidden shadow-[4px_4px_0_#162850]">
              <div className="px-6 py-4 border-b-2 border-primary/10 bg-muted/40 flex items-center justify-between">
                <h3 className="text-base font-serif font-bold text-primary">{elder.firstName} {elder.lastName}</h3>
                <span className="text-xs text-foreground/60 font-medium px-2.5 py-0.5 rounded-sm bg-card border border-primary/15">Relationship: {elder.relationship}</span>
              </div>
              
              <div className="p-6">
                {elder.cases.length === 0 ? (
                  <p className="text-foreground/50 text-xs">No active care cases configured.</p>
                ) : (
                  <div className="space-y-6">
                    {elder.cases.map(careCase => (
                      <div key={careCase.id} className="space-y-4">
                        <div className="flex justify-between items-center pb-2 border-b border-primary/10">
                          <h4 className="font-serif font-bold text-primary text-sm">
                            {careCase.subscription?.carePlan?.name || careCase.subscription?.customPlan?.name || "Care Plan"}
                          </h4>
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-sm text-xs font-mono font-bold bg-emerald-500/10 text-emerald-800 border border-emerald-500/30">
                            {careCase.status}
                          </span>
                        </div>

                        {/* Recent Visits */}
                        <div>
                          <h5 className="text-xs font-bold text-foreground/60 uppercase tracking-wider mb-2.5">Recent & Upcoming Visits</h5>
                          {careCase.visits.length === 0 ? (
                            <p className="text-foreground/50 text-xs bg-card p-3 rounded-sm border-2 border-primary/10">No visits scheduled for this care case.</p>
                          ) : (
                            <ul className="space-y-2">
                              {careCase.visits.map(visit => (
                                <li key={visit.id} className="text-xs flex justify-between items-center p-3 bg-card rounded-sm border-2 border-primary/10 hover:border-gold/30 transition-colors">
                                  <span className="font-semibold text-primary">{new Date(visit.scheduledStart).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                                  <span className="text-foreground/60 font-mono">{new Date(visit.scheduledStart).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} - {new Date(visit.scheduledEnd).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                                  <span className="text-[10px] font-bold px-2 py-0.5 bg-primary/10 rounded-sm border border-primary/15 text-primary uppercase">{visit.status}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        {/* Member Visible Notes */}
                        <div>
                          <h5 className="text-xs font-bold text-foreground/60 uppercase tracking-wider mb-2.5">Care Updates & Observations</h5>
                          {careCase.notes.length === 0 ? (
                            <p className="text-foreground/50 text-xs bg-card p-3 rounded-sm border-2 border-primary/10">No updates posted yet.</p>
                          ) : (
                            <ul className="space-y-2.5">
                              {careCase.notes.map(note => (
                                <li key={note.id} className="text-xs p-3.5 bg-card border-2 border-gold/30 rounded-sm">
                                  <p className="text-foreground leading-relaxed">{note.note}</p>
                                  <div className="mt-2 text-[11px] text-foreground/60 flex justify-between pt-1.5 border-t border-gold/15">
                                    <span>By {note.author.name}</span>
                                    <span className="font-mono">{new Date(note.createdAt).toLocaleDateString('en-GB')}</span>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
