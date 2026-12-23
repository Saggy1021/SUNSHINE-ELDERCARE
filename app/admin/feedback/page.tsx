import { getFeedback } from "@/app/actions/admin";
import { auth } from "@/auth";
import { AuthorizationService } from "@/lib/services/authorization";
import {
  AdminFeedbackClient,
  type SerializedAdminFeedbackItem,
} from "@/components/admin/feedback/AdminFeedbackClient";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function AdminFeedbackPage() {
  const [feedback, session] = await Promise.all([getFeedback(), auth()]);

  const canManage =
    session?.user?.email === "info.sunshineeldercare@gmail.com" ||
    (session?.user?.id
      ? await AuthorizationService.can(
          session.user.id,
          "FEEDBACK_MANAGE",
          session.user.email
        )
      : false);

  const serialized: SerializedAdminFeedbackItem[] = feedback.map((fb: any) => {
    const mp = fb.user?.memberProfile;
    const profileName = mp
      ? [mp.salutation, mp.firstName, mp.lastName].filter(Boolean).join(" ").trim()
      : "";
    return {
      id: fb.id,
      memberName: profileName || fb.user?.name || "Unknown",
      memberEmail: fb.user?.email || "",
      category: fb.category,
      rating: fb.rating,
      message: fb.message,
      status: fb.status,
      isPublishedOnWebsite: Boolean(fb.isPublishedOnWebsite),
      displayOrder: fb.displayOrder ?? null,
      publishedAt: fb.publishedAt ? new Date(fb.publishedAt).toISOString() : null,
      createdAt: new Date(fb.createdAt).toISOString(),
    };
  });

  return <AdminFeedbackClient initialFeedback={serialized} canManage={canManage} />;
}
