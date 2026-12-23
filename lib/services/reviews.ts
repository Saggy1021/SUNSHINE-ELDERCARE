import { unstable_cache } from "next/cache";
import { db as defaultDb } from "@/lib/db";

export const PUBLIC_FEATURED_REVIEWS_TAG = "public-featured-reviews";

export interface PublicFeaturedReview {
  id: string;
  memberName: string;
  rating: number;
  category: string;
  message: string;
  publishedAt: string | null;
  createdAt: string;
}

function resolvePublicMemberName(user: any): string {
  const mp = user?.memberProfile;
  if (mp) {
    const first = typeof mp.firstName === "string" ? mp.firstName.trim() : "";
    const last = typeof mp.lastName === "string" ? mp.lastName.trim() : "";
    const sal = typeof mp.salutation === "string" ? mp.salutation.trim() : "";
    const full = [sal, first, last].filter(Boolean).join(" ").trim();
    if (full) return full;
  }
  const rawName = typeof user?.name === "string" ? user.name.trim() : "";
  if (rawName && !rawName.includes("@")) return rawName;
  return "Verified Member";
}

/**
 * Strips all private fields (email, phone, userId, internal status) and
 * returns only safe public display properties.
 */
export function sanitizePublicReviewRecord(fb: any): PublicFeaturedReview {
  const ratingNum = Number(fb?.rating ?? 5);
  const clampedRating = Number.isFinite(ratingNum)
    ? Math.max(1, Math.min(5, Math.round(ratingNum)))
    : 5;

  const createdIso = fb?.createdAt
    ? new Date(fb.createdAt).toISOString()
    : new Date().toISOString();
  const publishedIso = fb?.publishedAt
    ? new Date(fb.publishedAt).toISOString()
    : null;

  return {
    id: String(fb.id),
    memberName: resolvePublicMemberName(fb?.user),
    rating: clampedRating,
    category: typeof fb?.category === "string" && fb.category.trim() ? fb.category.trim() : "Member Care",
    message: typeof fb?.message === "string" ? fb.message.trim() : "",
    publishedAt: publishedIso,
    createdAt: createdIso,
  };
}

/**
 * Fetches ALL website-published member reviews with zero hard cap, sorted by
 * admin displayOrder (ascending, nulls last), then most recently published/created.
 */
export async function getPublicFeaturedReviewsCore(
  database: any = defaultDb
): Promise<PublicFeaturedReview[]> {
  if (typeof database.feedback?.findMany !== "function") {
    return [];
  }

  const rows = await database.feedback.findMany({
    where: { isPublishedOnWebsite: true },
    orderBy: [
      { displayOrder: { sort: "asc", nulls: "last" } },
      { publishedAt: "desc" },
      { createdAt: "desc" },
    ],
    select: {
      id: true,
      category: true,
      rating: true,
      message: true,
      publishedAt: true,
      createdAt: true,
      user: {
        select: {
          name: true,
          memberProfile: {
            select: {
              salutation: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      },
    },
  });

  return (rows || [])
    .filter((r: any) => r && typeof r.message === "string" && r.message.trim().length > 0)
    .map(sanitizePublicReviewRecord);
}

export const getPublicFeaturedReviews = unstable_cache(
  async () => getPublicFeaturedReviewsCore(defaultDb),
  [PUBLIC_FEATURED_REVIEWS_TAG],
  { revalidate: 300, tags: [PUBLIC_FEATURED_REVIEWS_TAG] }
);

export async function toggleFeedbackWebsitePublishCore(
  input: {
    feedbackId: string;
    isPublishedOnWebsite: boolean;
    displayOrder?: number | null;
    actorUserId: string;
  },
  database: any = defaultDb
) {
  const existing = await database.feedback.findUnique({
    where: { id: input.feedbackId },
    select: {
      id: true,
      isPublishedOnWebsite: true,
      publishedAt: true,
      displayOrder: true,
    },
  });

  if (!existing) {
    throw new Error("Feedback entry not found.");
  }

  const nextPublished = Boolean(input.isPublishedOnWebsite);
  const nextPublishedAt = nextPublished ? existing.publishedAt ?? new Date() : null;

  const updateData: Record<string, any> = {
    isPublishedOnWebsite: nextPublished,
    publishedAt: nextPublishedAt,
  };

  if (input.displayOrder !== undefined) {
    updateData.displayOrder =
      input.displayOrder === null || input.displayOrder === ("" as any)
        ? null
        : Number(input.displayOrder);
  }

  const updated = await database.feedback.update({
    where: { id: input.feedbackId },
    data: updateData,
    select: {
      id: true,
      isPublishedOnWebsite: true,
      displayOrder: true,
      publishedAt: true,
    },
  });

  if (typeof database.auditLog?.create === "function") {
    await database.auditLog.create({
      data: {
        actorUserId: input.actorUserId,
        action: "FEEDBACK_WEBSITE_PUBLISH_CHANGED",
        entityType: "Feedback",
        entityId: input.feedbackId,
        metadata: {
          previousPublished: Boolean(existing.isPublishedOnWebsite),
          isPublishedOnWebsite: nextPublished,
          displayOrder: updated.displayOrder ?? null,
        },
      },
    });
  }

  return updated;
}

export async function updateFeedbackDisplayOrderCore(
  input: {
    feedbackId: string;
    displayOrder: number | null;
    actorUserId: string;
  },
  database: any = defaultDb
) {
  const normalizedOrder =
    input.displayOrder === null || Number.isNaN(Number(input.displayOrder))
      ? null
      : Math.max(1, Math.round(Number(input.displayOrder)));

  const updated = await database.feedback.update({
    where: { id: input.feedbackId },
    data: { displayOrder: normalizedOrder },
    select: {
      id: true,
      isPublishedOnWebsite: true,
      displayOrder: true,
      publishedAt: true,
    },
  });

  if (typeof database.auditLog?.create === "function") {
    await database.auditLog.create({
      data: {
        actorUserId: input.actorUserId,
        action: "FEEDBACK_WEBSITE_ORDER_CHANGED",
        entityType: "Feedback",
        entityId: input.feedbackId,
        metadata: {
          displayOrder: normalizedOrder,
        },
      },
    });
  }

  return updated;
}
