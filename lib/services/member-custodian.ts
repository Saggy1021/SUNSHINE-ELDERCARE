import { z } from "zod";
import { db as defaultDb } from "@/lib/db";

export const updateMemberCustodianSchema = z.object({
  custodianId: z
    .union([z.string().trim().min(1), z.null()])
    .transform((val) => (val === "" ? null : val)),
});

export interface CustodianSummary {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
  name: string;
  designation: string;
  status?: string;
}

export function formatCustodianSummary(emp: any): CustodianSummary | null {
  if (!emp || !emp.id) return null;
  const firstName = String(emp.firstName || "").trim();
  const lastName = String(emp.lastName || "").trim();
  const name = [firstName, lastName].filter(Boolean).join(" ").trim() || emp.employeeId || "Staff";
  return {
    id: emp.id,
    employeeId: String(emp.employeeId || ""),
    firstName,
    lastName,
    name,
    designation: String(emp.designation || "Care Staff"),
    ...(emp.status ? { status: String(emp.status) } : {}),
  };
}

export interface UpdateMemberCustodianInput {
  memberUserId: string;
  custodianId: string | null;
  actorUserId: string;
  actorEmail?: string | null;
}

export interface UpdateMemberCustodianResult {
  success: boolean;
  statusCode?: number;
  error?: string;
  memberUserId?: string;
  memberProfileId?: string;
  previousCustodian?: CustodianSummary | null;
  custodian?: CustodianSummary | null;
}

/**
 * Single authoritative Admin operation for assigning, changing, or clearing a member's
 * Primary Custodian (`MemberProfile.custodianId`). Writes an AuditLog entry inside the same
 * atomic transaction and does NOT touch individual CareVisit per-visit staff assignments.
 */
export async function updateMemberCustodianCore(
  input: UpdateMemberCustodianInput,
  database: any = defaultDb
): Promise<UpdateMemberCustodianResult> {
  const memberUser = await database.user.findUnique({
    where: { id: input.memberUserId },
    select: {
      id: true,
      name: true,
      email: true,
      memberProfile: {
        select: {
          id: true,
          memberId: true,
          custodianId: true,
          custodian: {
            select: {
              id: true,
              employeeId: true,
              firstName: true,
              lastName: true,
              designation: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!memberUser || !memberUser.memberProfile) {
    return {
      success: false,
      statusCode: 404,
      error: "Member profile not found.",
    };
  }

  const profile = memberUser.memberProfile;
  const previousCustodian = formatCustodianSummary(profile.custodian);

  let targetEmployee: any = null;
  if (input.custodianId) {
    targetEmployee = await database.employee.findUnique({
      where: { id: input.custodianId },
      select: {
        id: true,
        employeeId: true,
        firstName: true,
        lastName: true,
        designation: true,
        status: true,
      },
    });
    if (!targetEmployee) {
      return {
        success: false,
        statusCode: 404,
        error: "Selected staff member / custodian was not found.",
      };
    }
  }

  const nextCustodianId = targetEmployee ? targetEmployee.id : null;
  const nextCustodian = formatCustodianSummary(targetEmployee);

  const runInTx = async (tx: any) => {
    const updatedProfile = await tx.memberProfile.update({
      where: { id: profile.id },
      data: { custodianId: nextCustodianId },
      include: {
        custodian: {
          select: {
            id: true,
            employeeId: true,
            firstName: true,
            lastName: true,
            designation: true,
            status: true,
          },
        },
      },
    });

    await tx.auditLog.create({
      data: {
        action: "MEMBER_CUSTODIAN_UPDATED",
        entityType: "MEMBER_PROFILE",
        entityId: profile.id,
        actorUserId: input.actorUserId,
        metadata: {
          userId: memberUser.id,
          memberId: profile.memberId,
          memberName: memberUser.name || memberUser.email,
          actorEmail: input.actorEmail || null,
          previousCustodianId: previousCustodian?.id || null,
          previousCustodianEmployeeId: previousCustodian?.employeeId || null,
          previousCustodianName: previousCustodian?.name || null,
          newCustodianId: nextCustodian?.id || null,
          newCustodianEmployeeId: nextCustodian?.employeeId || null,
          newCustodianName: nextCustodian?.name || null,
        },
      },
    });

    return updatedProfile;
  };

  const updated =
    typeof database.$transaction === "function"
      ? await database.$transaction(runInTx)
      : await runInTx(database);

  return {
    success: true,
    statusCode: 200,
    memberUserId: memberUser.id,
    memberProfileId: profile.id,
    previousCustodian,
    custodian: formatCustodianSummary(updated.custodian),
  };
}
