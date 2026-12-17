import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedMember } from "@/lib/auth/member-auth";
import { db } from "@/lib/db";
import { createAddOnPurchaseOrderCore } from "@/lib/services/add-ons/purchases";
import { paymentService } from "@/lib/services/payment";

export const dynamic = "force-dynamic";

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
    const addOnIdOrSlug = String(body.addOnIdOrSlug || body.addOnId || "").trim();
    if (!addOnIdOrSlug) {
      return NextResponse.json(
        { success: false, error: "addOnIdOrSlug is required." },
        { status: 400 }
      );
    }

    const [activeSub, memberProfile] = await Promise.all([
      db.subscription.findFirst({
        where: { userId: auth.member.id, status: { in: ["ACTIVE", "EXPIRING", "PAUSED", "SCHEDULED"] } },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      }),
      db.memberProfile.findUnique({
        where: { userId: auth.member.id },
        select: { memberId: true },
      }),
    ]);

    if (!activeSub && !memberProfile?.memberId) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Membership application approval and active membership required before add-on checkout.",
        },
        { status: 403 }
      );
    }

    const orderRes = await createAddOnPurchaseOrderCore(
      {
        userId: auth.member.id,
        subscriptionId: activeSub?.id || null,
        addOnIdOrSlug,
        durationMonths: body.durationMonths ? Number(body.durationMonths) : undefined,
        quantity: body.quantity ? Number(body.quantity) : 1,
        source: "MEMBER_PORTAL",
        idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey) : undefined,
        notes: body.notes ? String(body.notes) : null,
        actorUserId: auth.member.id,
      },
      db
    );

    if (!orderRes.success || !orderRes.invoice) {
      return NextResponse.json(
        { success: false, error: (orderRes as any).error || "Failed to create add-on order." },
        { status: 400 }
      );
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.sunshineeldercare.in";
    const sessionRes = await paymentService.createCheckoutSession({
      userId: auth.member.id,
      invoiceId: orderRes.invoice.id,
      successUrl: `${appUrl}/dashboard/add-ons?payment=success`,
      cancelUrl: `${appUrl}/checkout/${orderRes.invoice.id}`,
    });

    return NextResponse.json({
      success: true,
      purchaseId: orderRes.purchase.id,
      purchaseNumber: orderRes.purchase.purchaseNumber,
      invoiceId: orderRes.invoice.id,
      orderId: sessionRes.providerOrderId,
      amount: sessionRes.amount || Math.round(Number(orderRes.invoice.total) * 100),
      currency: sessionRes.currency || "INR",
      keyId: sessionRes.keyId || process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "",
      checkoutUrl: `/checkout/${orderRes.invoice.id}`,
    });
  } catch (err: any) {
    console.error("[MEMBER_ADDONS_CHECKOUT_ERROR]", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to initiate add-on checkout." },
      { status: 500 }
    );
  }
}
