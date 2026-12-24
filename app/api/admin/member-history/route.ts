import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AuthorizationService } from "@/lib/services/authorization";
import { RateLimitService } from "@/lib/services/rate-limit";
import { getMemberHistoryLedgerCore } from "@/lib/services/member-history";

export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
      await RateLimitService.checkLimit("ADMINISTRATIVE_READ");
    } catch (rlErr: any) {
      if (rlErr?.code === "RATE_LIMIT_EXCEEDED") {
        return NextResponse.json({ error: "Too many requests" }, { status: 429 });
      }
    }

    await AuthorizationService.requireAny(
      session.user.id,
      ["MEMBER_VIEW", "MEMBER_MANAGE"],
      session.user.email || undefined
    );

    const { searchParams } = new URL(request.url);
    const memberIdOrMid =
      searchParams.get("memberId") || searchParams.get("mid") || "";
    const sortOrder = searchParams.get("sort") === "desc" ? "desc" : "asc";

    if (!memberIdOrMid.trim()) {
      return NextResponse.json(
        { error: "memberId or mid query parameter is required." },
        { status: 400 }
      );
    }

    const ledger = await getMemberHistoryLedgerCore(
      { memberIdOrMid, sortOrder },
      db
    );

    if (!ledger) {
      return NextResponse.json({ error: "Member not found." }, { status: 404 });
    }

    return NextResponse.json(ledger, { status: 200 });
  } catch (err: any) {
    const msg = err?.message || "Failed to load member history.";
    const status = msg.startsWith("Unauthorized") ? 403 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
