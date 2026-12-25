import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedMember } from "@/lib/auth/member-auth";
import { submitVisitAccountabilityCore } from "@/lib/services/staff-reviews";

export const dynamic = "force-dynamic";

const accountabilitySchema = z.object({
  memberWorkSummary: z
    .string("Please enter what work was done during this visit.")
    .trim()
    .min(2, "Please describe the work completed during the visit.")
    .max(2000),
  cashGivenToStaff: z.coerce
    .number()
    .finite("Cash given must be a valid number.")
    .min(0, "Cash given to staff cannot be negative.")
    .default(0),
  cashReturnedByStaff: z.coerce
    .number()
    .finite("Cash returned must be a valid number.")
    .min(0, "Cash returned by staff cannot be negative.")
    .default(0),
  memberCashNote: z.string().max(1000).nullish(),
  staffRating: z.coerce
    .number()
    .int()
    .min(1, "Please select a rating from 1 to 5 stars.")
    .max(5, "Rating cannot exceed 5 stars."),
  staffReviewText: z.string().max(2000).nullish(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ visitId: string }> }
) {
  try {
    const auth = await getAuthenticatedMember(req, { includeSubscription: false });
    if (!auth.authenticated || !auth.member) {
      return NextResponse.json(
        { success: false, error: auth.error || "Unauthorized" },
        { status: auth.statusCode || 401 }
      );
    }

    const { visitId } = await context.params;
    if (!visitId?.trim()) {
      return NextResponse.json(
        { success: false, error: "Visit ID is required." },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const parsed = accountabilitySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid visit review submission.",
        },
        { status: 400 }
      );
    }

    const res = await submitVisitAccountabilityCore({
      visitId: visitId.trim(),
      memberUserId: auth.member.id,
      memberWorkSummary: parsed.data.memberWorkSummary,
      cashGivenToStaff: parsed.data.cashGivenToStaff,
      cashReturnedByStaff: parsed.data.cashReturnedByStaff,
      memberCashNote: parsed.data.memberCashNote ?? null,
      staffRating: parsed.data.staffRating,
      staffReviewText: parsed.data.staffReviewText ?? null,
    });

    if (!res.success) {
      return NextResponse.json(
        { success: false, error: res.error },
        { status: res.statusCode || 400 }
      );
    }

    try {
      revalidatePath("/admin/staff-reviews");
      revalidatePath("/admin/schedule");
      revalidatePath(`/admin/members/${auth.member.id}`);
    } catch {
      // Safe outside Next.js request context
    }

    return NextResponse.json({
      success: true,
      message: "Visit work summary, cash accountability, and staff review saved.",
      visit: res.visit,
    });
  } catch (err: any) {
    console.error("[MEMBER_VISIT_ACCOUNTABILITY_ERROR]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to save visit review." },
      { status: 500 }
    );
  }
}
