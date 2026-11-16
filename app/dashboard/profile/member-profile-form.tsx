"use client"

import { useState } from "react"
import { UserCircle } from "lucide-react"

export default function MemberProfileForm({ profile }: { profile: any }) {
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setSuccess(false)
    
    try {
      const formData = new FormData(e.currentTarget)
      // Import action dynamically to avoid client-side module errors if any server dependencies bleed
      const { updateMemberProfile } = await import('@/app/actions/profile')
      const res = await updateMemberProfile(formData)
      
      if (res.success) {
        setSuccess(true)
      } else {
        setError(res.error || "Failed to update profile")
      }
    } catch (err) {
      setError("An unexpected error occurred")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] p-6 sm:p-8 max-w-3xl">
      <h2 className="text-base font-serif font-bold text-primary mb-5 flex items-center gap-2">
        <UserCircle className="h-5 w-5 text-gold" />
        Basic Information
      </h2>
      
      {success && (
        <div className="mb-6 p-4 bg-emerald-500/10 text-emerald-800 rounded-sm border border-emerald-500/30 text-sm font-medium">
          Profile updated successfully!
        </div>
      )}

      {error && (
        <div className="mb-6 p-4 bg-rose-500/10 text-rose-800 rounded-sm border border-rose-500/30 text-sm font-medium">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70 mb-1.5">First Name</label>
            <input 
              name="firstName" 
              defaultValue={profile.firstName} 
              required
              className="w-full rounded-sm border-2 border-primary/20 bg-card px-3.5 py-2 text-sm text-foreground focus:border-gold focus:ring-1 focus:ring-gold outline-none transition-colors" 
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70 mb-1.5">Last Name</label>
            <input 
              name="lastName" 
              defaultValue={profile.lastName} 
              required
              className="w-full rounded-sm border-2 border-primary/20 bg-card px-3.5 py-2 text-sm text-foreground focus:border-gold focus:ring-1 focus:ring-gold outline-none transition-colors" 
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70 mb-1.5">Mobile Number</label>
            <input 
              name="mobileNumber" 
              defaultValue={profile.mobileNumber} 
              required
              className="w-full rounded-sm border-2 border-primary/20 bg-card px-3.5 py-2 text-sm text-foreground focus:border-gold focus:ring-1 focus:ring-gold outline-none transition-colors" 
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70 mb-1.5">Alternate Number (Optional)</label>
            <input 
              name="alternateNumber" 
              defaultValue={profile.alternateNumber || ''} 
              className="w-full rounded-sm border-2 border-primary/20 bg-card px-3.5 py-2 text-sm text-foreground focus:border-gold focus:ring-1 focus:ring-gold outline-none transition-colors" 
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70 mb-1.5">Service Address</label>
          <textarea 
            name="serviceAddress" 
            defaultValue={profile.serviceAddress} 
            required
            rows={3}
            className="w-full rounded-sm border-2 border-primary/20 bg-card px-3.5 py-2 text-sm text-foreground focus:border-gold focus:ring-1 focus:ring-gold outline-none transition-colors" 
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-foreground/70 mb-1.5">Nearest Landmark (Optional)</label>
          <input 
            name="nearestLandmark" 
            defaultValue={profile.nearestLandmark || ''} 
            className="w-full rounded-sm border-2 border-primary/20 bg-card px-3.5 py-2 text-sm text-foreground focus:border-gold focus:ring-1 focus:ring-gold outline-none transition-colors" 
          />
        </div>

        <div className="bg-muted/40 p-4 rounded-sm border-2 border-primary/10">
          <p className="text-xs text-foreground/60 mb-3">
            Sensitive information such as ID Proof, Insurance, and Date of Birth can only be modified by contacting support to ensure security and compliance.
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-foreground/50">ID Proof</p>
              <p className="text-sm font-mono font-semibold text-primary">{profile.idProofType} - {profile.idProofNumber}</p>
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-foreground/50">Date of Birth</p>
              <p className="text-sm font-mono font-semibold text-primary">{new Date(profile.dateOfBirth).toLocaleDateString()}</p>
            </div>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button 
            type="submit" 
            disabled={loading}
            className="glass-button-primary px-6 py-2.5 rounded-sm font-bold text-xs disabled:opacity-50 transition-all"
          >
            {loading ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  )
}
