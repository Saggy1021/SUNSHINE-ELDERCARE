import { getMembers } from "@/app/actions/admin"
import Link from "next/link"
import { Users, ChevronRight, ArrowUpDown } from "lucide-react"
import { MembersSearch } from "./members-search"
import { auth } from "@/auth"
import { db } from "@/lib/db"
import { AuthorizationService } from "@/lib/services/authorization"
import { isSerialExcludedMember } from "@/lib/constants/members"
import { MemberIdentityEditor } from "@/components/admin/member-identity-editor"

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function formatMembershipDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export default async function AdminMembersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; p?: string; sort?: string; dir?: string; custodian?: string }>
}) {
  const { q, p, sort: rawSort, dir, custodian } = await searchParams;
  const sort = rawSort || "serNo";
  const page = p ? parseInt(p, 10) : 1;
  const limit = 50;
  const sortDirection = dir === "desc" ? "desc" : "asc";
  const [{ members, total, pages, archivedCount }, hasMemberManage, activeEmployees] = await Promise.all([
    getMembers(q, page, limit, sort, sortDirection, false, custodian),
    auth().then(async (session) => {
      const isOwner = session?.user?.email === "info.sunshineeldercare@gmail.com";
      if (isOwner) return true;
      if (!session?.user?.id) return false;
      return AuthorizationService.can(session.user.id, "MEMBER_MANAGE", session.user.email);
    }),
    db.employee.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        designation: true,
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ]);

  const baseParams = new URLSearchParams();
  if (q) baseParams.set("q", q);
  if (custodian) baseParams.set("custodian", custodian);
  if (p) baseParams.set("p", p);

  const getSortUrl = (columnKey: string) => {
    const nextDir = sort === columnKey && sortDirection === "asc" ? "desc" : "asc";
    const params = new URLSearchParams(baseParams);
    params.set("sort", columnKey);
    params.set("dir", nextDir);
    return `/admin/members?${params.toString()}`;
  };

  const getPageUrl = (targetPage: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (custodian) params.set("custodian", custodian);
    if (sort) {
      params.set("sort", sort);
      params.set("dir", sortDirection);
    }
    params.set("p", String(targetPage));
    return `/admin/members?${params.toString()}`;
  };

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

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b-2 border-primary/15">
        <Link
          href="/admin/members"
          className="px-4 py-2 text-sm font-bold border-b-2 border-primary text-primary -mb-[2px] flex items-center gap-2"
        >
          <span>Active Members</span>
          <span className="px-2 py-0.5 text-xs rounded-full bg-primary/10 text-primary font-mono">
            {total}
          </span>
        </Link>
        <Link
          href="/admin/members/archived"
          className="px-4 py-2 text-sm font-medium border-b-2 border-transparent text-foreground/60 hover:text-primary hover:border-gold -mb-[2px] flex items-center gap-2 transition-colors"
        >
          <span>Archived Members</span>
          {archivedCount && archivedCount > 0 ? (
            <span className="px-2 py-0.5 text-xs rounded-full bg-amber-100 text-amber-800 font-semibold font-mono">
              {archivedCount}
            </span>
          ) : (
            <span className="px-2 py-0.5 text-xs rounded-full bg-muted text-foreground/60 font-mono">
              0
            </span>
          )}
        </Link>
      </div>

      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
        <div className="p-4 border-b-2 border-primary/10 flex items-center gap-4 bg-muted/40">
          <MembersSearch custodians={activeEmployees} />
        </div>

        {/* Compact, horizontally scrollable table with sticky headers */}
        <div className="overflow-x-auto max-h-[calc(100vh-240px)] overflow-y-auto">
          <table className="min-w-[1900px] w-full text-left text-xs border-collapse">
            <thead className="sticky top-0 bg-card/95 backdrop-blur-xs z-10 border-b-2 border-primary/15 text-primary text-[11px] font-bold uppercase tracking-wider shadow-2xs">
              <tr>
                {/* 1. Ser No */}
                <th className="px-3.5 py-3 text-center w-16">
                  <Link href={getSortUrl("serNo")} className="inline-flex items-center gap-1 hover:text-[#091329]">
                    <span>Ser No</span>
                    <ArrowUpDown className={`h-3 w-3 ${sort === 'serNo' ? 'text-[#091329]' : 'text-slate-400'}`} />
                  </Link>
                </th>

                {/* 2. MID */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <Link href={getSortUrl("mid")} className="inline-flex items-center gap-1 hover:text-[#091329]">
                    <span>MID</span>
                    <ArrowUpDown className={`h-3 w-3 ${sort === 'mid' ? 'text-[#091329]' : 'text-slate-400'}`} />
                  </Link>
                </th>

                {/* 3. Name of Primary Member */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <Link href={getSortUrl("primaryMember")} className="inline-flex items-center gap-1 hover:text-[#091329]">
                    <span>Name of Primary Member</span>
                    <ArrowUpDown className={`h-3 w-3 ${sort === 'primaryMember' ? 'text-[#091329]' : 'text-slate-400'}`} />
                  </Link>
                </th>

                {/* 4. Name of Secondary Member */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <span>Name of Secondary Member</span>
                </th>

                {/* 5. Custodian */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <span>Custodian</span>
                </th>

                {/* 5. DOE */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <span>DOE</span>
                </th>

                {/* 6. Service */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <span>Service</span>
                </th>

                {/* 7. From */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <Link href={getSortUrl("from")} className="inline-flex items-center gap-1 hover:text-[#091329]">
                    <span>From</span>
                    <ArrowUpDown className={`h-3 w-3 ${sort === 'from' ? 'text-[#091329]' : 'text-slate-400'}`} />
                  </Link>
                </th>

                {/* 8. To */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <Link href={getSortUrl("to")} className="inline-flex items-center gap-1 hover:text-[#091329]">
                    <span>To</span>
                    <ArrowUpDown className={`h-3 w-3 ${sort === 'to' ? 'text-[#091329]' : 'text-slate-400'}`} />
                  </Link>
                </th>

                {/* 9. Service Address */}
                <th className="px-3.5 py-3 whitespace-nowrap min-w-[280px] max-w-md">
                  <span>Service Address</span>
                </th>

                {/* 10. Primary Mobile No */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <span>Primary Mobile No</span>
                </th>

                {/* 11. Secondary Mobile No */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <span>Secondary Mobile No</span>
                </th>

                {/* 12. Email ID */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <span>Email ID</span>
                </th>

                {/* 13. Blood Group */}
                <th className="px-3.5 py-3 text-center whitespace-nowrap">
                  <span>Blood Group</span>
                </th>

                {/* 14. Medical Condition */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <span>Medical Condition</span>
                </th>

                {/* 15. Health Insurance */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <span>Health Insurance</span>
                </th>

                {/* 16. SCH Visit */}
                <th className="px-3.5 py-3 whitespace-nowrap">
                  <span>SCH Visit</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {members.length === 0 ? (
                <tr>
                  <td colSpan={17} className="px-6 py-12 text-center text-slate-500">
                    No members found.
                  </td>
                </tr>
              ) : members.map((member: any) => {
                const sub = member.subscriptions?.[0];
                const custodian = member.custodian || member.memberProfile?.custodian || null;
                return (
                  <tr key={member.id} className="hover:bg-slate-50/70 transition-colors">
                    {/* 1. Ser No */}
                    <td className="px-3.5 py-3 text-center font-mono text-xs text-slate-500 whitespace-nowrap w-16">
                      {member.serialNumber !== null && member.serialNumber !== undefined ? (
                        <span className="font-semibold text-slate-800">{member.serialNumber}</span>
                      ) : (
                        <span className="text-slate-400 font-mono">—</span>
                      )}
                    </td>

                    {/* 2. MID */}
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {member.memberProfile?.memberId ? (
                          <Link
                            href={`/admin/members/${member.id}`}
                            className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200/60 px-2 py-0.5 rounded hover:bg-indigo-100 hover:border-indigo-300 transition-colors"
                            title="View Member Details"
                          >
                            <span>{member.memberProfile.memberId}</span>
                            <ChevronRight className="h-3 w-3 text-indigo-400" />
                          </Link>
                        ) : (
                          <span className="text-slate-400 font-mono text-xs">—</span>
                        )}
                        {hasMemberManage && !isSerialExcludedMember(member) && (
                          <MemberIdentityEditor
                            userId={member.id}
                            memberName={member.name || member.email}
                            currentMemberId={member.memberProfile?.memberId || null}
                            currentSerialNumber={member.serialNumber ?? null}
                            triggerVariant="icon"
                          />
                        )}
                      </div>
                    </td>

                    {/* 3. Name of Primary Member */}
                    <td className="px-3.5 py-3 font-medium text-slate-900 whitespace-nowrap">
                      <Link
                        href={`/admin/members/${member.id}`}
                        className="inline-flex items-center gap-1.5 hover:text-[#B08A4A] transition-colors"
                        title="View Member Details"
                      >
                        <span className="font-semibold">{member.name || "—"}</span>
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400 hover:text-[#091329]" />
                      </Link>
                    </td>

                    {/* 4. Name of Secondary Member */}
                    <td className="px-3.5 py-3 text-slate-700 whitespace-nowrap">
                      {member.secondaryName || "—"}
                    </td>

                    {/* 5. Custodian */}
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      {custodian ? (
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/80"
                          title={`${custodian.name} (${custodian.employeeId})`}
                        >
                          <span>{custodian.name}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-500 border border-slate-200">
                          Unassigned
                        </span>
                      )}
                    </td>

                    {/* 5. DOE: Permanent original date of enrollment. Never substitute account creation or renewal dates. */}
                    <td className="px-3.5 py-3 text-slate-600 text-xs whitespace-nowrap font-medium">
                      {member.memberProfile?.enrollmentDate || member.memberProfile?.dateOfEnrollment
                        ? formatMembershipDate(member.memberProfile.enrollmentDate || member.memberProfile.dateOfEnrollment)
                        : "—"}
                    </td>

                    {/* 6. Service */}
                    <td className="px-3.5 py-3 text-slate-700 text-xs whitespace-nowrap">
                      {member.service || "—"}
                    </td>

                    {/* 7. From */}
                    <td className="px-3.5 py-3 text-slate-600 text-xs whitespace-nowrap font-medium">
                      {formatMembershipDate(sub?.startDate)}
                    </td>

                    {/* 8. To */}
                    <td className="px-3.5 py-3 text-slate-600 text-xs whitespace-nowrap font-medium">
                      {formatMembershipDate(sub?.endDate)}
                    </td>

                    {/* 9. Service Address (Fully visible, wrapped without truncation) */}
                    <td className="px-3.5 py-3 text-slate-700 text-xs whitespace-normal break-words min-w-[280px] max-w-md leading-relaxed">
                      {member.memberProfile?.serviceAddress || "—"}
                    </td>

                    {/* 10. Primary Mobile No */}
                    <td className="px-3.5 py-3 text-slate-700 font-mono text-xs whitespace-nowrap">
                      {member.memberProfile?.mobileNumber || "—"}
                    </td>

                    {/* 11. Secondary Mobile No */}
                    <td className="px-3.5 py-3 text-slate-700 font-mono text-xs whitespace-nowrap">
                      {member.memberProfile?.spouseMobileNumber || "—"}
                    </td>

                    {/* 12. Email ID */}
                    <td className="px-3.5 py-3 text-slate-600 text-xs whitespace-nowrap">
                      {member.email || "—"}
                    </td>

                    {/* 13. Blood Group */}
                    <td className="px-3.5 py-3 text-center whitespace-nowrap">
                      {member.memberProfile?.bloodGroup ? (
                        <span className="inline-block bg-slate-100 text-slate-800 font-semibold font-mono px-2 py-0.5 rounded border border-slate-200">
                          {member.memberProfile.bloodGroup}
                        </span>
                      ) : (
                        <span className="text-slate-400 font-mono">—</span>
                      )}
                    </td>

                    {/* 14. Medical Condition */}
                    <td className="px-3.5 py-3 text-slate-600 text-xs max-w-xs truncate" title={member.maskedMedicalConditions || ""}>
                      {member.maskedMedicalConditions || "—"}
                    </td>

                    {/* 15. Health Insurance */}
                    <td className="px-3.5 py-3 text-slate-600 text-xs whitespace-nowrap">
                      {member.insuranceProvider || "—"}
                    </td>

                    {/* 16. SCH Visit */}
                    <td className="px-3.5 py-3 text-slate-700 text-xs whitespace-nowrap font-medium">
                      {member.preferredScheduleDisplay || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="p-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/50 text-sm">
          <div className="text-slate-500 text-xs sm:text-sm">
            Showing <span className="font-medium text-slate-900">{members.length}</span> of <span className="font-medium text-slate-900">{total}</span> members
          </div>
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={getPageUrl(page - 1)} className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 text-xs font-medium rounded-md hover:bg-slate-50 shadow-2xs transition-colors">
                Previous
              </Link>
            )}
            {page < pages && (
              <Link href={getPageUrl(page + 1)} className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 text-xs font-medium rounded-md hover:bg-slate-50 shadow-2xs transition-colors">
                Next
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
