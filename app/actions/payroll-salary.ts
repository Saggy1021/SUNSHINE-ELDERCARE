"use server"

import { auth } from "@/auth"
import { db } from "@/lib/db"
import { AuthorizationService } from "@/lib/services/authorization"
import { PERMISSIONS } from "@/lib/auth/permissions"
import { RateLimitService } from "@/lib/services/rate-limit"
import { encryptPayrollField } from "@/lib/services/payroll-crypto"
import {
  salaryStructureInputSchema,
  salaryRevisionInputSchema,
  SalaryStructureInput,
  SalaryRevisionInput,
} from "@/lib/validations/payroll"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

async function requirePayrollPermission(permission: string): Promise<string> {
  const session = await auth()
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin/payroll/salaries")
  }
  await RateLimitService.checkLimit("ADMINISTRATIVE")
  await AuthorizationService.require(session.user.id, permission)
  return session.user.id
}

async function logPayrollAudit(
  actorId: string,
  action: string,
  entityType: string,
  entityId: string,
  metadata?: Record<string, any>
) {
  await db.auditLog.create({
    data: {
      actorUserId: actorId,
      action,
      entityType,
      entityId,
      metadata: metadata || {},
    },
  })
}

export interface SalaryStructureListItem {
  id: string
  employeeId: string
  firstName: string
  lastName: string
  designation: string
  status: string
  hasStructure: boolean
  structureId: string | null
  baseSalary: number | null
  grossSalary: number | null
  effectiveFrom: string | null
  bankName: string | null
  bankAccountLast4: string | null
  canViewCompensation: boolean
}

/**
 * Lists employees and their current compensation packages.
 * Enforces field-level masking if user lacks PAYROLL_SALARY_VIEW.
 */
export async function getSalaryStructures(
  searchQuery?: string,
  filter?: "all" | "configured" | "pending_setup"
): Promise<{
  employees: SalaryStructureListItem[]
  counts: { total: number; configured: number; pendingSetup: number }
}> {
  const sessionUser = await requirePayrollPermission(PERMISSIONS.PAYROLL_VIEW)
  const canViewSensitive = await AuthorizationService.can(
    sessionUser,
    PERMISSIONS.PAYROLL_SALARY_VIEW
  )

  const whereCondition: any = {
    status: "ACTIVE",
  }

  if (searchQuery && searchQuery.trim() !== "") {
    const q = searchQuery.trim()
    whereCondition.OR = [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
      { employeeId: { contains: q, mode: "insensitive" } },
      { designation: { contains: q, mode: "insensitive" } },
    ]
  }

  const allEmployees = await db.employee.findMany({
    where: whereCondition,
    include: {
      salaryStructures: {
        where: { isCurrent: true },
        take: 1,
      },
    },
    orderBy: { lastName: "asc" },
  })

  let configuredCount = 0
  let pendingCount = 0

  const items: SalaryStructureListItem[] = []

  for (const emp of allEmployees) {
    const current = emp.salaryStructures[0] || null
    const hasStructure = current !== null

    if (hasStructure) {
      configuredCount++
    } else {
      pendingCount++
    }

    if (filter === "configured" && !hasStructure) continue
    if (filter === "pending_setup" && hasStructure) continue

    let baseSalary: number | null = null
    let grossSalary: number | null = null

    if (hasStructure && canViewSensitive) {
      baseSalary = Number(current.baseSalary)
      grossSalary =
        Number(current.baseSalary) +
        Number(current.houseRentAllowance) +
        Number(current.medicalAllowance) +
        Number(current.specialAllowance) +
        Number(current.otherAllowances)
    }

    items.push({
      id: emp.id,
      employeeId: emp.employeeId,
      firstName: emp.firstName,
      lastName: emp.lastName,
      designation: emp.designation,
      status: emp.status,
      hasStructure,
      structureId: current?.id || null,
      baseSalary,
      grossSalary,
      effectiveFrom: current?.effectiveFrom
        ? current.effectiveFrom.toISOString().slice(0, 10)
        : null,
      bankName: canViewSensitive ? current?.bankName || null : null,
      bankAccountLast4: canViewSensitive ? current?.bankAccountLast4 || null : null,
      canViewCompensation: canViewSensitive,
    })
  }

  return {
    employees: items,
    counts: {
      total: allEmployees.length,
      configured: configuredCount,
      pendingSetup: pendingCount,
    },
  }
}

