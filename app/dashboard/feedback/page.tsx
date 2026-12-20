import { getFeedbackHistory, submitFeedback } from "@/app/actions/membership"
import { MessageSquarePlus } from "lucide-react"

export default async function FeedbackPage() {
  const history = await getFeedbackHistory()

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/55 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">Feedback</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary flex items-center gap-2">
            <MessageSquarePlus className="h-6 w-6 text-gold" />
            Feedback &amp; Member Support
          </h1>
          <p className="text-sm font-serif text-foreground/70 mt-0.5">Let our administration know about your care experience, suggestions, or service queries.</p>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6 items-start">
        <div className="bg-card p-6 rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850]">
          <h2 className="text-xs font-serif font-bold text-primary mb-4 border-b border-primary/10 pb-2 uppercase tracking-wider">Submit Feedback</h2>
          <form action={submitFeedback} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-primary mb-1 uppercase tracking-wider">Category *</label>
              <select name="category" required className="w-full border-2 border-primary/20 rounded-md p-2.5 text-sm bg-background text-foreground focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold">
                <option value="GENERAL">General Feedback</option>
                <option value="SERVICE_QUALITY">Service Quality</option>
                <option value="CARE_PLAN">Care Plan</option>
                <option value="SUPPORT">Support Request</option>
              </select>
            </div>
            
            <div>
              <label className="block text-xs font-bold text-primary mb-1 uppercase tracking-wider">Rating (1-5) *</label>
              <select name="rating" required className="w-full border-2 border-primary/20 rounded-md p-2.5 text-sm bg-background text-foreground focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold">
                <option value="5">5 - Excellent</option>
                <option value="4">4 - Good</option>
                <option value="3">3 - Average</option>
                <option value="2">2 - Poor</option>
                <option value="1">1 - Terrible</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-primary mb-1 uppercase tracking-wider">Message *</label>
              <textarea name="message" required className="w-full border-2 border-primary/20 rounded-md p-2.5 text-sm bg-background text-foreground focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold" rows={4} placeholder="Please detail your experience or request..." />
            </div>

            <div className="pt-2">
              <button type="submit" className="w-full glass-button-gold font-bold text-xs py-2.5 rounded-md">
                Submit Feedback
              </button>
            </div>
          </form>
        </div>

        <div className="space-y-4">
          <h2 className="text-xs font-serif font-bold text-primary uppercase tracking-wider">Your Past Submissions</h2>
          {history.length === 0 ? (
            <div className="bg-card p-8 rounded-sm border-2 border-primary/20 shadow-[3px_3px_0_#162850] text-center text-foreground/60 text-sm">
              You haven&apos;t submitted any feedback yet.
            </div>
          ) : (
            <div className="space-y-3">
              {history.map(item => (
                <div key={item.id} className="bg-card p-4 rounded-sm border-2 border-primary/15 shadow-[3px_3px_0_#162850]">
                  <div className="flex justify-between items-center mb-1.5">
                    <span className="text-xs font-semibold text-foreground">{item.category.replace('_', ' ')}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 bg-muted rounded-full text-muted-foreground border border-border/40 uppercase">{item.status}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mb-2 leading-relaxed">{item.message}</p>
                  <div className="flex justify-between items-center text-[11px] text-muted-foreground pt-1.5 border-t border-border/40">
                    <span className="font-medium text-[#B08A4A]">Rating: {item.rating}/5</span>
                    <span>{item.createdAt.toLocaleDateString('en-GB')}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
