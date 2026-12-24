import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthenticatedMember } from "@/lib/auth/member-auth";
import {
  getMemberOutOfStationStateCore,
  submitOutOfStationRequestCore,
} from "@/lib/services/out-of-station";
import { calculateInclusivePauseDays } from "@/lib/services/out-of-station/date-utils";

export const dynamic = "force-dynamic";

const submitOutOfStationSchema = z.object({
  departureDate: z
    .string("Departure date is required.")
    .trim()
    .min(1, "Departure date is required."),
  returnDate: z
    .string("Return date is required.")
    .trim()
    .min(1, "Return date is required."),
  note: z.string().max(2000).nullish(),
  memberRemarks: z.string().max(2000).nullish(),
  pickupOrDestination: z.string().max(500).nullish(),
  travelReason: z.string().max(500).nullish(),
  emergencyContactWhileAway: z.string().max(100).nullish(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthenticatedMember(req, { includeSubscription: false });
    if (!auth.authenticated || !auth.member) {
      return NextResponse.json(
        { success: false, error: auth.error || "Unauthorized" },
        { status: auth.statusCode || 401 }
      );
    }

    const state = await getMemberOutOfStationStateCore(auth.member.id);
    return NextResponse.json({
      success: true,
      ...state,
    });
  } catch (err: any) {
    console.error("[MEMBER_OOS_GET_ERROR]", err);
    return NextResponse.json(
      { success: false, error: "Failed to load Out of Station state." },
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

    const body = await req.json().catch(() => ({}));
    const parsed = submitOutOfStationSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || "Invalid Out of Station request data.";
      return NextResponse.json(
        { success: false, error: firstIssue },
        { status: 400 }
      );
    }

    const dateCheck = calculateInclusivePauseDays(
      parsed.data.departureDate,
      parsed.data.returnDate
    );
    if (!dateCheck.valid) {
      return NextResponse.json(
        { success: false, error: dateCheck.error || "Return date must be on or after departure date." },
        { status: 400 }
      );
    }

    const optionalNote = (parsed.data.note ?? parsed.data.memberRemarks)?.trim() || null;

    const result = await submitOutOfStationRequestCore(
      {
        userId: auth.member.id,
        departureDate: parsed.data.departureDate,
        returnDate: parsed.data.returnDate,
        pickupOrDestination: parsed.data.pickupOrDestination?.trim() || null,
        travelReason: parsed.data.travelReason?.trim() || null,
        emergencyContactWhileAway: parsed.data.emergencyContactWhileAway?.trim() || null,
        memberRemarks: optionalNote,
      },
      auth.member.id
    );

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 400 }
      );
    }

    try {
      revalidatePath("/admin/out-of-station");
      revalidatePath(`/admin/members/${auth.member.id}`);
      revalidatePath("/dashboard/out-of-station");
    } catch {
      // Safe outside Next.js request context
    }

    return NextResponse.json(
      { success: true, request: result.request },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[MEMBER_OOS_POST_ERROR]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to submit Out of Station request." },
      { status: 500 }
    );
  }
}
