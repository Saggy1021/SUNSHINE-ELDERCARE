"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { RateLimitService } from "@/lib/services/rate-limit";
import { emailService } from "@/lib/services/email";
import { getEmailConfig } from "@/lib/services/email/config";
import {
  submitMembershipApplicationCore,
  submitDraftApplicationCore,
  submitAdditionalInfoResponseCore,
  acknowledgeModifiedApplicationCore,
  cancelApplicationCore,
  adminMarkApplicationUnderReviewCore,
  adminRequestAdditionalInfoCore,
  adminModifyApplicationPackageCore,
  adminApproveApplicationCore,
  adminRejectApplicationCore,
  type ApplicationAddOnSelectionInput,
} from "@/lib/services/applications";

async function requireAdminPermission(permission: string) {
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

async function sendApplicationEmail(params: {
  to: string | null | undefined;
  subject: string;
  headline: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaPath?: string;
}) {
  if (!params.to) return;
  try {
    const cfg = getEmailConfig();
    await emailService.send({
      to: params.to,
      subject: params.subject,
      html: `
        <div style="font-family: sans-serif; max-width: 600px; margin: auto; color: #091329; line-height: 1.55;">
          <h2 style="color: #091329; margin-bottom: 12px;">${params.headline}</h2>
          ${params.bodyHtml}
          ${
            params.ctaLabel && params.ctaPath
              ? `<p style="margin-top: 22px;">
                   <a href="${cfg.appBaseUrl}${params.ctaPath}" style="background: #091329; color: #fff; padding: 12px 20px; text-decoration: none; border-radius: 8px; display: inline-block; font-weight: 600;">
                     ${params.ctaLabel}
                   </a>
                 </p>`
              : ""
          }
          <p style="color: #64748b; font-size: 12px; margin-top: 26px;">
            Sunshine Eldercare · Compassionate Care for Seniors
          </p>
        </div>
      `,
    });
  } catch (err) {
    console.warn("[sendApplicationEmail] Non-fatal email failure:", err);
  }
}

export async function submitMembershipApplicationAction(input: {
  planSlug: string;
  variantType: "SINGLE" | "COUPLE";
  months: number;
  addOns?: ApplicationAddOnSelectionInput[];
  applicantNotes?: string | null;
  saveAsDraft?: boolean;
  idempotencyKey?: string | null;
  correlationId?: string | null;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    return {
      success: false as const,
      error: "Please sign in or create an account before submitting your application.",
    };
  }

  try {
    await RateLimitService.checkLimit("FINANCIAL");
  } catch {
    return {
      success: false as const,
      error: "Too many submission attempts. Please wait a moment and try again.",
    };
  }

  const res = await submitMembershipApplicationCore(
    {
      userId: session.user.id,
      planSlug: input.planSlug,
      variantType: input.variantType,
      months: Number(input.months),
      addOns: input.addOns || [],
      applicantNotes: input.applicantNotes || null,
      saveAsDraft: Boolean(input.saveAsDraft),
      idempotencyKey: input.idempotencyKey || null,
      correlationId: input.correlationId || null,
    },
    db
  );

  if (!res.success || !res.application) {
    return {
      success: false as const,
      error: res.error || "Unable to submit membership application.",
      existingApplicationId: "existingApplicationId" in res ? res.existingApplicationId : undefined,
      correlationId: res.correlationId,
    };
  }

  if (!res.reusedExisting && !input.saveAsDraft) {
    const cfg = getEmailConfig();
    await sendApplicationEmail({
      to: session.user.email,
      subject: `Sunshine Eldercare — Application Submitted (${res.application.applicationNumber})`,
      headline: "Membership Application Submitted",
      bodyHtml: `
        <p>Dear ${session.user.name || "Applicant"},</p>
        <p>Your application (<strong>${res.application.applicationNumber}</strong>) for <strong>${res.application.planNameSnapshot} (${res.application.variantType} · ${res.application.durationMonths} Month(s))</strong> has been submitted successfully.</p>
        <p><strong>Our team will review your details. Once approved, you will receive access to secure payment.</strong></p>
        <p>Proposed Total: <strong>₹${Number(res.application.proposedTotal).toLocaleString("en-IN")}</strong></p>
      `,
      ctaLabel: "Track Application Status",
      ctaPath: `/dashboard/applications/${res.application.id}`,
    });

    if (cfg.adminNotificationAddress) {
      await sendApplicationEmail({
        to: cfg.adminNotificationAddress,
        subject: `New Membership Application Pending Review — ${res.application.applicationNumber}`,
        headline: "New Membership Application Awaiting Review",
        bodyHtml: `
          <p>Applicant: <strong>${session.user.name || session.user.email}</strong> (${session.user.email})</p>
          <p>Application Ref: <strong>${res.application.applicationNumber}</strong></p>
          <p>Package: ${res.application.planNameSnapshot} · ${res.application.variantType} · ${res.application.durationMonths}M</p>
          <p>Proposed Total: ₹${Number(res.application.proposedTotal).toLocaleString("en-IN")}</p>
        `,
        ctaLabel: "Review Application in Admin Portal",
        ctaPath: `/admin/applications/${res.application.id}`,
      });
    }
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/applications");
  revalidatePath("/admin/orders");
  revalidatePath("/admin");

  return {
    success: true as const,
    applicationId: res.application.id as string,
    applicationNumber: res.application.applicationNumber as string,
    status: res.application.status as string,
    reusedExisting: Boolean(res.reusedExisting),
  };
}

export async function submitDraftApplicationAction(
  applicationId: string,
  applicantNotes?: string
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized." };
  }
  const res = await submitDraftApplicationCore(
    applicationId,
    session.user.id,
    applicantNotes,
    db
  );
  if (res.success && res.application) {
    await sendApplicationEmail({
      to: session.user.email,
      subject: `Sunshine Eldercare — Application Submitted (${res.application.applicationNumber})`,
      headline: "Membership Application Submitted",
      bodyHtml: `<p>Your application (${res.application.applicationNumber}) has been submitted for administrative review. Once approved, secure payment access will open in your Member Portal.</p>`,
      ctaLabel: "Track Application",
      ctaPath: `/dashboard/applications/${res.application.id}`,
    });
    revalidatePath("/dashboard/applications");
    revalidatePath(`/dashboard/applications/${applicationId}`);
    revalidatePath("/admin/orders");
  }
  return res;
}

export async function submitAdditionalInfoAction(
  applicationId: string,
  responseText: string
) {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized." };
  }
  const res = await submitAdditionalInfoResponseCore(
    applicationId,
    session.user.id,
    responseText,
    db
  );
  if (res.success) {
    revalidatePath("/dashboard/applications");
    revalidatePath(`/dashboard/applications/${applicationId}`);
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/applications/${applicationId}`);
  }
  return res;
}

export async function acknowledgeModifiedApplicationAction(applicationId: string) {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized." };
  }
  const res = await acknowledgeModifiedApplicationCore(
    applicationId,
    session.user.id,
    db
  );
  if (res.success) {
    revalidatePath("/dashboard/applications");
    revalidatePath(`/dashboard/applications/${applicationId}`);
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/applications/${applicationId}`);
  }
  return res;
}

