import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AuthorizationService } from "@/lib/services/authorization";
import { RateLimitService } from "@/lib/services/rate-limit";
import {
  updateMemberCustodianCore,
  updateMemberCustodianSchema,
} from "@/lib/services/member-custodian";
import { logger } from "@/lib/logger";

export const maxDuration = 60;

async function handleCustodianUpdate(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
      await RateLimitService.checkLimit("ADMINISTRATIVE", `user:${session.user.id}`);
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
    const parsed = updateMemberCustodianSchema.parse(body);

    const result = await updateMemberCustodianCore(
      {
        memberUserId,
        custodianId: parsed.custodianId,
        actorUserId: session.user.id,
        actorEmail: session.user.email || null,
      },
      db
    );

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || "Unable to update member custodian." },
        { status: result.statusCode || 400 }
      );
    }

    revalidatePath("/admin/members");
    revalidatePath(`/admin/members/${memberUserId}`);
    revalidatePath(`/admin/members/${memberUserId}/edit`);
    revalidatePath("/admin/member-history");
    revalidatePath("/admin/schedule");
    revalidatePath("/admin/care");

    return NextResponse.json(result, { status: 200 });
  } catch (err: any) {
    if (err instanceof ZodError) {
      return NextResponse.json(
        { error: err.issues[0]?.message || "Invalid custodian payload." },
        { status: 400 }
      );
    }
    const status = err?.statusCode || (err?.name === "AuthorizationError" ? 403 : 500);
    if (status >= 500) {
      logger.error("Failed to update member custodian", { error: err?.message });
    }
    return NextResponse.json(
      { error: err?.message || "Failed to update member custodian." },
      { status }
    );
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return handleCustodianUpdate(request, context);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  return handleCustodianUpdate(request, context);
}
