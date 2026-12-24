import { z } from "zod";
import { db as defaultDb } from "@/lib/db";
import { calculateMembershipEndDate } from "@/lib/services/dates";
import {
  MIGRATION_REASON_CATEGORIES,
  getMigrationReasonLabel,
  type MigrationReasonCategory,
} from "@/lib/constants/plan-migration";

export {
  MIGRATION_REASON_CATEGORIES,
  getMigrationReasonLabel,
  type MigrationReasonCategory,
};

export const migratePlanSchema = z.object({
  currentSubscriptionId: z.string().trim().min(1, "Current subscription ID is required."),
  targetPlanId: z.string().trim().min(1, "Target service plan is required."),
  targetTier: z.enum(["SINGLE", "COUPLE"]),
  targetDurationMonths: z.union([
    z.literal(1),
    z.literal(3),
    z.literal(6),
    z.literal(12),
  ]),
  effectiveDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Effective date must be YYYY-MM-DD."),
  keepExistingEndDate: z.boolean().optional().default(false),
  newEndDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "New end date must be YYYY-MM-DD.")
    .optional()
    .nullable(),
  reasonCategory: z.enum([
    "BEREAVEMENT",
    "PLAN_UPGRADE",
    "PLAN_DOWNGRADE",
    "DURATION_CHANGE",
    "MEMBER_REQUEST",
    "OTHER",
  ]),
  reasonDetails: z
    .string()
    .trim()
    .min(5, "Migration reason details are required (minimum 5 characters)."),
  financialAdjustmentNote: z
    .string()
    .trim()
    .max(1000, "Financial adjustment note cannot exceed 1000 characters.")
    .optional()
    .nullable(),
  markSpouseInactive: z.boolean().optional().default(false),
});

export type MigratePlanInput = z.input<typeof migratePlanSchema>;

function parseUtcDateOnly(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) {
    throw new Error(`Invalid date string: ${dateKey}`);
  }
  const dt = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  if (Number.isNaN(dt.getTime())) {
    throw new Error(`Invalid date value: ${dateKey}`);
  }
  return dt;
}

export interface PlanMigrationResult {
  success: boolean;
  previousSubscriptionId: string;
  newSubscriptionId: string;
  previousPlanName: string;
  newPlanName: string;
  previousTier: string | null;
  newTier: "SINGLE" | "COUPLE";
  previousDurationMonths: number | null;
  newDurationMonths: number;
  effectiveDate: string;
  newEndDate: string;
  referencePrice: number;
  spouseMarkedInactive: boolean;
}

const ELIGIBLE_MIGRATION_STATUSES = new Set([
  "ACTIVE",
  "EXPIRING",
  "SCHEDULED",
  "APPROVED",
  "PENDING",
]);

/**
 * Executes a transactional, non-destructive membership plan migration:
 * marks the previous subscription as MIGRATED (retaining all historical links),
 * creates the new ACTIVE subscription backed by the active CarePlan catalog,
 * migrates open CareCases / future visit schedules / open Add-On links without
 * deleting visits, attendance, invoices, or payments, and records a permanent AuditLog.
 */
