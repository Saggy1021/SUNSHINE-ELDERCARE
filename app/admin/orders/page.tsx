import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { redirect } from "next/navigation";
import {
  getAdminUnifiedOrdersCore,
  getAdminApplicationsListCore,
} from "@/lib/services/orders/approval";
import { AdminOrdersClient } from "@/components/admin/orders/AdminOrdersClient";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Orders & Approvals — Admin" };

export default async function AdminOrdersPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin/orders");
  }

  const isOwner = session.user.email === "info.sunshineeldercare@gmail.com";
  const perms = isOwner
    ? null
    : await AuthorizationService.getUserPermissions(session.user.id);

  const canView =
    isOwner ||
    Boolean(
      perms?.has(PERMISSIONS.PAYMENT_VIEW) ||
        perms?.has(PERMISSIONS.RENEWAL_VIEW) ||
        perms?.has(PERMISSIONS.RENEWAL_APPROVE)
    );

  if (!canView) {
    redirect("/admin");
  }

  const canApprove =
    isOwner || Boolean(perms?.has(PERMISSIONS.RENEWAL_APPROVE));

  const [orders, applications] = await Promise.all([
    getAdminUnifiedOrdersCore(db, 100),
    getAdminApplicationsListCore(db, 100),
  ]);

  return (
    <AdminOrdersClient
      initialOrders={orders}
      initialApplications={applications}
      canApprove={canApprove}
    />
  );
}