export interface EmployeeSalaryDetailView {
  employee: {
    id: string
    employeeId: string
    firstName: string
    lastName: string
    designation: string
    status: string
    contactNumber: string | null
    email: string | null
  }
  currentStructure: {
    id: string
    salaryType: string
    baseSalary: number
    houseRentAllowance: number
    medicalAllowance: number
    specialAllowance: number
    otherAllowances: number
    grossTotal: number
    providentFundDeduction: number
    professionalTaxDeduction: number
    otherDeductions: number
    bankName: string | null
    bankAccountLast4: string | null
    bankIfsc: string | null
    panLast4: string | null
    effectiveFrom: string
    effectiveTo: string | null
    notes: string | null
  } | null
  history: Array<{
    id: string
    salaryType: string
    baseSalary: number
    grossTotal: number
    effectiveFrom: string
    effectiveTo: string | null
    isCurrent: boolean
    notes: string | null
    createdAt: string
  }>
  canManage: boolean
}

/**
 * Retrieves comprehensive salary history and compensation details for an employee.
 * Requires PAYROLL_SALARY_VIEW.
 */
export async function getEmployeeSalaryDetails(
  employeeId: string
): Promise<EmployeeSalaryDetailView> {
  const sessionUser = await requirePayrollPermission(PERMISSIONS.PAYROLL_SALARY_VIEW)
  const canManage = await AuthorizationService.can(
    sessionUser,
    PERMISSIONS.PAYROLL_SALARY_MANAGE
  )

  const employee = await db.employee.findUnique({
    where: { id: employeeId },
    include: {
      salaryStructures: {
        orderBy: { effectiveFrom: "desc" },
      },
    },
  })

  if (!employee) {
    throw new Error("Employee not found.")
  }

  const current = employee.salaryStructures.find((s) => s.isCurrent) || null

  const currentStructureFormatted = current
    ? {
        id: current.id,
        salaryType: current.salaryType,
        baseSalary: Number(current.baseSalary),
        houseRentAllowance: Number(current.houseRentAllowance),
        medicalAllowance: Number(current.medicalAllowance),
        specialAllowance: Number(current.specialAllowance),
        otherAllowances: Number(current.otherAllowances),
        grossTotal:
          Number(current.baseSalary) +
          Number(current.houseRentAllowance) +
          Number(current.medicalAllowance) +
          Number(current.specialAllowance) +
          Number(current.otherAllowances),
        providentFundDeduction: Number(current.providentFundDeduction),
        professionalTaxDeduction: Number(current.professionalTaxDeduction),
        otherDeductions: Number(current.otherDeductions),
        bankName: current.bankName,
        bankAccountLast4: current.bankAccountLast4,
        bankIfsc: current.bankIfsc,
        panLast4: current.panLast4,
        effectiveFrom: current.effectiveFrom.toISOString().slice(0, 10),
        effectiveTo: current.effectiveTo
          ? current.effectiveTo.toISOString().slice(0, 10)
          : null,
        notes: current.notes,
      }
    : null

  const historyFormatted = employee.salaryStructures.map((s) => ({
    id: s.id,
    salaryType: s.salaryType,
    baseSalary: Number(s.baseSalary),
    grossTotal:
      Number(s.baseSalary) +
      Number(s.houseRentAllowance) +
      Number(s.medicalAllowance) +
      Number(s.specialAllowance) +
      Number(s.otherAllowances),
    effectiveFrom: s.effectiveFrom.toISOString().slice(0, 10),
    effectiveTo: s.effectiveTo ? s.effectiveTo.toISOString().slice(0, 10) : null,
    isCurrent: s.isCurrent,
    notes: s.notes,
    createdAt: s.createdAt.toISOString(),
  }))

  return {
    employee: {
      id: employee.id,
      employeeId: employee.employeeId,
      firstName: employee.firstName,
      lastName: employee.lastName,
      designation: employee.designation,
      status: employee.status,
      contactNumber: employee.contactNumber,
      email: employee.email,
    },
    currentStructure: currentStructureFormatted,
    history: historyFormatted,
    canManage,
  }
}

/**
 * Creates the initial salary structure for an employee who has no compensation setup yet.
 * Requires PAYROLL_SALARY_MANAGE.
 */
