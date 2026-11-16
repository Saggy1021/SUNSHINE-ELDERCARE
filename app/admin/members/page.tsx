import { getMembers } from "@/app/actions/admin"
import Link from "next/link"
import { Users, Search, Shield, ChevronRight } from "lucide-react"
import { MembersSearch } from "./members-search"

export default async function AdminMembersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string, p?: string }>
}) {
  const { q, p } = await searchParams;
  const page = p ? parseInt(p, 10) : 1;
  const { members, total, pages } = await getMembers(q, page)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-primary/10">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary flex items-center gap-2">
            <Users className="h-6 w-6 text-gold" /> Members
          </h1>
          <p className="text-sm text-foreground/60 mt-1">Manage user accounts and eldercare memberships.</p>
        </div>
        <Link 
          href="/admin/members/new" 
          className="inline-flex items-center gap-2 px-5 py-2.5 glass-button-primary text-sm font-bold rounded-lg transition-all duration-200 self-start sm:self-auto"
        >
          + Create Member
        </Link>
      </div>

      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
        <div className="p-4 border-b-2 border-primary/10 flex items-center gap-4 bg-muted/40">
          <MembersSearch />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-primary/5 border-b border-primary/10 text-primary text-xs font-bold uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Name</th>
                <th className="px-5 py-3.5">Email</th>
                <th className="px-5 py-3.5">Role</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Joined</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-primary/10">
              {members.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-foreground/60">
                    No members found.
                  </td>
                </tr>
              ) : members.map((member) => (
                <tr key={member.id} className="hover:bg-primary/[0.03] transition-colors">
                  <td className="px-5 py-3.5 font-semibold text-primary">
                    {member.name || "N/A"}
                  </td>
                  <td className="px-5 py-3.5 text-foreground/70">
                    {member.email}
                  </td>
                  <td className="px-5 py-3.5">
                    {member.role === "ADMIN" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-primary bg-primary/10 border border-primary/20 px-2.5 py-0.5 rounded-full">
                        <Shield className="h-3 w-3 text-gold" /> Admin
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-foreground/70 bg-card px-2.5 py-0.5 rounded-full border border-primary/10">User</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5">
                    {member.subscriptions[0] ? (
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tracking-wide
                        ${member.subscriptions[0].status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-800 border border-emerald-500/30' :
                          member.subscriptions[0].status === 'PENDING' ? 'bg-amber-500/10 text-amber-800 border border-amber-500/30' :
                          member.subscriptions[0].status === 'SCHEDULED' ? 'bg-sky-500/10 text-sky-800 border border-sky-500/30' :
                          member.subscriptions[0].status === 'EXPIRED' ? 'bg-rose-500/10 text-rose-800 border border-rose-500/30' :
                          'bg-muted text-foreground/70 border border-border'}`}
                      >
                        {member.subscriptions[0].status}
                      </span>
                    ) : (
                      <span className="text-xs text-foreground/40 font-mono">None</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-foreground/60 text-xs font-mono">
                    {member.createdAt.toLocaleDateString('en-GB')}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <Link 
                      href={`/admin/members/${member.id}`} 
                      className="inline-flex items-center justify-center p-1.5 text-primary/70 hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
                      title="View Member Details"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="p-4 border-t border-primary/10 flex items-center justify-between bg-primary/[0.02] text-sm">
          <div className="text-foreground/70 text-xs sm:text-sm">
            Showing <span className="font-bold text-primary font-mono">{members.length}</span> of <span className="font-bold text-primary font-mono">{total}</span> members
          </div>
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={`/admin/members?${q ? 'q=' + q + '&' : ''}p=${page - 1}`} className="px-3 py-1.5 bg-card/80 border border-primary/20 text-primary text-xs font-bold rounded-lg hover:bg-primary/10 shadow-xs transition-colors">
                Previous
              </Link>
            )}
            {page < pages && (
              <Link href={`/admin/members?${q ? 'q=' + q + '&' : ''}p=${page + 1}`} className="px-3 py-1.5 bg-card/80 border border-primary/20 text-primary text-xs font-bold rounded-lg hover:bg-primary/10 shadow-xs transition-colors">
                Next
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
