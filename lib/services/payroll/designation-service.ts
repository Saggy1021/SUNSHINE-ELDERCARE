import { db as prisma } from "@/lib/db";
import { computeFixedMonthlyGross, roundINR, toNumber } from "./calculator";

let activeDesignationDb: any = prisma;

export function setDesignationSalaryDb(client: any) {
  activeDesignationDb = client;
}

export interface DesignationSalaryInput {
  designation: string;
  basicSalary: number;
  hra?: number;
  conveyanceAllowance?: number;
  mobileAllowance?: number;
  raincoatAllowance?: number;
  medicalAllowance?: number;
  specialAllowance?: number;
  otherAllowance?: number;
  pfApplicable?: boolean;
  pfEmployeeAmount?: number;
  esiApplicable?: boolean;
  esiEmployeeAmount?: number;
  ptApplicable?: boolean;
  ptAmount?: number;
  tdsApplicable?: boolean;
  tdsAmount?: number;
  notes?: string | null;
}

export class DesignationSalaryService {
  /**
   * Lists all unique designations present in Employee Management together with
   * their configured standard reference salaries (if any).
   */
  static async listDesignationSalaries(client: any = activeDesignationDb) {
    const [employees, savedConfigs] = await Promise.all([
      client.employee.findMany({
        select: { id: true, designation: true, status: true },
        orderBy: { designation: "asc" },
      }),
      client.designationSalary.findMany({
        orderBy: { designation: "asc" },
      }),
    ]);

    const empCountByDesignation = new Map<string, { active: number; total: number }>();
    for (const emp of employees) {
      const key = (emp.designation || "").trim();
      if (!key) continue;
      const cur = empCountByDesignation.get(key) || { active: 0, total: 0 };
      cur.total += 1;
      if (emp.status === "ACTIVE") cur.active += 1;
      empCountByDesignation.set(key, cur);
    }

    const configByDesignation = new Map<string, any>();
    for (const cfg of savedConfigs) {
      configByDesignation.set(cfg.designation.trim(), cfg);
      if (!empCountByDesignation.has(cfg.designation.trim())) {
        empCountByDesignation.set(cfg.designation.trim(), { active: 0, total: 0 });
      }
    }

    const designations = Array.from(empCountByDesignation.keys()).sort((a, b) =>
      a.localeCompare(b)
    );

    return designations.map((designation) => {
      const cfg = configByDesignation.get(designation) || null;
      const counts = empCountByDesignation.get(designation) || { active: 0, total: 0 };
      return {
        designation,
        activeEmployees: counts.active,
        totalEmployees: counts.total,
        config: cfg
          ? {
              id: cfg.id,
              designation: cfg.designation,
              basicSalary: toNumber(cfg.basicSalary),
              hra: toNumber(cfg.hra),
              conveyanceAllowance: toNumber(cfg.conveyanceAllowance),
              mobileAllowance: toNumber(cfg.mobileAllowance),
              raincoatAllowance: toNumber(cfg.raincoatAllowance),
              medicalAllowance: toNumber(cfg.medicalAllowance),
              specialAllowance: toNumber(cfg.specialAllowance),
              otherAllowance: toNumber(cfg.otherAllowance),
              grossMonthlySalary: toNumber(cfg.grossMonthlySalary),
              pfApplicable: Boolean(cfg.pfApplicable),
              pfEmployeeAmount: toNumber(cfg.pfEmployeeAmount),
              esiApplicable: Boolean(cfg.esiApplicable),
              esiEmployeeAmount: toNumber(cfg.esiEmployeeAmount),
              ptApplicable: Boolean(cfg.ptApplicable),
              ptAmount: toNumber(cfg.ptAmount),
              tdsApplicable: Boolean(cfg.tdsApplicable),
              tdsAmount: toNumber(cfg.tdsAmount),
              notes: cfg.notes || null,
              updatedAt: cfg.updatedAt,
              updatedByEmail: cfg.updatedByEmail || null,
            }
          : null,
      };
    });
  }

  /**
   * Saves or updates the standard reference monthly salary for a designation.
   * Strictly NEVER overwrites existing individual employee salary configurations.
   */
  static async saveDesignationSalary(
    input: DesignationSalaryInput,
    actor: { userId: string; email?: string | null },
    client: any = activeDesignationDb
  ) {
    const cleanDesignation = (input.designation || "").trim();
    if (cleanDesignation.length < 2) {
      throw new Error("Please select or enter a valid designation name.");
    }

    const components = {
      basicSalary: Math.max(0, roundINR(toNumber(input.basicSalary))),
      hra: Math.max(0, roundINR(toNumber(input.hra))),
      conveyanceAllowance: Math.max(0, roundINR(toNumber(input.conveyanceAllowance))),
      mobileAllowance: Math.max(0, roundINR(toNumber(input.mobileAllowance))),
      raincoatAllowance: Math.max(0, roundINR(toNumber(input.raincoatAllowance))),
      medicalAllowance: Math.max(0, roundINR(toNumber(input.medicalAllowance))),
      specialAllowance: Math.max(0, roundINR(toNumber(input.specialAllowance))),
      otherAllowance: Math.max(0, roundINR(toNumber(input.otherAllowance))),
    };

    const grossMonthlySalary = computeFixedMonthlyGross(components);
    if (grossMonthlySalary <= 0) {
      throw new Error("Standard monthly gross salary must be greater than zero.");
    }

    const payload = {
      ...components,
      grossMonthlySalary,
      pfApplicable: Boolean(input.pfApplicable),
      pfEmployeeAmount: input.pfApplicable
        ? Math.max(0, roundINR(toNumber(input.pfEmployeeAmount)))
        : 0,
      esiApplicable: Boolean(input.esiApplicable),
      esiEmployeeAmount: input.esiApplicable
        ? Math.max(0, roundINR(toNumber(input.esiEmployeeAmount)))
        : 0,
      ptApplicable: Boolean(input.ptApplicable),
      ptAmount: input.ptApplicable ? Math.max(0, roundINR(toNumber(input.ptAmount))) : 0,
      tdsApplicable: Boolean(input.tdsApplicable),
      tdsAmount: input.tdsApplicable ? Math.max(0, roundINR(toNumber(input.tdsAmount))) : 0,
      notes: input.notes?.trim() || null,
      updatedById: actor.userId,
      updatedByEmail: actor.email || null,
    };

    const runSave = async (tx: any) => {
      const saved = await tx.designationSalary.upsert({
        where: { designation: cleanDesignation },
        update: payload,
        create: {
          designation: cleanDesignation,
          ...payload,
        },
      });

      await tx.payrollAuditLog.create({
        data: {
          actorUserId: actor.userId,
          actorEmail: actor.email || null,
          action: "DESIGNATION_SALARY_SAVED",
          summary: `Configured standard reference salary for designation "${cleanDesignation}".`,
          metadata: { designation: cleanDesignation },
        },
      });

      return saved;
    };

    if (typeof client.$transaction === "function") {
      return client.$transaction(runSave);
    }
    return runSave(client);
  }
}