export async function cancelApplicationAction(applicationId: string) {
  const session = await auth();
  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized." };
  }
  const res = await cancelApplicationCore(
    applicationId,
    session.user.id,
    null,
    db,
    false
  );
  if (res.success) {
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/applications");
    revalidatePath(`/dashboard/applications/${applicationId}`);
    revalidatePath("/admin/orders");
  }
  return res;
}

// --- Admin Application Management Actions ---

export async function adminMarkApplicationUnderReviewAction(
  applicationId: string,
  notes?: string
) {
  const adminId = await requireAdminPermission(PERMISSIONS.RENEWAL_APPROVE);
  const res = await adminMarkApplicationUnderReviewCore(
    applicationId,
    adminId,
    notes,
    db
  );
  if (res.success) {
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/applications/${applicationId}`);
    revalidatePath(`/dashboard/applications/${applicationId}`);
  }
  return res;
}

export async function adminRequestAdditionalInfoAction(
  applicationId: string,
  requestMessage: string
) {
  const adminId = await requireAdminPermission(PERMISSIONS.RENEWAL_APPROVE);
  const res = await adminRequestAdditionalInfoCore(
    applicationId,
    adminId,
    requestMessage,
    db
  );
  if (res.success && res.application) {
    const applicant = await db.user.findUnique({
      where: { id: res.application.userId },
      select: { email: true, name: true },
    });
    await sendApplicationEmail({
      to: applicant?.email,
      subject: `Sunshine Eldercare — Action Needed on Application (${res.application.applicationNumber})`,
      headline: "Additional Information Required",
      bodyHtml: `
        <p>Dear ${applicant?.name || "Applicant"},</p>
        <p>Our review team requested additional information for your membership application (<strong>${res.application.applicationNumber}</strong>):</p>
        <blockquote style="border-left: 3px solid #B08A4A; padding-left: 12px; color: #334155;">${requestMessage}</blockquote>
      `,
      ctaLabel: "Submit Information in Portal",
      ctaPath: `/dashboard/applications/${applicationId}`,
    });
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/applications/${applicationId}`);
    revalidatePath(`/dashboard/applications/${applicationId}`);
  }
  return res;
}

