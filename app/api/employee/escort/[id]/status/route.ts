import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedEmployee } from "@/lib/auth/employee-auth";
import { updateEscortStatusCore } from "@/lib/services/out-of-station/escort";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await getAuthenticatedEmployee(req);
    if (!authResult.authenticated || !authResult.employee) {
      return NextResponse.json(
        { success: false, error: authResult.error || "Unauthorized" },
        { status: authResult.statusCode || 401 }
      );
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));

    const result = await updateEscortStatusCore({
      escortId: id,
      status: body.status,
      completionRemarks: body.completionRemarks,
      actorType: "EMPLOYEE",
      actorEmployeeId: authResult.employee.id,
      actorUserId: authResult.employee.userId || authResult.employee.id,
    });

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: result.error?.includes("Access denied") ? 403 : 400 }
      );
    }

    return NextResponse.json({
      success: true,
      escort: {
        id: result.escort.id,
        escortNumber: result.escort.escortNumber,
        status: result.escort.status,
        startedAt: result.escort.startedAt,
        completedAt: result.escort.completedAt,
        completionRemarks: result.escort.completionRemarks,
      },
    });
  } catch (err: any) {
    console.error("[EMPLOYEE_ESCORT_STATUS_POST_ERROR]", err);
    return NextResponse.json(
      { success: false, error: "Internal server error." },
      { status: 500 }
    );
  }
}
