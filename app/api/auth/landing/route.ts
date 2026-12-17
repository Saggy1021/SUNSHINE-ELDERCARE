import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { AuthorizationService } from "@/lib/services/authorization";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const isAdminAccess = await AuthorizationService.hasAdminPortalAccess(
    session.user.id,
    session.user.email
  );

  if (isAdminAccess) {
    return NextResponse.redirect(new URL("/admin", req.url));
  }

  if (
    session.user.role === "EMPLOYEE" ||
    session.user.role === "STAFF" ||
    session.user.role === "CAREGIVER"
  ) {
    return NextResponse.redirect(new URL("/employee", req.url));
  }

  return NextResponse.redirect(new URL("/dashboard", req.url));
}