export async function createInitialSalaryStructure(
  employeeId: string,
  rawInput: SalaryStructureInput
) {
  const sessionUser = await requirePayrollPermission(PERMISSIONS.PAYROLL_SALARY_MANAGE)

  const parsed = salaryStructureInputSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Invalid salary inputs.")
  }

  const data = parsed.data
  const effectiveFromDate = new Date(`${data.effectiveFrom}T00:00:00.000Z`)

  const newStructure = await db.$transaction(async (tx) => {
    const employee = await tx.employee.findUnique({
      where: { id: employeeId },
      include: { salaryStructures: true },
    })

    if (!employee) {
      throw new Error("Employee not found.")
    }

    if (employee.salaryStructures.length > 0) {
      throw new Error(
        "Employee already has existing compensation records. Use 'Revise Salary' to update."
      )
    }

    // Encrypt banking details if provided
    const encAccount = data.bankAccountNumber
      ? encryptPayrollField(data.bankAccountNumber, "account")
      : null
    const encPan = data.panNumber
      ? encryptPayrollField(data.panNumber, "pan")
      : null

    const created = await tx.employeeSalaryStructure.create({
      data: {
        employeeId,
        salaryType: data.salaryType,
        baseSalary: data.baseSalary,
        houseRentAllowance: data.houseRentAllowance,
        medicalAllowance: data.medicalAllowance,
        specialAllowance: data.specialAllowance,
        otherAllowances: data.otherAllowances,
        providentFundDeduction: data.providentFundDeduction,
        professionalTaxDeduction: data.professionalTaxDeduction,
        otherDeductions: data.otherDeductions,

        bankName: data.bankName || null,
        bankAccountEncrypted: encAccount?.ciphertext || null,
        bankAccountLast4: encAccount?.last4 || null,
        bankIfsc: data.bankIfsc || null,
        panEncrypted: encPan?.ciphertext || null,
        panLast4: encPan?.last4 || null,

        effectiveFrom: effectiveFromDate,
        effectiveTo: null,
        isCurrent: true,
        notes: data.notes || "Initial salary structure configuration",
        createdById: sessionUser,
      },
    })

    // Audit log without plaintext banking or PAN
    await tx.auditLog.create({
      data: {
        actorUserId: sessionUser,
        action: "PAYROLL_SALARY_STRUCTURE_CREATED",
        entityType: "EmployeeSalaryStructure",
        entityId: created.id,
        metadata: {
          employeeId: employee.employeeId,
          effectiveFrom: data.effectiveFrom,
          baseSalary: data.baseSalary,
          notes: data.notes || null,
        },
      },
    })

    return created
  })

  revalidatePath("/admin/payroll/salaries")
  revalidatePath(`/admin/payroll/salaries/${employeeId}`)
  return { success: true, id: newStructure.id }
}

/**
 * Revises an employee's salary structure with atomic period closure and overlap safeguards.
 * Requires PAYROLL_SALARY_MANAGE.
 */
