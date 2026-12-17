"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { revalidatePath } from "next/cache";
import {
  adminApproveSubscriptionOrderCore,
  adminRejectSubscriptionOrderCore,
  adminApproveAddOnPurchaseCore,
  adminRejectAddOnPurchaseCore,
  getAdminUnifiedOrdersCore,
} from "@/lib/services/orders/approval";
import { emailService } from "@/lib/services/email";
import { getEmailConfig } from "@/lib/services/email/config";

async function requireOrderPermission(permission: string) {
  const session = await auth();
  if (!session?.user?.id) {
    throw new Error("Unauthorized");
  }
  const isOwner = session.user.email === "info.sunshineeldercare@gmail.com";
  if (!isOwner) {
    const allowed = await AuthorizationService.can(
      session.user.id,
      permission,
      session.user.email
    );
    if (!allowed) {
      throw new Error("Forbidden");
    }
  }
  return session.user.id;
}

async function notifyMemberOrderDecision(params: {
  userId: string;
  subject: string;
  headline: string;
  bodyText: string;
}) {
  try {
    const user = await db.user.findUnique({
      where: { id: params.userId },
      select: { email: true, name: true },
    });
    if (!user?.email) return;
    const cfg = getEmailConfig();
    await emailService.send({
      to: user.email,
      subject: params.subject,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: auto; color: #091329;">
          <h2 style="color: #091329;">${params.headline}</h2>
          <p>Dear ${user.name || "Member"},</p>
          <p>${params.bodyText}</p>
          <p style="margin-top: 20px;">
            <a href="${cfg.appBaseUrl}/dashboard" style="background: #091329; color: #fff; padding: 10px 18px; text-decoration: none; border-radius: 6px;">
              Open Member Portal
            </a>
          </p>
          <p style="color: #64748b; font-size: 12px; margin-top: 24px;">Sunshine Eldercare Team</p>
        </div>
      `,
    });
  } catch (err) {
    console.warn("[notifyMemberOrderDecision] Non-fatal email failure:", err);
  }
}

export async function getAdminUnifiedOrdersAction() {
  await requireOrderPermission(PERMISSIONS.PAYMENT_VIEW);
  return getAdminUnifiedOrdersCore(db, 100);
}

export async function adminApproveMembershipOrderAction(
  subscriptionId: string,
  notes?: string
) {
  const adminId = await requireOrderPermission(PERMISSIONS.RENEWAL_APPROVE);
  const res = await adminApproveSubscriptionOrderCore(subscriptionId, adminId, notes, db);
  if (res.success && !res.alreadyApproved && res.subscription?.userId) {
    await notifyMemberOrderDecision({
      userId: res.subscription.userId,
      subject: "Sunshine Eldercare — Your Membership Order Has Been Approved",
      headline: "Membership Approved & Activated",
      bodyText:
        "Your membership order has been reviewed and approved by our administrative team. Regular eldercare services are now active on your account.",
    });
    revalidatePath("/admin/orders");
    revalidatePath("/admin");
    revalidatePath("/admin/members");
    revalidatePath("/dashboard");
  }
  return res;
}

export async function adminRejectMembershipOrderAction(
  subscriptionId: string,
  reason: string
) {
  const adminId = await requireOrderPermission(PERMISSIONS.RENEWAL_APPROVE);
  const res = await adminRejectSubscriptionOrderCore(subscriptionId, adminId, reason, db);
  if (res.success && res.subscription?.userId) {
    await notifyMemberOrderDecision({
      userId: res.subscription.userId,
      subject: "Sunshine Eldercare — Update Regarding Your Membership Order",
      headline: "Membership Order Status Update",
      bodyText: `Your membership order could not be approved at this time. Reason: ${reason}. Please contact Sunshine Eldercare support for assistance or refund coordination.`,
    });
    revalidatePath("/admin/orders");
    revalidatePath("/admin");
    revalidatePath("/dashboard");
  }
  return res;
}

export async function adminApproveAddOnOrderAction(purchaseId: string, notes?: string) {
  const adminId = await requireOrderPermission(PERMISSIONS.RENEWAL_APPROVE);
  const res = await adminApproveAddOnPurchaseCore(purchaseId, adminId, notes, db);
  if (res.success && !res.alreadyApproved && res.purchase?.userId) {
    await notifyMemberOrderDecision({
      userId: res.purchase.userId,
      subject: `Sunshine Eldercare — ${res.purchase.addOnNameSnapshot} Approved & Activated`,
      headline: "Add-On Service Approved",
      bodyText: `Your add-on service (${res.purchase.addOnNameSnapshot} · ${res.purchase.purchaseNumber}) has been approved by our team and is now active for scheduling.`,
    });
    revalidatePath("/admin/orders");
    revalidatePath("/admin/add-ons");
    revalidatePath("/admin");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/add-ons");
  }
  return res;
}

export async function adminRejectAddOnOrderAction(purchaseId: string, reason: string) {
  const adminId = await requireOrderPermission(PERMISSIONS.RENEWAL_APPROVE);
  const res = await adminRejectAddOnPurchaseCore(purchaseId, adminId, reason, db);
  if (res.success && res.purchase?.userId) {
    await notifyMemberOrderDecision({
      userId: res.purchase.userId,
      subject: `Sunshine Eldercare — Add-On Order Update (${res.purchase.purchaseNumber})`,
      headline: "Add-On Service Status Update",
      bodyText: `Your add-on service (${res.purchase.addOnNameSnapshot}) was not approved. Reason: ${reason}. Please contact Sunshine Eldercare office for assistance.`,
    });
    revalidatePath("/admin/orders");
    revalidatePath("/admin/add-ons");
    revalidatePath("/admin");
    revalidatePath("/dashboard/add-ons");
  }
  return res;
}