export async function adminModifyApplicationPackageAction(input: {
  applicationId: string;
  planSlug: string;
  variantType: "SINGLE" | "COUPLE";
  months: number;
  addOns?: ApplicationAddOnSelectionInput[];
  adminNotes?: string | null;
}) {
  const adminId = await requireAdminPermission(PERMISSIONS.RENEWAL_APPROVE);
  const res = await adminModifyApplicationPackageCore(
    { ...input, adminUserId: adminId },
    db
  );
  if (res.success && res.application) {
    if (res.wasPreviouslyApproved) {
      const applicant = await db.user.findUnique({
        where: { id: res.application.userId },
        select: { email: true, name: true },
      });
      await sendApplicationEmail({
        to: applicant?.email,
        subject: `Sunshine Eldercare — Package Updated for Acknowledgement (${res.application.applicationNumber})`,
        headline: "Updated Membership Package Requires Your Acknowledgement",
        bodyHtml: `
          <p>Dear ${applicant?.name || "Applicant"},</p>
          <p>An administrator updated your membership application (${res.application.applicationNumber}) to <strong>${res.application.planNameSnapshot} (${res.application.variantType} · ${res.application.durationMonths}M)</strong> with total <strong>₹${Number(res.application.proposedTotal).toLocaleString("en-IN")}</strong>.</p>
          <p>Please acknowledge these updated details in your Member Portal so final approval for payment can be re-issued.</p>
        `,
        ctaLabel: "Review & Acknowledge Changes",
        ctaPath: `/dashboard/applications/${input.applicationId}`,
      });
    }
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/applications/${input.applicationId}`);
    revalidatePath(`/dashboard/applications/${input.applicationId}`);
  }
  return res;
}

export async function adminApproveApplicationAction(
  applicationId: string,
  adminNotes?: string
) {
  const adminId = await requireAdminPermission(PERMISSIONS.RENEWAL_APPROVE);
  const res = await adminApproveApplicationCore(
    { applicationId, adminUserId: adminId, adminNotes },
    db
  );
  if (res.success && !res.alreadyApproved && res.application && res.invoice) {
    const applicant = await db.user.findUnique({
      where: { id: res.application.userId },
      select: { email: true, name: true },
    });
    await sendApplicationEmail({
      to: applicant?.email,
      subject: `Sunshine Eldercare — Application Approved! Payment Ready (${res.application.applicationNumber})`,
      headline: "Your Membership Application Is Approved",
      bodyHtml: `
        <p>Dear ${applicant?.name || "Applicant"},</p>
        <p>Good news! Your membership application (<strong>${res.application.applicationNumber}</strong>) for <strong>${res.application.planNameSnapshot} (${res.application.variantType} · ${res.application.durationMonths}M)</strong> has been approved by our team.</p>
        <p>Approved Payable Amount: <strong>₹${Number(res.application.approvedTotal).toLocaleString("en-IN")}</strong></p>
        <p>You may now complete secure online payment via Razorpay from your Member Portal or directly using the button below.</p>
      `,
      ctaLabel: "Proceed to Secure Payment",
      ctaPath: `/checkout/${res.invoice.id}?token=${encodeURIComponent(res.paymentToken || "")}`,
    });
    revalidatePath("/admin/orders");
    revalidatePath("/admin");
    revalidatePath(`/admin/applications/${applicationId}`);
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/applications");
    revalidatePath(`/dashboard/applications/${applicationId}`);
  }
  return res;
}

export async function adminRejectApplicationAction(
  applicationId: string,
  reason: string
) {
  const adminId = await requireAdminPermission(PERMISSIONS.RENEWAL_APPROVE);
  const res = await adminRejectApplicationCore(applicationId, adminId, reason, db);
  if (res.success && res.application) {
    const applicant = await db.user.findUnique({
      where: { id: res.application.userId },
      select: { email: true, name: true },
    });
    await sendApplicationEmail({
      to: applicant?.email,
      subject: `Sunshine Eldercare — Application Decision (${res.application.applicationNumber})`,
      headline: "Membership Application Not Approved",
      bodyHtml: `
        <p>Dear ${applicant?.name || "Applicant"},</p>
        <p>Your membership application (<strong>${res.application.applicationNumber}</strong>) could not be approved at this time.</p>
        <p><strong>Reason:</strong> ${reason}</p>
        <p>If you have questions or wish to apply again with updated details, please contact our support team.</p>
      `,
      ctaLabel: "View Application",
      ctaPath: `/dashboard/applications/${applicationId}`,
    });
    revalidatePath("/admin/orders");
    revalidatePath("/admin");
    revalidatePath(`/admin/applications/${applicationId}`);
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/applications");
    revalidatePath(`/dashboard/applications/${applicationId}`);
  }
  return res;
}
