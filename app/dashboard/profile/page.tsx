import { getMemberProfile } from "@/app/actions/profile"
import MemberProfileForm from "./member-profile-form"

export default async function ProfilePage() {
  const profile = await getMemberProfile()

  if (!profile) {
    return (
      <div className="bg-card p-8 rounded-sm border-2 border-primary/20 text-center shadow-[4px_4px_0_#162850] max-w-lg mx-auto">
        <h2 className="text-xl font-serif font-bold text-primary mb-2">Profile Not Found</h2>
        <p className="text-foreground/60 text-sm">We could not locate your member profile.</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/50 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">My Profile</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">My Profile</h1>
          <p className="text-sm text-foreground/70 mt-0.5">Manage your personal information, address, and primary contact details.</p>
        </div>
      </div>

      <MemberProfileForm profile={profile} />
    </div>
  )
}