export async function reviseSalaryStructure(
  employeeId: string,
  rawInput: SalaryRevisionInput
) {
  const sessionUser = await requirePayrollPermission(PERMISSIONS.PAYROLL_SALARY_MANAGE)

  const parsed = salaryRevisionInputSchema.safeParse(rawInput)
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || "Invalid salary revision inputs.")
  }

  const data = parsed.data
  const newEffectiveFromDate = new Date(`${data.effectiveFrom}T00:00:00.000Z`)

  const result = await db.$transaction(async (tx) => {
    const employee = await tx.employee.findUnique({
      where: { id: employeeId },
      include: {
        salaryStructures: {
          where: { isCurrent: true },
          take: 1,
        },
      },
    })

    if (!employee) {
      throw new Error("Employee not found.")
    }

    const currentStructure = employee.salaryStructures[0]
    if (!currentStructure) {
      throw new Error("No active salary structure found to revise. Setup initial structure first.")
    }

    const currentEffectiveFrom = new Date(currentStructure.effectiveFrom)

    // Invariant 1: New start date must be strictly after the current structure start date
    if (newEffectiveFromDate.getTime() <= currentEffectiveFrom.getTime()) {
      const currentStartStr = currentEffectiveFrom.toISOString().slice(0, 10)
      throw new Error(
        `Revision effective start date (${data.effectiveFrom}) must be strictly after the current structure start date (${currentStartStr}).`
      )
    }

    // Invariant 2: Closed Run Guard - Reject retroactive revisions into closed/approved months
    const targetYear = newEffectiveFromDate.getUTCFullYear()
    const targetMonth = newEffectiveFromDate.getUTCMonth() + 1
    const closedRun = await tx.payrollRun.findFirst({
      where: {
        periodYear: targetYear,
        periodMonth: targetMonth,
        status: { in: ["APPROVED", "PAID"] },
      },
    })

    if (closedRun) {
      throw new Error(
        `Cannot apply retroactive salary revision in period ${closedRun.periodCode}. Payroll for this period is already ${closedRun.status}. Adjustments must be recorded as payroll adjustments for the next cycle.`
      )
    }

    // Invariant 3: Calculate contiguous prior closing date (newEffectiveFrom - 1 day)
    const prevEffectiveTo = new Date(newEffectiveFromDate)
    prevEffectiveTo.setUTCDate(prevEffectiveTo.getUTCDate() - 1)

    // Invariant 4: Check if any other future structure exists starting on/after newEffectiveFrom
    const futureOverlap = await tx.employeeSalaryStructure.findFirst({
      where: {
        employeeId,
        id: { not: currentStructure.id },
        effectiveFrom: { gte: newEffectiveFromDate },
      },
    })

    if (futureOverlap) {
      const overlapStr = futureOverlap.effectiveFrom.toISOString().slice(0, 10)
      throw new Error(
        `Salary revision conflict: A compensation structure already exists starting on ${overlapStr}.`
      )
    }

    // Close prior structure atomically
    await tx.employeeSalaryStructure.update({
      where: { id: currentStructure.id },
      data: {
        effectiveTo: prevEffectiveTo,
        isCurrent: false,
      },
    })

    // Banking details: encrypt new if provided; otherwise safely carry forward from prior structure
    let bankName = currentStructure.bankName
    let bankAccountEncrypted = currentStructure.bankAccountEncrypted
    let bankAccountLast4 = currentStructure.bankAccountLast4
    let bankIfsc = currentStructure.bankIfsc
    let panEncrypted = currentStructure.panEncrypted
    let panLast4 = currentStructure.panLast4

    if (data.bankName && data.bankName.trim() !== "") {
      bankName = data.bankName.trim()
    }
    if (data.bankIfsc && data.bankIfsc.trim() !== "") {
      bankIfsc = data.bankIfsc.trim()
    }
    if (data.bankAccountNumber && data.bankAccountNumber.trim() !== "") {
      const enc = encryptPayrollField(data.bankAccountNumber, "account")
      if (enc) {
        bankAccountEncrypted = enc.ciphertext
        bankAccountLast4 = enc.last4
      }
    }
    if (data.panNumber && data.panNumber.trim() !== "") {
      const encPan = encryptPayrollField(data.panNumber, "pan")
      if (encPan) {
        panEncrypted = encPan.ciphertext
        panLast4 = encPan.last4
      }
    }

    const created = await tx.employeeSalaryStructure.create({
      data: {
        employeeId,
        salaryType: data.salaryType,
        baseSalary: data.baseSalary,
        houseRentAllowance: data.houseRentAllowance,
        medicalAllowance: data.medicalAllowance,
        specialAllowance: data.specialAllowance,
        otherAllowances: data.otherAllowances,
        providentFundDeduction: data.providentFundDeduction,
        professionalTaxDeduction: data.professionalTaxDeduction,
        otherDeductions: data.otherDeductions,

        bankName,
        bankAccountEncrypted,
        bankAccountLast4,
        bankIfsc,
        panEncrypted,
        panLast4,

        effectiveFrom: newEffectiveFromDate,
        effectiveTo: null,
        isCurrent: true,
        notes: data.notes,
        createdById: sessionUser,
      },
    })

    // Audit log revision without sensitive plaintext credentials
    await tx.auditLog.create({
      data: {
        actorUserId: sessionUser,
        action: "PAYROLL_SALARY_STRUCTURE_REVISED",
        entityType: "EmployeeSalaryStructure",
        entityId: created.id,
        metadata: {
          employeeId: employee.employeeId,
          previousStructureId: currentStructure.id,
          effectiveFrom: data.effectiveFrom,
          previousEffectiveTo: prevEffectiveTo.toISOString().slice(0, 10),
          baseSalary: data.baseSalary,
          notes: data.notes,
        },
      },
    })

    return created
  })

  revalidatePath("/admin/payroll/salaries")
  revalidatePath(`/admin/payroll/salaries/${employeeId}`)
  return { success: true, id: result.id }
}
