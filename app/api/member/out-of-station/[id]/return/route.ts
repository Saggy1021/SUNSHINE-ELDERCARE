import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedMember } from "@/lib/auth/member-auth";
import { memberConfirmReturnCore } from "@/lib/services/out-of-station";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthenticatedMember(req);
    if (!auth.authenticated || !auth.member) {
      return NextResponse.json(
        { success: false, error: auth.error || "Unauthorized" },
        { status: auth.statusCode || 401 }
      );
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    const result = await memberConfirmReturnCore(
      {
        requestId: id,
        userId: auth.member.id,
        actualReturnDate: body.actualReturnDate,
        requestImmediateResumption: body.requestImmediateResumption !== false,
        returnInstructions: body.returnInstructions,
        escort: body.escort || null,
      },
      auth.member.id
    );

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      request: result.request,
      escortRequest: result.escortRequest || null,
    });
  } catch (err: any) {
    console.error("[MEMBER_OOS_RETURN_ERROR]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to confirm return." },
      { status: 500 }
    );
  }
}
