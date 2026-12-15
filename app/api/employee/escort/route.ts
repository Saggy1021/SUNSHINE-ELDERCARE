import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedEmployee } from "@/lib/auth/employee-auth";
import { getEmployeeEscortAssignmentsCore } from "@/lib/services/out-of-station/escort";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const authResult = await getAuthenticatedEmployee(req);
    if (!authResult.authenticated || !authResult.employee) {
      return NextResponse.json(
        { success: false, error: authResult.error || "Unauthorized" },
        { status: authResult.statusCode || 401 }
      );
    }

    const escorts = await getEmployeeEscortAssignmentsCore(authResult.employee.id, db);
    return NextResponse.json({
      success: true,
      total: escorts.length,
      escortAssignments: escorts,
    });
  } catch (err: any) {
    console.error("[EMPLOYEE_ESCORT_GET_ERROR]", err);
    return NextResponse.json(
      { success: false, error: "Internal server error." },
      { status: 500 }
    );
  }
}
