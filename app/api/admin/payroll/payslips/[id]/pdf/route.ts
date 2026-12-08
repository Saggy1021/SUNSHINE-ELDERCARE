import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { RateLimitService } from "@/lib/services/rate-limit";
import { PayrollService } from "@/lib/services/payroll/payroll-service";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return new NextResponse("Unauthorized", { status: 401 });
    }

    const canAccess = await AuthorizationService.requireAny(
      session.user.id,
      [PERMISSIONS.PAYROLL_VIEW, PERMISSIONS.PAYROLL_GENERATE_PAYSLIP],
      session.user.email
    )
      .then(() => true)
      .catch(() => false);

    if (!canAccess) {
      return new NextResponse("Forbidden", { status: 403 });
    }

    try {
      await RateLimitService.checkLimit("SENSITIVE_FILES", `user:${session.user.id}`);
    } catch (error: any) {
      if (error?.name === "RateLimitError") {
        return new NextResponse("Too Many Requests", {
          status: 429,
          headers: { "Retry-After": error.retryAfterSeconds.toString() },
        });
      }
    }

    const { id } = await params;
    const { pdfBytes, filename } = await PayrollService.generatePayslipPdfBytes(id);

    const { searchParams } = new URL(req.url);
    const disposition = searchParams.get("inline") === "1" ? "inline" : "attachment";

    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${filename}"`,
        "Cache-Control": "no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: any) {
    console.error("[PAYSLIP_PDF_DOWNLOAD_ERROR]", error);
    if (error?.message?.includes("voided")) {
      return new NextResponse("Payslip Voided", { status: 410 });
    }
    if (error?.message?.includes("not found")) {
      return new NextResponse("Not Found", { status: 404 });
    }
    return new NextResponse("Internal Server Error", { status: 500 });
  }
}
