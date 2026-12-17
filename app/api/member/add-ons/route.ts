import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedMember } from "@/lib/auth/member-auth";
import { db } from "@/lib/db";
import { getMemberAddOnsStateCore } from "@/lib/services/add-ons/purchases";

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

    const state = await getMemberAddOnsStateCore(auth.member.id, db);
    return NextResponse.json({
      success: true,
      taxConfig: {
        gstRegistered: state.taxConfig.gstRegistered,
        gstRatePercent: state.taxConfig.gstRatePercent,
        gstReviewStatus: state.taxConfig.gstReviewStatus,
      },
      catalog: state.catalog,
      activeAddOns: state.activeAddOns,
      purchases: state.purchases,
    });
  } catch (err: any) {
    console.error("[MEMBER_ADDONS_GET_ERROR]", err);
    return NextResponse.json(
      { success: false, error: "Failed to load add-on services." },
      { status: 500 }
    );
  }
}
