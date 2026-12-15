import { NextResponse } from "next/server";
import crypto from "crypto";
import { processApproachingReturnNotificationsCore } from "@/lib/services/out-of-station";

export const dynamic = "force-dynamic";

function isCronAuthorized(req: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token || token.length !== cronSecret.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(cronSecret));
}

export async function GET(req: Request) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const summary = await processApproachingReturnNotificationsCore(new Date());
  return NextResponse.json({ success: true, ...summary });
}

export async function POST(req: Request) {
  return GET(req);
}
