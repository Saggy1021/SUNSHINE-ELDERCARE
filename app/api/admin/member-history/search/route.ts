import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AuthorizationService } from "@/lib/services/authorization";
import { RateLimitService } from "@/lib/services/rate-limit";
import { searchMemberHistoryDirectoryCore } from "@/lib/services/member-history";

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
    const q = searchParams.get("q") || "";
    const includeInactive = searchParams.get("includeInactive") === "true";

    const results = await searchMemberHistoryDirectoryCore(
      { q, includeInactive, limit: 25 },
      db
    );

    return NextResponse.json({ results }, { status: 200 });
  } catch (err: any) {
    const msg = err?.message || "Failed to search members.";
    const status = msg.startsWith("Unauthorized") ? 403 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
