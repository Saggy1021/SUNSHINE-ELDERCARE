import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getAdminStaffReviewsLedgerCore } from "@/lib/services/staff-reviews";
import { StaffReviewsClient } from "@/components/admin/staff-reviews/StaffReviewsClient";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const metadata = {
  title: "Staff Reviews & Visit Cashflow — Admin Portal | Sunshine Eldercare",
};

export default async function AdminStaffReviewsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin/staff-reviews");
  }

  const isOwner = session.user.email === "info.sunshineeldercare@gmail.com";
  const userPerms = isOwner
    ? null
    : await AuthorizationService.getUserPermissions(session.user.id);

  const canView =
    isOwner ||
    Boolean(
      userPerms?.has(PERMISSIONS.FEEDBACK_VIEW) ||
        userPerms?.has(PERMISSIONS.CARE_VISIT_VIEW) ||
        userPerms?.has(PERMISSIONS.CARE_VISIT_MANAGE) ||
        userPerms?.has(PERMISSIONS.MEMBER_VIEW)
    );

  if (!canView) {
    redirect("/admin");
  }

  const data = await getAdminStaffReviewsLedgerCore(db);

  return <StaffReviewsClient initialData={data} />;
}
