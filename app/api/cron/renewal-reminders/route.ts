import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { runDailyRenewalReminderJob } from "@/lib/services/renewal-management";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function verifyCronAuthorization(authHeader: string | null, expectedSecret?: string): boolean {
  if (!expectedSecret || expectedSecret.trim().length < 16 || !authHeader) {
    return false;
  }

  const expected = `Bearer ${expectedSecret.trim()}`;
  const providedBuf = Buffer.from(authHeader);
  const expectedBuf = Buffer.from(expected);

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, expectedBuf);
}

async function handleCronRequest(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  const isAuthorized = verifyCronAuthorization(authHeader, process.env.CRON_SECRET);

  if (!isAuthorized) {
    logger.warn("Unauthorized attempt to invoke renewal reminder cron endpoint", {
      hasAuthHeader: Boolean(authHeader),
      hasConfiguredSecret: Boolean(process.env.CRON_SECRET),
    });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runDailyRenewalReminderJob();
    return NextResponse.json({ ok: true, ...summary }, { status: 200 });
  } catch (error: any) {
    logger.error("Renewal reminder cron execution error", {
      error: error?.message || "Unknown error",
    });
    return NextResponse.json(
      { ok: false, error: error?.message || "Failed to execute renewal reminder job" },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handleCronRequest(request);
}

export async function POST(request: NextRequest) {
  return handleCronRequest(request);
}
