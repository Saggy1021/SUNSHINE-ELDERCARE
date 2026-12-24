import { getMemberDetails } from "@/app/actions/admin"
import { notFound } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, UserCog } from "lucide-react"
import { carePricingService } from "@/lib/services/care-plans"
import { selectAuthoritativeSubscription } from "@/lib/services/renewal-management"
import { isSerialExcludedMember } from "@/lib/constants/members"
import { MemberIdentityService } from "@/lib/services/member-identity"
import { MemberIdentityEditor } from "@/components/admin/member-identity-editor"
import { auth } from "@/auth"
import { AuthorizationService } from "@/lib/services/authorization"
import { MemberEditForm } from "./member-edit-form"

export const dynamic = "force-dynamic"
export const maxDuration = 60

export default async function AdminMemberEditPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params;
  const [member, session] = await Promise.all([getMemberDetails(id), auth()]);

  if (!member) {
    notFound();
  }

  const isOwner = session?.user?.email === "info.sunshineeldercare@gmail.com";
  const canManageMember =
    isOwner ||
    Boolean(
      session?.user?.id &&
        (await AuthorizationService.can(
          session.user.id,
          "MEMBER_MANAGE",
          session.user.email || undefined
        ))
    );

  const catalog = await carePricingService.getCatalog();
  const authoritativeSubscription = selectAuthoritativeSubscription(member.subscriptions || []);
  const isExcluded = isSerialExcludedMember(member);
  const displaySerial = isExcluded
    ? null
    : typeof member.memberProfile?.serialNumber === "number"
      ? member.memberProfile.serialNumber
      : MemberIdentityService.extractSerialFromMemberId(member.memberProfile?.memberId);

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href={`/admin/members/${member.id}`}
            className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-500 hover:text-slate-900"
            title="Back to Member Details"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
                <UserCog className="h-6 w-6 text-[#091329]" /> Edit Member
              </h1>
              {member.memberProfile?.memberId && (
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {member.memberProfile.memberId}
                </span>
              )}
              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                Ser No: {displaySerial !== null ? displaySerial : "—"}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Updating details for <span className="font-semibold text-slate-700">{member.name || member.email}</span> (System ID: <code className="font-mono">{member.id}</code>)
            </p>
          </div>
        </div>
        {!isExcluded && (
          <div className="self-start sm:self-auto">
            <MemberIdentityEditor
              userId={member.id}
              memberName={member.name || member.email}
              currentMemberId={member.memberProfile?.memberId || null}
              currentSerialNumber={displaySerial}
              triggerVariant="button"
            />
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-8">
        <MemberEditForm
          member={member}
          catalog={catalog}
          authoritativeSubscription={authoritativeSubscription}
          canMigratePlan={canManageMember && !isExcluded}
        />
      </div>
    </div>
  );
}
