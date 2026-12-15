import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedMember } from "@/lib/auth/member-auth";
import { db } from "@/lib/db";
import { submitEscortRequestCore } from "@/lib/services/out-of-station/escort";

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

    const escorts = await db.escortRequest.findMany({
      where: { userId: auth.member.id },
      orderBy: { createdAt: "desc" },
      include: {
        assignedEmployee: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            designation: true,
            contactNumber: true,
          },
        },
        outOfStationRequest: {
          select: { id: true, requestNumber: true, status: true },
        },
      },
    });

    return NextResponse.json({
      success: true,
      escortRequests: escorts,
    });
  } catch (err: any) {
    console.error("[MEMBER_ESCORT_GET_ERROR]", err);
    return NextResponse.json(
      { success: false, error: "Failed to fetch escort requests." },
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
    const result = await submitEscortRequestCore(
      {
        userId: auth.member.id,
        outOfStationRequestId: body.outOfStationRequestId || null,
        arrivalDate: body.arrivalDate,
        arrivalTime: body.arrivalTime,
        pickupLocation: body.pickupLocation,
        travelDetails: body.travelDetails,
        destinationAddress:
          body.destinationAddress || auth.member.serviceAddress || "",
        accompanyingPersons: body.accompanyingPersons,
        luggageAssistance: Boolean(body.luggageAssistance),
        mobilityAssistance: Boolean(body.mobilityAssistance),
        specialInstructions: body.specialInstructions,
        emergencyContactNumber:
          body.emergencyContactNumber || auth.member.phone || "",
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
      { success: true, escortRequest: result.escort },
      { status: 201 }
    );
  } catch (err: any) {
    console.error("[MEMBER_ESCORT_POST_ERROR]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to submit Home Escort request." },
      { status: 500 }
    );
  }
}
