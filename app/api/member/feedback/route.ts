import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getAuthenticatedMember } from "@/lib/auth/member-auth";
import { db } from "@/lib/db";
import { RateLimitError, RateLimitService } from "@/lib/services/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set([
  "GENERAL",
  "SERVICE_QUALITY",
  "CAREGIVER",
  "CARE_PLAN",
  "SUPPORT",
  "EMERGENCY_RESPONSE",
]);

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthenticatedMember(req, { includeSubscription: false });
    if (!auth.authenticated || !auth.member) {
      return NextResponse.json(
        { success: false, error: auth.error || "Unauthorized" },
        { status: auth.statusCode || 401 }
      );
    }

    const reviews = await db.feedback.findMany({
      where: { userId: auth.member.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: {
        id: true,
        category: true,
        rating: true,
        message: true,
        status: true,
        isPublishedOnWebsite: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      reviews,
    });
  } catch (error: any) {
    console.error("[MEMBER_FEEDBACK_GET_ERROR]", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to load reviews" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getAuthenticatedMember(req, { includeSubscription: false });
    if (!auth.authenticated || !auth.member) {
      return NextResponse.json(
        { success: false, error: auth.error || "Unauthorized" },
        { status: auth.statusCode || 401 }
      );
    }

    try {
      await RateLimitService.checkLimit("PUBLIC_FORMS");
    } catch (rateErr) {
      if (rateErr instanceof RateLimitError) {
        return NextResponse.json(
          { success: false, error: "Too many review submissions. Please try again shortly." },
          { status: 429 }
        );
      }
    }

    const body = await req.json().catch(() => ({}));
    const rawCategory = String(body?.category || "GENERAL").trim().toUpperCase();
    const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : "GENERAL";
    const ratingNum = Number(body?.rating);
    const rating = Number.isInteger(ratingNum) ? ratingNum : Math.round(ratingNum);
    const message = String(body?.message || "").trim();

    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return NextResponse.json(
        { success: false, error: "Please select a star rating between 1 and 5." },
        { status: 400 }
      );
    }

    if (message.length < 3) {
      return NextResponse.json(
        { success: false, error: "Please write a short review message before submitting." },
        { status: 400 }
      );
    }

    if (message.length > 2000) {
      return NextResponse.json(
        { success: false, error: "Review message must be 2000 characters or fewer." },
        { status: 400 }
      );
    }

    const created = await db.feedback.create({
      data: {
        userId: auth.member.id,
        category,
        rating,
        message,
        status: "SUBMITTED",
      },
      select: {
        id: true,
        category: true,
        rating: true,
        message: true,
        status: true,
        isPublishedOnWebsite: true,
        createdAt: true,
      },
    });

    try {
      revalidatePath("/admin/feedback");
      revalidatePath("/dashboard/feedback");
    } catch {
      // Safe outside Next.js request context
    }

    return NextResponse.json(
      {
        success: true,
        message: "Thank you! Your review has been submitted to Sunshine Eldercare.",
        review: created,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("[MEMBER_FEEDBACK_POST_ERROR]", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to submit review" },
      { status: 500 }
    );
  }
}
