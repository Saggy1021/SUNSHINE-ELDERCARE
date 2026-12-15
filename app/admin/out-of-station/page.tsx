import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Plane, ShieldAlert } from "lucide-react";
import { getAdminOutOfStationDashboardDataCore } from "@/lib/services/out-of-station";
import {
  OutOfStationDashboardClient,
  type SerializedAdminOosDashboard,
} from "@/components/admin/out-of-station/OutOfStationDashboardClient";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Out of Station Management — Admin" };

const ADMIN_OOS_VIEW_PERMS = [
  PERMISSIONS.MEMBER_VIEW,
  PERMISSIONS.CARE_CASE_VIEW,
  PERMISSIONS.CARE_VISIT_VIEW,
  PERMISSIONS.RENEWAL_VIEW,
];

const ADMIN_OOS_MANAGE_PERMS = [
  PERMISSIONS.MEMBER_EDIT,
  PERMISSIONS.CARE_CASE_MANAGE,
  PERMISSIONS.CARE_VISIT_MANAGE,
  PERMISSIONS.CARE_ASSIGNMENT_MANAGE,
  PERMISSIONS.RENEWAL_APPROVE,
];

export default async function AdminOutOfStationPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin/out-of-station");
  }

  const isOwner = session.user.email === "info.sunshineeldercare@gmail.com";
  const userPerms = isOwner
    ? null
    : await AuthorizationService.getUserPermissions(session.user.id);

  const canView =
    isOwner || ADMIN_OOS_VIEW_PERMS.some((p) => Boolean(userPerms?.has(p)));
  const canManage =
    isOwner || ADMIN_OOS_MANAGE_PERMS.some((p) => Boolean(userPerms?.has(p)));

  if (!canView) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] flex items-center gap-2">
            <Plane className="h-6 w-6 text-[#091329]" /> Out of Station Management
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage temporary service suspensions, validity extensions, and home escort assignments.
          </p>
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-8 text-center space-y-3">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">Access Restricted</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            You do not have permission to view Out of Station records. Contact an administrator to request access.
          </p>
          <div className="pt-2">
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shadow-sm"
            >
              Return to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const data = await getAdminOutOfStationDashboardDataCore(db);
  const serialized: SerializedAdminOosDashboard = JSON.parse(JSON.stringify(data));

  return <OutOfStationDashboardClient initialData={serialized} canManage={canManage} />;
}
