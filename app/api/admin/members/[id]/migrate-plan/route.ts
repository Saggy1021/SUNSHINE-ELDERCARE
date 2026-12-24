import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AuthorizationService } from "@/lib/services/authorization";
import { RateLimitService } from "@/lib/services/rate-limit";
import { logger } from "@/lib/logger";
import {
  migrateMemberPlanCore,
  migratePlanSchema,
} from "@/lib/services/plan-migration";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
      await RateLimitService.checkLimit("ADMINISTRATIVE");
    } catch (rlErr: any) {
      if (rlErr?.code === "RATE_LIMIT_EXCEEDED") {
        return NextResponse.json({ error: "Too many requests" }, { status: 429 });
      }
    }

    await AuthorizationService.require(
      session.user.id,
      "MEMBER_MANAGE",
      session.user.email || undefined
    );

    const { id: memberUserId } = await context.params;
    if (!memberUserId) {
      return NextResponse.json({ error: "Member ID is required" }, { status: 400 });
    }

    const body = await request.json();
    const parsed = migratePlanSchema.parse(body);

    const result = await migrateMemberPlanCore(
      {
        memberUserId,
        actorUserId: session.user.id,
        actorName: session.user.name || session.user.email || null,
        payload: parsed,
      },
      db
    );

    revalidatePath("/admin/members");
    revalidatePath(`/admin/members/${memberUserId}`);
    revalidatePath("/admin/renewals");
    revalidatePath("/admin/schedule");
    revalidatePath("/admin");
    revalidatePath("/dashboard");

    return NextResponse.json(result, { status: 200 });
  } catch (err: any) {
    if (err instanceof ZodError) {
      return NextResponse.json(
        {
          error: err.issues[0]?.message || "Invalid migration request payload.",
          issues: err.issues,
        },
        { status: 400 }
      );
    }

    const message = err?.message || "Plan migration failed.";
    const status = message.startsWith("Unauthorized")
      ? 403
      : message.includes("not found")
      ? 404
      : message.includes("does not") ||
        message.includes("Cannot") ||
        message.includes("invalid") ||
        message.includes("earlier") ||
        message.includes("inactive")
      ? 400
      : 500;

    logger.error("[POST /api/admin/members/[id]/migrate-plan] failed", {
      error: message,
      status,
    });

    return NextResponse.json({ error: message }, { status });
  }
}
