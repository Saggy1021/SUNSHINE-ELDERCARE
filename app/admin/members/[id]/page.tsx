import { getMemberDetails } from "@/app/actions/admin"
import { notFound } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, UserSquare2, Shield, ShieldAlert, CheckCircle2, Clock, CalendarDays, Receipt, FileText, ClipboardList, Activity, Edit, Calendar, Info, Plane, Car, History } from "lucide-react"
import { db } from "@/lib/db"
import { parseCalendarDateKey } from "@/lib/services/out-of-station/date-utils"
import { MembershipDateEditor } from "@/components/admin/membership-date-editor"
import { formatFullMembershipName } from "@/lib/utils/format-membership"
import { formatMembershipDate } from "../page"
import { auth } from "@/auth"
import { AuthorizationService } from "@/lib/services/authorization"
import { MemberLifecycleActions } from "@/components/admin/member-lifecycle-actions"
import { MemberIdentityEditor } from "@/components/admin/member-identity-editor"
import { MemberCustodianEditor } from "@/components/admin/member-custodian-editor"
import { isSerialExcludedMember } from "@/lib/constants/members"
import { MemberIdentityService } from "@/lib/services/member-identity"
import { carePricingService } from "@/lib/services/care-plans"
import { selectAuthoritativeSubscription } from "@/lib/services/renewal-management"
import {
  MemberPlanMigrator,
} from "@/components/admin/member-plan-migrator"
import { buildMigrationCatalog, getMigrationReasonLabel } from "@/lib/constants/plan-migration"

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function MemberDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const currentUserId = session?.user?.id;
  const isOwner = session?.user?.email === 'info.sunshineeldercare@gmail.com';

  const [memberResult, oosHistory, escortHistory, addOnPurchases, rawCatalog, activeEmployees] = await Promise.all([
    getMemberDetails(id),
    db.outOfStationRequest.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      include: {
        historyLogs: {
          orderBy: { createdAt: "desc" },
          include: {
            actor: { select: { name: true, email: true } },
          },
        },
      },
    }),
    db.escortRequest.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      include: {
        assignedEmployee: {
          select: { employeeId: true, firstName: true, lastName: true },
        },
      },
    }),
    db.addOnPurchase.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      include: {
        invoice: { select: { id: true, invoiceNumber: true, referenceNumber: true } },
      },
    }),
    carePricingService.getCatalog().catch(() => []),
    db.employee.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        designation: true,
        status: true,
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    }),
  ])
  
  if (!memberResult) notFound()
  const member: any = memberResult;

  const authoritativeSub = selectAuthoritativeSubscription(member.subscriptions || []) || member.subscriptions[0]
  const profile = member.memberProfile
  const isExcluded = isSerialExcludedMember(member)
  const migrationCatalog = buildMigrationCatalog(rawCatalog)
  const primaryMemberName = profile?.firstName
    ? `${profile.salutation || "Mr"} ${profile.firstName} ${profile.lastName || ""}`.trim()
    : member.name || member.email
  const spouseDisplayName = [
    profile?.spouseSalutation?.trim() || null,
    profile?.spouseFirstName?.trim(),
    profile?.spouseLastName?.trim(),
  ]
    .filter(Boolean)
    .join(" ")
  const hasSpouseRecord = Boolean(
    profile?.spouseFirstName || profile?.spouseLastName || profile?.spouseMobileNumber
  )
  const resolveDirectPlanName = (s: any) =>
    s?.customPlan?.name ||
    s?.carePlan?.name ||
    s?.plan?.name ||
    s?.application?.planNameSnapshot ||
    null;
  const siblingNamedPlan =
    member.subscriptions.map(resolveDirectPlanName).find(Boolean) || null;
  const planMigrations = (member.auditLogs || []).filter((l: any) => l.action === "PLAN_MIGRATED")
  const hasMemberManage = isOwner || Boolean(
    currentUserId &&
      (await AuthorizationService.can(currentUserId, "MEMBER_MANAGE", session?.user?.email || undefined))
  )
  const displaySerialNumber = isExcluded
    ? null
    : typeof profile?.serialNumber === "number"
      ? profile.serialNumber
      : MemberIdentityService.extractSerialFromMemberId(profile?.memberId)

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/members"
            className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-900 transition-colors"
            title="Back to Members"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
                <UserSquare2 className="h-6 w-6 text-[#091329]" /> Member Details
              </h1>
              {member.status === "ARCHIVED" && (
                <span className="bg-amber-100 text-amber-800 text-xs px-2.5 py-0.5 rounded-full font-semibold border border-amber-200">
                  Archived
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 font-mono mt-0.5">System ID: {member.id}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <Link
            href={`/admin/member-history?mid=${encodeURIComponent(profile?.memberId || member.id)}`}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white text-[#091329] text-sm font-semibold rounded-lg border border-slate-300 hover:bg-slate-50 shadow-2xs transition-colors"
            title="View Complete Service & Billing History"
          >
            <History className="h-4 w-4 text-[#B08A4A]" /> View Full History
          </Link>
          <Link
            href={`/admin/members/${member.id}/edit`}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#091329] text-white text-sm font-semibold rounded-lg hover:bg-[#162850] shadow-sm transition-colors"
            title="Edit Member Information"
          >
            <Edit className="h-4 w-4" /> Edit Member
          </Link>
          <MemberLifecycleActions
            memberUserId={member.id}
            memberName={member.name || member.email}
            memberId={profile?.memberId || null}
            status={member.status}
            isOwner={isOwner}
          />
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        
        {/* Left Column: Custodian, Identity, Contact, Sponsor, Emergency, Medical, Insurance */}
        <div className="space-y-6 lg:col-span-1 min-w-0">
          <MemberCustodianEditor
            memberUserId={member.id}
            currentCustodian={profile?.custodian || null}
            employees={activeEmployees}
            canManage={hasMemberManage}
          />

          {/* Identity & Profile */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2">Identity & Profile</h2>
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium text-slate-500">Name</p>
                <p className="font-semibold text-slate-900">
                  {profile?.firstName
                    ? `${profile.salutation || 'Mr'} ${profile.firstName} ${profile.lastName || ''}`.trim()
                    : member.name || "N/A"}
                </p>
              </div>
              <div>
                <p className="text-sm font-medium text-slate-500">Member ID &amp; Serial No.</p>
                <div className="flex flex-wrap items-center gap-2 mt-0.5">
                  <p className="font-mono font-bold text-slate-900">{profile?.memberId || "UNASSIGNED"}</p>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                    Ser No: {displaySerialNumber !== null ? displaySerialNumber : "—"}
                  </span>
                  {hasMemberManage && !isExcluded && (
                    <MemberIdentityEditor
                      userId={member.id}
                      memberName={member.name || member.email}
                      currentMemberId={profile?.memberId || null}
                      currentSerialNumber={displaySerialNumber}
                      triggerVariant="button"
                    />
                  )}
                </div>
              </div>
              <div>
                <p className="text-sm font-medium text-slate-500">Date of Enrolment (DOE)</p>
                <p className="font-semibold text-slate-900">
                  {profile?.enrollmentDate || profile?.dateOfEnrollment
                    ? formatMembershipDate(profile.enrollmentDate || profile.dateOfEnrollment)
                    : <span className="text-slate-400 font-normal italic">Missing / Not established</span>}
                </p>
              </div>
              <div>
                <p className="text-sm font-medium text-slate-500">Role</p>
                <span className={`inline-flex mt-1 text-xs font-semibold px-2 py-1 rounded-md ${member.role === 'ADMIN' ? 'bg-purple-100 text-purple-700' : 'bg-slate-100 text-slate-600'}`}>
                  {member.role}
                </span>
              </div>
              <div>
                <p className="text-sm font-medium text-slate-500">Joined</p>
                <p className="font-semibold text-slate-900">{member.createdAt.toLocaleDateString('en-GB')}</p>
              </div>
              {profile?.idProofType && (
                <div>
                  <p className="text-sm font-medium text-slate-500">ID Proof Type</p>
                  <p className="font-semibold text-slate-900">{profile.idProofType}</p>
                </div>
              )}
              {profile?.idProofType && (
                <div>
                  <p className="text-sm font-medium text-slate-500">ID Proof Number</p>
                  <p className="font-semibold text-slate-900">
                    {profile.idProofNumber || <span className="text-slate-400 font-normal italic">Restricted / Masked</span>}
                  </p>
                </div>
              )}
              {profile?.idProofDocument && (
                <div>
                  <p className="text-sm font-medium text-slate-500">ID Document</p>
                  <a
                    href={`/api/documents/download?docId=${profile.idProofDocument.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-600 hover:underline flex items-center gap-1 mt-1 font-medium"
                  >
                    <FileText className="h-3.5 w-3.5" /> Download ID ({profile.idProofDocument.displayName})
                  </a>
                </div>
              )}
            </div>
          </div>

          {/* Spouse / Second Member */}
          {(profile?.spouseFirstName || profile?.spouseLastName || profile?.spouseMobileNumber) && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <UserSquare2 className="h-5 w-5 text-amber-600" /> Spouse / Second Member
                </span>
                {profile.spouseStatus === "INACTIVE" && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-700">
                    Inactive
                  </span>
                )}
              </h2>
              {profile.spouseStatus === "INACTIVE" && profile.spouseInactiveReason && (
                <p className="mb-3 text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded px-2.5 py-1.5">
                  Inactive coverage note: {profile.spouseInactiveReason}
                </p>
              )}
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-medium text-slate-500">Name</p>
                  <p className="font-semibold text-slate-900">
                    {[profile.spouseSalutation?.trim() || null, profile.spouseFirstName?.trim(), profile.spouseLastName?.trim()].filter(Boolean).join(' ')}
                  </p>
                </div>
                {profile.spouseDateOfBirth && (
                  <div>
                    <p className="text-sm font-medium text-slate-500">Date of Birth</p>
                    <p className="font-semibold text-slate-900">{new Date(profile.spouseDateOfBirth).toLocaleDateString('en-GB')}</p>
                  </div>
                )}
                {profile.spouseGender && (
                  <div>
                    <p className="text-sm font-medium text-slate-500">Gender</p>
                    <p className="font-semibold text-slate-900">{profile.spouseGender}</p>
                  </div>
                )}
                {profile.spouseMobileNumber && (
                  <div>
                    <p className="text-sm font-medium text-slate-500">Mobile Number</p>
                    <p className="font-semibold text-slate-900">{profile.spouseMobileNumber}</p>
                  </div>
                )}
                {profile.spouseIdProofType && (
                  <div>
                    <p className="text-sm font-medium text-slate-500">ID Proof Type</p>
                    <p className="font-semibold text-slate-900">{profile.spouseIdProofType}</p>
                  </div>
                )}
                {profile.spouseIdProofType && (
                  <div>
                    <p className="text-sm font-medium text-slate-500">ID Proof Number</p>
                    <p className="font-semibold text-slate-900">
                      {profile.spouseIdProofNumber || <span className="text-slate-400 font-normal italic">Restricted / Masked</span>}
                    </p>
                  </div>
                )}
                {profile.spouseIdProofDocument && (
                  <div>
                    <p className="text-sm font-medium text-slate-500">Spouse ID Document</p>
                    <a
                      href={`/api/documents/download?docId=${profile.spouseIdProofDocument.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-blue-600 hover:underline flex items-center gap-1 mt-1 font-medium"
                    >
                      <FileText className="h-3.5 w-3.5" /> Download ID ({profile.spouseIdProofDocument.displayName})
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Contact */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2">Contact</h2>
            <div className="space-y-3">
              <div>
                <p className="text-sm font-medium text-slate-500">Email</p>
                <p className="font-semibold text-slate-900">{member.email}</p>
              </div>
              {profile && (
                <>
                  <div>
                    <p className="text-sm font-medium text-slate-500">Phone</p>
                    <p className="font-semibold text-slate-900">{profile.mobileNumber}</p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-500">Service Address</p>
                    <p className="font-semibold text-slate-900 whitespace-pre-wrap">{profile.serviceAddress}</p>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Sponsor */}
          {profile?.sponsor && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2 flex items-center gap-2">
                <UserSquare2 className="h-5 w-5 text-indigo-500" /> Sponsor
              </h2>
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-medium text-slate-500">Name & Relationship</p>
                  <p className="font-semibold text-slate-900">
                    {[profile.sponsor.salutation || 'Mr', profile.sponsor.firstName, profile.sponsor.lastName].filter(Boolean).join(' ') || profile.sponsor.fullName} ({profile.sponsor.relationship})
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-500">Phone</p>
                  <p className="font-semibold text-slate-900">{profile.sponsor.mobileNumber}</p>
                </div>
              </div>
            </div>
          )}

          {/* Emergency Contact */}
          {member.emergencyContact && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2 flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-red-500" /> Emergency Contact
              </h2>
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-medium text-slate-500">Name & Relationship</p>
                  <p className="font-semibold text-slate-900">{member.emergencyContact.fullName} ({member.emergencyContact.relationship})</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-500">Phone</p>
                  <p className="font-semibold text-slate-900">{member.emergencyContact.phone}</p>
                </div>
              </div>
            </div>
          )}

          {/* Insurance */}
          {profile?.insuranceDetails && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2 flex items-center gap-2">
                <Shield className="h-5 w-5 text-emerald-500" /> Insurance Details
              </h2>
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-medium text-slate-500">Provider</p>
                  <p className="font-semibold text-slate-900">{profile.insuranceDetails.providerName}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-500">Policy Number</p>
                  <p className="font-semibold text-slate-900">{profile.insuranceDetails.policyNumber}</p>
                </div>
              </div>
            </div>
          )}

          {/* Medical Authorization */}
          {profile?.medicalAuth && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2 flex items-center gap-2">
                <Activity className="h-5 w-5 text-pink-500" /> Medical Authorization
              </h2>
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-medium text-slate-500">Hospital for SOS</p>
                  <p className="font-semibold text-slate-900">{profile.medicalAuth.hospitalForSos || "N/A"}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-500">Shift Authorization</p>
                  <p className="font-semibold text-slate-900">{profile.medicalAuth.shiftAuthorization ? "Yes" : "No"}</p>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Right Column: Memberships, Financials, Audit */}
        <div className="space-y-6 lg:col-span-2">
          
          {/* Preferred Care Visit Schedule */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-2">
              <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                <Calendar className="h-5 w-5 text-[#B08A4A]" /> Preferred Care Visit Schedule
              </h2>
              <Link
                href={`/admin/members/${member.id}/edit`}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1"
              >
                <Edit className="h-3.5 w-3.5" /> Edit Preference
              </Link>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Preferred Day</p>
                <p className="text-base font-bold text-slate-900 mt-1">
                  {profile?.preferredVisitDay || <span className="text-slate-400 font-normal italic">Not Specified</span>}
                </p>
              </div>
              <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Preferred Time</p>
                <p className="text-base font-bold text-slate-900 mt-1">
                  {profile?.preferredVisitTime ? (
                    `${profile.preferredVisitTime} (IST)`
                  ) : (
                    <span className="text-slate-400 font-normal italic">Not Specified</span>
                  )}
                </p>
              </div>
            </div>
            <div className="mt-4 p-3 bg-amber-50/80 border border-amber-200/80 rounded-lg flex items-start gap-2.5 text-xs text-amber-900 leading-relaxed">
              <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                This is the member&apos;s recurring care visit preference. It does not represent a confirmed visit booking. Confirmed visits must be scheduled in Visit Schedule.
              </span>
            </div>
          </div>

          {/* Memberships (Current and History) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2">Memberships</h2>
            {member.subscriptions.length === 0 ? (
              <p className="text-slate-500 text-sm">No memberships found.</p>
            ) : (
              <div className="space-y-4">
                {member.subscriptions.map((sub: any, index: number) => {
                  const isCurrent = authoritativeSub ? sub.id === authoritativeSub.id : index === 0;
                  const rawPlanName =
                    sub.customPlan?.name ||
                    sub.carePlan?.name ||
                    sub.plan?.name ||
                    sub.application?.planNameSnapshot ||
                    siblingNamedPlan ||
                    "Membership Record";
                  const fullMembershipName = formatFullMembershipName(rawPlanName, sub.variantType, sub.durationMonths);
                  const isEditableStatus = ["ACTIVE", "EXPIRING", "SCHEDULED", "APPROVED", "PENDING"].includes(sub.status);
                  const canMigrateSub =
                    isCurrent &&
                    hasMemberManage &&
                    !isExcluded &&
                    migrationCatalog.length > 0 &&
                    isEditableStatus;
                  const migMeta: any = sub.migrationMetadata || null;
                  return (
                    <div key={sub.id} className={`p-4 rounded-lg border ${isCurrent ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'} shadow-sm`}>
                      <div className="flex justify-between items-start mb-2">
                        <div>
                          <div className="flex items-center gap-2">
                            {isCurrent && <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-200 text-amber-800 uppercase tracking-wider">Current</span>}
                            <h3 className="font-semibold text-slate-900">{fullMembershipName}</h3>
                            {sub.customPlan && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-700 uppercase tracking-wider">Custom Plan</span>
                            )}
                          </div>
                          <p className="text-sm text-slate-500 mt-1">
                            {sub.variantType ? (sub.variantType.toUpperCase() === 'COUPLE' ? 'Couple Membership' : 'Single Membership') : 'Custom Membership'} • {sub.durationMonths || '—'} Months
                          </p>
                        </div>
                        <span className={`px-3 py-1 rounded-full text-xs font-medium tracking-wide
                          ${sub.status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-600' : 
                            sub.status === 'PENDING' ? 'bg-amber-500/10 text-amber-600' :
                            sub.status === 'SCHEDULED' ? 'bg-blue-500/10 text-blue-600' :
                            sub.status === 'MIGRATED' ? 'bg-violet-500/10 text-violet-700 border border-violet-200/70' :
                            sub.status === 'EXPIRED' ? 'bg-red-500/10 text-red-600' :
                            'bg-slate-500/10 text-slate-600'}`}
                        >
                          {sub.status}
                        </span>
                      </div>
                      
                      {isCurrent || isEditableStatus ? (
                        <>
                          <MembershipDateEditor
                            subscriptionId={sub.id}
                            currentStartDate={sub.startDate ? sub.startDate.toISOString() : null}
                            currentEndDate={sub.endDate ? sub.endDate.toISOString() : null}
                            durationMonths={sub.durationMonths || 1}
                            status={sub.status}
                            extraActions={
                              canMigrateSub ? (
                                <MemberPlanMigrator
                                  memberUserId={member.id}
                                  memberName={primaryMemberName}
                                  hasSpouse={hasSpouseRecord}
                                  spouseName={spouseDisplayName || null}
                                  currentSubscription={{
                                    id: sub.id,
                                    planName: rawPlanName,
                                    carePlanId: sub.carePlanId || null,
                                    variantType: sub.variantType || null,
                                    durationMonths: sub.durationMonths || null,
                                    startDate: sub.startDate ? sub.startDate.toISOString() : null,
                                    endDate: sub.endDate ? sub.endDate.toISOString() : null,
                                    status: sub.status,
                                  }}
                                  catalog={migrationCatalog}
                                />
                              ) : undefined
                            }
                          />
                          {sub.migratedFromSubscriptionId && sub.migrationReasonDetails && (
                            <p className="text-xs text-slate-600 bg-white/80 border border-amber-200/70 rounded px-2.5 py-1.5 mt-2">
                              <span className="font-semibold text-[#091329]">
                                {getMigrationReasonLabel(sub.migrationReasonCategory)}:
                              </span>{" "}
                              {sub.migrationReasonDetails}
                              {migMeta?.previousPlanName ? ` (Migrated from ${migMeta.previousPlanName} · ${migMeta.previousTier || ""} ${migMeta.previousDurationMonths || ""}M)` : ""}
                            </p>
                          )}
                          {sub.originalEndDate &&
                            sub.endDate &&
                            parseCalendarDateKey(sub.originalEndDate) !== parseCalendarDateKey(sub.endDate) && (
                              <p className="text-xs text-emerald-700 font-medium mt-2">
                                Original Expiry before Out-of-Station extensions:{" "}
                                {sub.originalEndDate.toLocaleDateString('en-GB')}
                              </p>
                            )}
                        </>
                      ) : (
                        <>
                          {(sub.startDate || sub.endDate) && (
                            <div className="text-xs text-slate-500 flex items-center gap-4 mt-3 pt-3 border-t border-slate-100">
                              <div className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> Start: {sub.startDate?.toLocaleDateString('en-GB') || '?'}</div>
                              <div className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> End: {sub.endDate?.toLocaleDateString('en-GB') || '?'}</div>
                            </div>
                          )}
                          {sub.status === "MIGRATED" && sub.migrationReasonDetails && (
                            <p className="text-xs text-violet-800 bg-violet-50/70 border border-violet-200/60 rounded px-2.5 py-1.5 mt-2">
                              Migrated on {sub.migratedAt ? formatMembershipDate(sub.migratedAt) : "—"} —{" "}
                              <span className="font-semibold">{getMigrationReasonLabel(sub.migrationReasonCategory)}:</span>{" "}
                              {sub.migrationReasonDetails}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {planMigrations.length > 0 && (
              <div className="mt-6 pt-5 border-t border-slate-200">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">
                  Plan Migration History ({planMigrations.length})
                </h3>
                <div className="space-y-2.5">
                  {planMigrations.map((log: any) => {
                    const meta: any = log.metadata || {};
                    return (
                      <div key={log.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#091329]">
                            {meta.previousPlan || "Previous Plan"} ({meta.previousTier || "—"} · {meta.previousDuration || "—"}M) &rarr;{" "}
                            {meta.newPlan || "New Plan"} ({meta.newTier || "—"} · {meta.newDuration || "—"}M)
                          </span>
                          <span className="text-slate-500">
                            {new Date(log.createdAt).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              timeZone: "Asia/Kolkata",
                            })}
                          </span>
                        </div>
                        <p className="text-slate-700">
                          <span className="font-semibold">{getMigrationReasonLabel(meta.reasonCategory)}:</span>{" "}
                          {meta.reasonDetails || "—"}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                          <span>By: {meta.performedByName || "Administrator"}</span>
                          {meta.financialAdjustmentNote && (
                            <span>Adjustment: {meta.financialAdjustmentNote}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Renewal Requests */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2">Renewal Requests</h2>
            {member.renewalRequests.length === 0 ? (
              <p className="text-slate-500 text-sm">No renewal requests.</p>
            ) : (
              <div className="space-y-3">
                {member.renewalRequests.map((req: any) => (
                  <div key={req.id} className="flex justify-between items-center bg-slate-50 p-4 rounded-lg border border-slate-100">
                    <div>
                      <p className="font-semibold text-slate-900 text-sm">
                        {formatFullMembershipName(req.planName, req.variantType, req.durationMonths)}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">Requested Start: {req.requestedStartDate.toLocaleDateString('en-GB')}</p>
                    </div>
                    <span className={`px-2 py-1 rounded-md text-xs font-semibold
                      ${req.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                        req.status === 'REJECTED' ? 'bg-red-100 text-red-700' :
                        'bg-amber-100 text-amber-700'}`}
                    >
                      {req.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Custom Plan Agreements */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2">Custom Plan Agreements</h2>
            {(member.customPlanAgreements?.length || 0) === 0 ? (
              <p className="text-slate-500 text-sm">No custom plans.</p>
            ) : (
              <div className="space-y-3">
                {member.customPlanAgreements?.map((cp: any) => (
                  <div key={cp.id} className="flex justify-between items-center bg-slate-50 p-4 rounded-lg border border-slate-100">
                    <div>
                      <p className="font-semibold text-slate-900 text-sm">{cp.name} ({cp.durationMonths}m)</p>
                      <p className="text-xs text-slate-500 mt-1">₹{cp.totalPrice.toString()}</p>
                    </div>
                    <span className={`px-2 py-1 rounded-md text-xs font-semibold
                      ${cp.status === 'APPROVED' ? 'bg-emerald-100 text-emerald-700' :
                        cp.status === 'DRAFT' ? 'bg-slate-100 text-slate-700' :
                        'bg-amber-100 text-amber-700'}`}
                    >
                      {cp.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add-On Services & Hour Balances */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Add-On Services & Hour Balances</h2>
              <Link href="/admin/add-ons" className="text-xs font-semibold text-slate-700 hover:underline">
                Manage Add-Ons →
              </Link>
            </div>
            {addOnPurchases.length === 0 ? (
              <p className="text-slate-500 text-sm">No add-on services purchased yet.</p>
            ) : (
              <div className="space-y-3">
                {addOnPurchases.map((addon: any) => (
                  <div key={addon.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 p-3 rounded-lg border border-slate-100 text-sm">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {addon.addOnNameSnapshot} <span className="font-mono text-xs text-slate-500">({addon.purchaseNumber})</span>
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        ₹{Number(addon.totalAmount).toLocaleString("en-IN")} •{" "}
                        {addon.billingModel === "RECURRING_DURATION"
                          ? `${addon.serviceStartDate ? `From ${formatMembershipDate(addon.serviceStartDate)} · ` : ""}Expires ${addon.expiresAt ? formatMembershipDate(addon.expiresAt) : "Pending activation"}`
                          : addon.totalHoursPurchased !== null
                          ? `${addon.hoursRemaining ?? 0} / ${addon.totalHoursPurchased} hrs remaining${addon.expiresAt ? ` · Valid until ${formatMembershipDate(addon.expiresAt)}` : ""}`
                          : `${addon.quantity} unit(s)`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${addon.status === "ACTIVE" ? "bg-emerald-100 text-emerald-700" : addon.status === "REFUNDED" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>
                        {addon.status}
                      </span>
                      {addon.invoice && (
                        <a href={`/api/invoices/${addon.invoice.id}/download`} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline">
                          Invoice
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Financial Documents */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2">Financial Documents</h2>
            
            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2"><ClipboardList className="h-4 w-4" /> Payments</h3>
                {member.payments.length === 0 ? (
                  <p className="text-slate-500 text-xs">No payments found.</p>
                ) : (
                  <div className="space-y-2">
                    {member.payments.map((payment: any) => (
                      <div key={payment.id} className="flex justify-between text-sm bg-slate-50 p-2 rounded border border-slate-100">
                        <span className="text-slate-700">₹{payment.amount.toString()} ({payment.paymentMethod})</span>
                        <span className={`text-xs font-semibold ${payment.status === 'VERIFIED' ? 'text-emerald-600' : 'text-amber-600'}`}>{payment.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2"><FileText className="h-4 w-4" /> Invoices</h3>
                {member.invoices.length === 0 ? (
                  <p className="text-slate-500 text-xs">No invoices found.</p>
                ) : (
                  <div className="space-y-2">
                    {member.invoices.map((invoice: any) => (
                      <div key={invoice.id} className="flex justify-between items-center text-sm bg-slate-50 p-2 rounded border border-slate-100">
                        <div>
                          <span className="font-mono text-slate-700 text-xs">{invoice.invoiceNumber || invoice.referenceNumber}</span>
                          <span className="text-slate-500 text-xs ml-2">{invoice.issueDate.toLocaleDateString('en-GB')}</span>
                        </div>
                        <a href={`/api/invoices/${invoice.id}/download`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">
                          Download
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2"><Receipt className="h-4 w-4" /> Receipts</h3>
                {member.receipts.length === 0 ? (
                  <p className="text-slate-500 text-xs">No receipts found.</p>
                ) : (
                  <div className="space-y-2">
                    {member.receipts.map((receipt: any) => (
                      <div key={receipt.id} className="flex justify-between text-sm bg-slate-50 p-2 rounded border border-slate-100">
                        <span className="font-mono text-slate-700 text-xs">{receipt.receiptNumber}</span>
                        <span className="text-slate-500 text-xs">₹{receipt.amount.toString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-2"><FileText className="h-4 w-4" /> Documents</h3>
                {member.ownedDocuments?.length === 0 ? (
                  <p className="text-slate-500 text-xs">No documents found.</p>
                ) : (
                  <div className="space-y-2">
                    {member.ownedDocuments?.map((doc: any) => (
                      <div key={doc.id} className="flex justify-between items-center text-sm bg-slate-50 p-2 rounded border border-slate-100">
                        <div>
                          <span className="font-medium text-slate-700 text-xs">{doc.displayName}</span>
                          <span className="text-slate-500 text-[10px] ml-2 px-1.5 py-0.5 bg-slate-200 rounded">{doc.documentType}</span>
                        </div>
                        <a href={`/api/documents/download?docId=${doc.id}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">
                          Download
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Out of Station & Home Escort History */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-2">
              <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                <Plane className="h-5 w-5 text-[#B08A4A]" /> Out of Station &amp; Escort History
              </h2>
              <Link
                href="/admin/out-of-station"
                className="text-xs font-semibold text-[#091329] hover:underline"
              >
                Manage in Out of Station Portal &rarr;
              </Link>
            </div>

            {oosHistory.length === 0 && escortHistory.length === 0 ? (
              <p className="text-slate-500 text-sm">No Out of Station or Home Escort records for this member.</p>
            ) : (
              <div className="space-y-4">
                {oosHistory.map((oos: any) => (
                  <div key={oos.id} className="bg-slate-50 p-4 rounded-lg border border-slate-100 space-y-1.5">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#091329]">{oos.requestNumber}</span>
                        {oos.source === "ADMIN_MANUAL" && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-900">
                            Admin Manual{oos.createdByName ? ` (${oos.createdByName})` : ""}
                          </span>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-200 text-slate-800">
                        {oos.status}
                      </span>
                    </div>
                    {oos.adminRemarks && (
                      <p className="text-xs text-slate-600">Remarks: {oos.adminRemarks}</p>
                    )}
                    <p className="text-xs text-slate-700">
                      Requested: {oos.requestedDepartureDate.toLocaleDateString('en-GB')} – {oos.requestedReturnDate.toLocaleDateString('en-GB')} ({oos.requestedPauseDays}d)
                      {oos.approvedDepartureDate && oos.approvedReturnDate && (
                        <>
                          {" • "}Approved: {oos.approvedDepartureDate.toLocaleDateString('en-GB')} – {oos.approvedReturnDate.toLocaleDateString('en-GB')} ({oos.approvedPauseDays}d)
                        </>
                      )}
                    </p>
                    {oos.revisedMembershipExpiry && (
                      <p className="text-xs text-emerald-700 font-medium">
                        Validity Extended: {oos.originalMembershipExpiry?.toLocaleDateString('en-GB') || '—'} &rarr; {oos.revisedMembershipExpiry.toLocaleDateString('en-GB')}
                      </p>
                    )}
                    {oos.resumedAt && (
                      <p className="text-xs text-slate-600">
                        Services Resumed: {oos.resumedAt.toLocaleDateString('en-GB')}
                        {(() => {
                          const resumedEntry = oos.historyLogs?.find((h: any) => h.action === "RESUMED");
                          const actorLabel = resumedEntry?.actor?.name || resumedEntry?.actor?.email;
                          return actorLabel ? ` by ${actorLabel}` : "";
                        })()}
                      </p>
                    )}
                  </div>
                ))}

                {escortHistory.map((esc: any) => (
                  <div key={esc.id} className="bg-amber-50/50 p-3.5 rounded-lg border border-amber-200/70 space-y-1">
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#091329] inline-flex items-center gap-1.5">
                        <Car className="h-3.5 w-3.5 text-[#B08A4A]" /> {esc.escortNumber}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-100 text-amber-900">
                        {esc.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">
                      {esc.arrivalDate.toLocaleDateString('en-GB')} ({esc.confirmedPickupTime || esc.arrivalTime}) • {esc.confirmedPickupLocation || esc.pickupLocation} &rarr; {esc.destinationAddress}
                    </p>
                    {esc.assignedEmployee && (
                      <p className="text-xs text-slate-600">
                        Assigned Staff: {esc.assignedEmployee.firstName} {esc.assignedEmployee.lastName} ({esc.assignedEmployee.employeeId})
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Audit Logs */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-4 border-b border-slate-100 pb-2">Recent Audit Logs</h2>
            {member.auditLogs.length === 0 ? (
              <p className="text-slate-500 text-sm">No audit logs found.</p>
            ) : (
              <div className="space-y-3">
                {member.auditLogs.map((log: any) => (
                  <div key={log.id} className="bg-slate-50 p-3 rounded-lg border border-slate-100 text-sm">
                    <div className="flex justify-between items-start mb-1">
                      <span className="font-semibold text-slate-800">{log.action}</span>
                      <span className="text-xs text-slate-400">{log.createdAt.toLocaleString('en-GB')}</span>
                    </div>
                    <p className="text-xs text-slate-500">Entity: {log.entityType} ({log.entityId})</p>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  )
}
