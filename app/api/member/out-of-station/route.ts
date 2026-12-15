import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedMember } from "@/lib/auth/member-auth";
import {
  getMemberOutOfStationStateCore,
  submitOutOfStationRequestCore,
} from "@/lib/services/out-of-station";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthenticatedMember(req);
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
    const auth = await getAuthenticatedMember(req);
    if (!auth.authenticated || !auth.member) {
      return NextResponse.json(
        { success: false, error: auth.error || "Unauthorized" },
        { status: auth.statusCode || 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const result = await submitOutOfStationRequestCore(
      {
        userId: auth.member.id,
        departureDate: body.departureDate,
        returnDate: body.returnDate,
        pickupOrDestination: body.pickupOrDestination,
        travelReason: body.travelReason,
        emergencyContactWhileAway: body.emergencyContactWhileAway,
        memberRemarks: body.memberRemarks,
      },
      auth.member.id
    );

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 400 }
      );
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