export async function migrateMemberPlanCore(
  params: {
    memberUserId: string;
    actorUserId: string;
    actorName?: string | null;
    payload: MigratePlanInput;
  },
  database: any = defaultDb
): Promise<PlanMigrationResult> {
  const parsed = migratePlanSchema.parse(params.payload);

  const runInTx = async (tx: any): Promise<PlanMigrationResult> => {
    const currentSub = await tx.subscription.findUnique({
      where: { id: parsed.currentSubscriptionId },
      include: {
        carePlan: true,
        plan: true,
        customPlan: true,
      },
    });

    if (!currentSub) {
      throw new Error("Current subscription record not found.");
    }
    if (currentSub.userId !== params.memberUserId) {
      throw new Error("Subscription does not belong to the specified member.");
    }
    if (!ELIGIBLE_MIGRATION_STATUSES.has(currentSub.status)) {
      throw new Error(
        `Cannot migrate a subscription with status ${currentSub.status}.`
      );
    }

    const targetPlan = await tx.carePlan.findUnique({
      where: { id: parsed.targetPlanId },
      include: {
        variants: {
          include: {
            durations: true,
          },
        },
      },
    });

    if (
      !targetPlan ||
      !targetPlan.active ||
      targetPlan.slug === "internal-razorpay-demo"
    ) {
      throw new Error("Selected target service plan is invalid or inactive.");
    }

    const matchedVariant = (targetPlan.variants || []).find(
      (v: any) => String(v.variantType).toUpperCase() === parsed.targetTier
    );
    if (!matchedVariant) {
      throw new Error(
        `${targetPlan.name} does not offer a ${parsed.targetTier} variant in the database catalogue.`
      );
    }

    const matchedDuration = (matchedVariant.durations || []).find(
      (d: any) => Number(d.months) === parsed.targetDurationMonths
    );
    if (!matchedDuration) {
      throw new Error(
        `${targetPlan.name} (${parsed.targetTier}) does not offer a ${parsed.targetDurationMonths}-month duration in the database catalogue.`
      );
    }

    const effectiveDateObj = parseUtcDateOnly(parsed.effectiveDate);

    let finalEndDateObj: Date;
    if (parsed.keepExistingEndDate) {
      if (!currentSub.endDate) {
        throw new Error(
          "Current subscription has no existing end date to preserve; please calculate or enter a new end date."
        );
      }
      finalEndDateObj = new Date(currentSub.endDate);
    } else if (parsed.newEndDate) {
      finalEndDateObj = parseUtcDateOnly(parsed.newEndDate);
    } else {
      finalEndDateObj = calculateMembershipEndDate(
        effectiveDateObj,
        parsed.targetDurationMonths
      );
    }

    if (finalEndDateObj.getTime() < effectiveDateObj.getTime()) {
      throw new Error("New end date cannot be earlier than the effective date.");
    }

    const actorUser =
      !params.actorName && typeof tx.user?.findUnique === "function"
        ? await tx.user.findUnique({
            where: { id: params.actorUserId },
            select: { name: true, email: true },
          })
        : null;
    const performedByName =
      params.actorName || actorUser?.name || actorUser?.email || "Administrator";

    const now = new Date();
    const previousPlanName =
      currentSub.customPlan?.name ||
      currentSub.carePlan?.name ||
      currentSub.plan?.name ||
      "Membership Plan";
    const previousTier = currentSub.variantType
      ? String(currentSub.variantType).toUpperCase()
      : null;
    const previousDurationMonths = currentSub.durationMonths ?? null;
    const referencePrice = Number(matchedDuration.documentedTotal || 0);

    const migrationSnapshot = {
      previousSubscriptionId: currentSub.id,
      previousPlanId: currentSub.carePlanId || currentSub.planId || currentSub.customPlanId || null,
      previousPlanName,
      newPlanId: targetPlan.id,
      newPlanName: targetPlan.name,
      previousTier,
      newTier: parsed.targetTier,
      previousDurationMonths,
      newDurationMonths: parsed.targetDurationMonths,
      effectiveDate: effectiveDateObj.toISOString(),
      newEndDate: finalEndDateObj.toISOString(),
      keepOriginalEndDate: Boolean(parsed.keepExistingEndDate),
      referenceCataloguePrice: referencePrice,
      reasonCategory: parsed.reasonCategory,
      reasonDetails: parsed.reasonDetails,
      financialAdjustmentNote: parsed.financialAdjustmentNote?.trim() || null,
      markSpouseInactive:
        previousTier === "COUPLE" &&
        parsed.targetTier === "SINGLE" &&
        Boolean(parsed.markSpouseInactive),
      performedBy: params.actorUserId,
      performedByName,
      timestamp: now.toISOString(),
    };

    const newSub = await tx.subscription.create({
      data: {
        userId: params.memberUserId,
        carePlanId: targetPlan.id,
        variantType: parsed.targetTier,
        durationMonths: parsed.targetDurationMonths,
        startDate: effectiveDateObj,
        endDate: finalEndDateObj,
        originalEndDate: null,
        status: "ACTIVE",
        approvalStatus: "APPROVED",
        requiresAdminReview: false,
        approvedById: params.actorUserId,
        approvedAt: now,
        approvalNotes: `Migrated from ${previousPlanName} (${previousTier || "CUSTOM"} • ${previousDurationMonths || "—"}M): ${parsed.reasonDetails}`,
        migratedFromSubscriptionId: currentSub.id,
        migratedAt: now,
        migrationReasonCategory: parsed.reasonCategory,
        migrationReasonDetails: parsed.reasonDetails,
        migrationMetadata: migrationSnapshot,
      },
    });

    await tx.subscription.update({
      where: { id: currentSub.id },
      data: {
        status: "MIGRATED",
        migratedAt: now,
        migrationReasonCategory: parsed.reasonCategory,
        migrationReasonDetails: parsed.reasonDetails,
        migrationMetadata: {
          ...migrationSnapshot,
          migratedToSubscriptionId: newSub.id,
        },
      },
    });

    // Preserve active CareCases, future scheduled visits, and open AddOn/OOS/Escort operational continuity
    if (typeof tx.careCase?.updateMany === "function") {
      await tx.careCase.updateMany({
        where: {
          subscriptionId: currentSub.id,
          status: { in: ["ACTIVE", "PENDING", "SUSPENDED"] },
        },
        data: {
          subscriptionId: newSub.id,
          endDate: finalEndDateObj,
        },
      });
    }

    if (typeof tx.addOnPurchase?.updateMany === "function") {
      await tx.addOnPurchase.updateMany({
        where: {
          subscriptionId: currentSub.id,
          status: { in: ["ACTIVE", "PENDING_APPROVAL", "PENDING_PAYMENT"] },
        },
        data: { subscriptionId: newSub.id },
      });
    }

    if (typeof tx.outOfStationRequest?.updateMany === "function") {
      await tx.outOfStationRequest.updateMany({
        where: {
          subscriptionId: currentSub.id,
          status: { in: ["PENDING", "APPROVED", "ACTIVE", "RETURN_REQUESTED"] },
        },
        data: { subscriptionId: newSub.id },
      });
    }

    if (typeof tx.escortRequest?.updateMany === "function") {
      await tx.escortRequest.updateMany({
        where: {
          subscriptionId: currentSub.id,
          status: { in: ["PENDING", "ASSIGNED", "IN_PROGRESS"] },
        },
        data: { subscriptionId: newSub.id },
      });
    }

    let spouseMarkedInactive = false;
    if (typeof tx.memberProfile?.findUnique === "function" && typeof tx.memberProfile?.update === "function") {
      const profile = await tx.memberProfile.findUnique({
        where: { userId: params.memberUserId },
        select: { id: true, spouseFirstName: true, spouseLastName: true, spouseStatus: true },
      });
      if (profile) {
        if (
          previousTier === "COUPLE" &&
          parsed.targetTier === "SINGLE" &&
          parsed.markSpouseInactive &&
          (profile.spouseFirstName || profile.spouseLastName)
        ) {
          await tx.memberProfile.update({
            where: { id: profile.id },
            data: {
              spouseStatus: "INACTIVE",
              spouseInactiveReason: `${getMigrationReasonLabel(parsed.reasonCategory)}: ${parsed.reasonDetails}`,
              spouseInactivatedAt: now,
            },
          });
          spouseMarkedInactive = true;
        } else if (
          parsed.targetTier === "COUPLE" &&
          profile.spouseStatus === "INACTIVE"
        ) {
          await tx.memberProfile.update({
            where: { id: profile.id },
            data: {
              spouseStatus: "ACTIVE",
              spouseInactiveReason: null,
              spouseInactivatedAt: null,
            },
          });
        }
      }
    }

    if (typeof tx.auditLog?.create === "function") {
      await tx.auditLog.create({
        data: {
          actorUserId: params.actorUserId,
          action: "PLAN_MIGRATED",
          entityType: "USER",
          entityId: params.memberUserId,
          metadata: {
            previousSubscriptionId: currentSub.id,
            newSubscriptionId: newSub.id,
            previousPlan: previousPlanName,
            newPlan: targetPlan.name,
            previousTier,
            newTier: parsed.targetTier,
            previousDuration: previousDurationMonths,
            newDuration: parsed.targetDurationMonths,
            effectiveDate: effectiveDateObj.toISOString(),
            newEndDate: finalEndDateObj.toISOString(),
            reasonCategory: parsed.reasonCategory,
            reasonDetails: parsed.reasonDetails,
            financialAdjustmentNote: parsed.financialAdjustmentNote?.trim() || null,
            spouseMarkedInactive,
            performedBy: params.actorUserId,
            performedByName,
            timestamp: now.toISOString(),
          },
        },
      });
    }

    return {
      success: true,
      previousSubscriptionId: currentSub.id,
      newSubscriptionId: newSub.id,
      previousPlanName,
      newPlanName: targetPlan.name,
      previousTier,
      newTier: parsed.targetTier,
      previousDurationMonths,
      newDurationMonths: parsed.targetDurationMonths,
      effectiveDate: effectiveDateObj.toISOString(),
      newEndDate: finalEndDateObj.toISOString(),
      referencePrice,
      spouseMarkedInactive,
    };
  };

  if (typeof database.$transaction === "function") {
    return database.$transaction(async (tx: any) => runInTx(tx), {
      timeout: 15000,
    });
  }
  return runInTx(database);
}
