import { Prisma } from "@prisma/client";
import { db as prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { calculateEndDate } from "@/lib/services/dates";
import { parseCalendarDateToUTC } from "@/lib/utils/calendar-date";
import {
  isRenewalRequestActiveForSubscription,
  PENDING_RENEWAL_STATUSES,
  selectMemberCurrentSubscription,
} from "./renewal-management-filters";

let activeDb: any = prisma;

export function setRenewalSubmissionDb(client: any) {
  activeDb = client || prisma;
}

export type SubmitRenewalErrorCode =
  | "UNAUTHORIZED"
  | "RATE_LIMIT"
  | "DUPLICATE_ACTIVE_RENEWAL"
  | "DOWNGRADE_NOT_ALLOWED"
  | "VALIDATION_ERROR"
  | "SERVER_ERROR";

export type SubmitRenewalResult =
  | {
      success: true;
      renewalRequestId: string;
      requestType: string;
      status: string;
      planName: string;
      variantType: string;
      durationMonths: number;
      requestedStartDate: string;
      calculatedEndDate: string;
      documentedTotal: number;
      addOnsTotal: number;
      createdRequest: {
        id: string;
        userId: string;
        planName: string;
        variantType: string;
        durationMonths: number;
        requestedStartDate: Date;
        calculatedEndDate: Date;
      };
    }
  | {
      success: false;
      error: string;
      code: SubmitRenewalErrorCode;
      existingRenewalId?: string;
    };

export class RenewalSubmissionService {
  static async getAuthoritativeSubscriptionForUser(
    userId: string,
    preferredSubscriptionId?: string | null,
    client: typeof prisma = activeDb
  ) {
    const subs = await client.subscription.findMany({
      where: { userId },
      include: {
        carePlan: {
          include: {
            variants: {
              include: {
                services: true,
                durations: true,
              },
            },
          },
        },
        addOns: {
          include: { addOn: true },
        },
      },
      orderBy: [{ endDate: "desc" }, { createdAt: "desc" }],
    });

    if (preferredSubscriptionId) {
      const preferred = subs.find(
        (s) =>
          s.id === preferredSubscriptionId &&
          ["ACTIVE", "EXPIRING", "EXPIRED", "SCHEDULED"].includes(
            String(s.status || "").toUpperCase()
          )
      );
      if (preferred) return preferred;
    }

    return selectMemberCurrentSubscription(subs);
  }

  static async getActiveRenewalStateForUser(
    userId: string,
    preferredSubscriptionId?: string | null,
    client: any = activeDb
  ) {
    const [currentSub, candidateRequests] = await Promise.all([
      this.getAuthoritativeSubscriptionForUser(userId, preferredSubscriptionId, client),
      client.renewalRequest.findMany({
        where: {
          userId,
          status: { in: [...PENDING_RENEWAL_STATUSES] },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const activeRenewal =
      candidateRequests.find((req: any) =>
        isRenewalRequestActiveForSubscription(req, currentSub)
      ) || null;

    if (!activeRenewal) return null;

    const payment = await client.payment.findFirst({
      where: { renewalRequestId: activeRenewal.id },
      orderBy: { createdAt: "desc" },
    });

    return {
      renewal: activeRenewal,
      payment: payment || null,
    };
  }

  static async submitRenewalRequest(input: {
    userId: string;
    carePlanId: string;
    variantType: string;
    durationMonths: number;
    requestedStartDate: string | Date;
    addOnIds?: string[];
    addOnSelections?: Array<{
      addOnId: string;
      durationMonths?: number | null;
      quantity?: number | null;
    }>;
    subscriptionId?: string | null;
  }): Promise<SubmitRenewalResult> {
    try {
      const carePlanId = String(input.carePlanId || "").trim();
      const variantType = String(input.variantType || "").trim().toUpperCase();
      const durationMonths = Number(input.durationMonths);
      const selectionMap = new Map<
        string,
        { addOnId: string; durationMonths: number | null; quantity: number }
      >();
      for (const id of input.addOnIds || []) {
        const cleanId = String(id).trim();
        if (cleanId) {
          selectionMap.set(cleanId, { addOnId: cleanId, durationMonths: null, quantity: 1 });
        }
      }
      for (const sel of input.addOnSelections || []) {
        const cleanId = String(sel?.addOnId || "").trim();
        if (cleanId) {
          selectionMap.set(cleanId, {
            addOnId: cleanId,
            durationMonths:
              sel.durationMonths !== null && sel.durationMonths !== undefined && Number(sel.durationMonths) > 0
                ? Math.floor(Number(sel.durationMonths))
                : null,
            quantity: Math.max(1, Math.floor(Number(sel.quantity || 1))),
          });
        }
      }
      const uniqueAddOnIds = Array.from(selectionMap.keys());

      if (!carePlanId) {
        return {
          success: false,
          code: "VALIDATION_ERROR",
          error: "Please select a care package before submitting.",
        };
      }
      if (variantType !== "SINGLE" && variantType !== "COUPLE") {
        return {
          success: false,
          code: "VALIDATION_ERROR",
          error: "Please select a valid membership variant (SINGLE or COUPLE).",
        };
      }
      if (!Number.isInteger(durationMonths) || ![1, 3, 6, 12].includes(durationMonths)) {
        return {
          success: false,
          code: "VALIDATION_ERROR",
          error: "Please select a valid plan duration (1, 3, 6, or 12 months).",
        };
      }

      const parsedStartDate = parseCalendarDateToUTC(input.requestedStartDate);
      if (!parsedStartDate) {
        return {
          success: false,
          code: "VALIDATION_ERROR",
          error: "Please choose a valid renewal start date.",
        };
      }

      // Authoritative catalog + pricing lookup from DB
      const carePlan = await activeDb.carePlan.findUnique({
        where: { id: carePlanId },
        include: {
          variants: {
            where: { variantType },
            include: {
              durations: { where: { months: durationMonths } },
            },
          },
        },
      });

      if (
        !carePlan ||
        carePlan.active === false ||
        carePlan.slug === "internal-razorpay-demo" ||
        !carePlan.variants?.length
      ) {
        return {
          success: false,
          code: "VALIDATION_ERROR",
          error: "The selected care package or variant is unavailable. Please re-select your plan.",
        };
      }

      const selectedVariant =
        carePlan.variants.find((v: any) => v.variantType === variantType) ||
        carePlan.variants[0];
      const selectedDuration =
        selectedVariant.durations?.find((d: any) => d.months === durationMonths) ||
        selectedVariant.durations?.[0];
      if (!selectedDuration) {
        return {
          success: false,
          code: "VALIDATION_ERROR",
          error: `The ${durationMonths}-month option is not available for ${carePlan.name} (${variantType}).`,
        };
      }

      const calculatedEndDate = calculateEndDate(parsedStartDate, durationMonths);

      const currentSub = await this.getAuthoritativeSubscriptionForUser(
        input.userId,
        input.subscriptionId
      );

      // Evaluate upgrade/downgrade rule against current active/expiring subscription
      let requestType = "RENEWAL";
      if (
        currentSub &&
        currentSub.carePlan &&
        currentSub.endDate &&
        ["ACTIVE", "EXPIRING", "SCHEDULED"].includes(
          String(currentSub.status || "").toUpperCase()
        )
      ) {
        const currentVariant = currentSub.carePlan.variants?.find(
          (v: any) => v.variantType === currentSub.variantType
        );
        const currentMonthlyBase = currentVariant?.monthlyBasePrice ?? null;
        const targetMonthlyBase = selectedVariant.monthlyBasePrice ?? null;

        if (currentMonthlyBase !== null && targetMonthlyBase !== null) {
          const isDowngrade = targetMonthlyBase < currentMonthlyBase;
          const isUpgrade = targetMonthlyBase > currentMonthlyBase;

          if (isDowngrade && parsedStartDate < new Date(currentSub.endDate)) {
            return {
              success: false,
              code: "DOWNGRADE_NOT_ALLOWED",
              error:
                "Mid-cycle downgrades are not permitted. You may choose an upgrade now, or set the start date on or after your current membership end date.",
            };
          }

          if (isUpgrade && parsedStartDate < new Date(currentSub.endDate)) {
            requestType = "UPGRADE";
          }
        }
      }

      const outcome = await activeDb.$transaction(async (tx: any) => {
        // Serialize concurrent renewal submissions per user on PostgreSQL to prevent double-submit races
        if (typeof tx.$executeRaw === "function") {
          try {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.userId}))`;
          } catch {
            // Safe fallback if running against a non-Postgres driver
          }
        }

        const candidateRequests = await tx.renewalRequest.findMany({
          where: {
            userId: input.userId,
            status: { in: [...PENDING_RENEWAL_STATUSES] },
          },
          orderBy: { createdAt: "desc" },
        });

        const existingActive = candidateRequests.find((req: any) =>
          isRenewalRequestActiveForSubscription(req, currentSub)
        );

        if (existingActive) {
          return {
            duplicate: true as const,
            existing: existingActive,
          };
        }

        let addOnsTotal = 0;
        let dbAddOns: any[] = [];
        const resolvedAddOnData: Array<{
          addOnId: string;
          durationMonths: number | null;
          quantity: number;
        }> = [];

        if (uniqueAddOnIds.length > 0) {
          dbAddOns = await tx.addOn.findMany({
            where: { id: { in: uniqueAddOnIds }, active: true },
            include: {
              durationOptions: { where: { active: true } },
            },
          });
          if (dbAddOns.length !== uniqueAddOnIds.length) {
            return { invalidAddOns: true as const };
          }
          const { getCompanyTaxConfig, calculateAddOnLineAmounts, roundCurrency } = await import(
            "@/lib/services/add-ons/tax-config"
          );
          const taxConfig = await getCompanyTaxConfig(tx);

          for (const a of dbAddOns) {
            const sel = selectionMap.get(a.id);
            const qty =
              a.billingModel === "ADHOC_HOURLY" ? Math.max(1, sel?.quantity || 1) : 1;
            const targetDur =
              a.billingModel === "RECURRING_DURATION" ? sel?.durationMonths || 1 : 0;
            const opt = (a.durationOptions || []).find(
              (o: any) => o.durationMonths === targetDur
            );
            if (opt) {
              const quote = calculateAddOnLineAmounts({
                billingModel: a.billingModel || "RECURRING_DURATION",
                taxMode: a.taxMode || "STANDARD_GST",
                unitBaseAmount: Number(opt.baseAmount),
                unitTotalAmount: Number(opt.totalAmount),
                quantity: qty,
                taxConfig,
              });
              addOnsTotal = roundCurrency(addOnsTotal + quote.totalAmount);
              resolvedAddOnData.push({
                addOnId: a.id,
                durationMonths: a.billingModel === "RECURRING_DURATION" ? opt.durationMonths : null,
                quantity: qty,
              });
            } else {
              addOnsTotal += Number(a.price || 0) * qty;
              resolvedAddOnData.push({
                addOnId: a.id,
                durationMonths: sel?.durationMonths ?? null,
                quantity: qty,
              });
            }
          }
        }

        const eligibleCurrentSubId =
          currentSub?.id &&
          ["ACTIVE", "EXPIRING", "EXPIRED", "SCHEDULED"].includes(
            String(currentSub.status || "").toUpperCase()
          )
            ? currentSub.id
            : null;

        const created = await tx.renewalRequest.create({
          data: {
            userId: input.userId,
            currentSubscriptionId: eligibleCurrentSubId,
            carePlanId,
            variantType,
            durationMonths,
            requestedStartDate: parsedStartDate,
            calculatedEndDate,
            status: "SUBMITTED",
            requestType,
            planName: carePlan.name,
            documentedTotal: selectedDuration.documentedTotal,
          },
        });

        if (resolvedAddOnData.length > 0) {
          await tx.renewalRequestAddOn.createMany({
            data: resolvedAddOnData.map((item) => ({
              renewalRequestId: created.id,
              addOnId: item.addOnId,
              durationMonths: item.durationMonths,
              quantity: item.quantity,
            })),
          });
        }

        return {
          duplicate: false as const,
          created,
          addOnsTotal,
        };
      });

      if ("invalidAddOns" in outcome && outcome.invalidAddOns) {
        return {
          success: false,
          code: "VALIDATION_ERROR",
          error: "One or more selected add-ons are no longer available. Please review your selection.",
        };
      }

      if (outcome.duplicate) {
        const ex = outcome.existing;
        return {
          success: false,
          code: "DUPLICATE_ACTIVE_RENEWAL",
          existingRenewalId: ex.id,
          error: `A renewal request (${ex.planName} • ${ex.durationMonths} Months, status: ${ex.status}) is already active for your current membership.`,
        };
      }

      const created = outcome.created;
      logger.info("Renewal request submitted cleanly", {
        renewalRequestId: created.id,
        userId: input.userId,
        currentSubscriptionId: created.currentSubscriptionId,
        planName: created.planName,
        variantType: created.variantType,
        durationMonths: created.durationMonths,
        requestType: created.requestType,
      });

      return {
        success: true,
        renewalRequestId: created.id,
        requestType: created.requestType,
        status: created.status,
        planName: created.planName,
        variantType: created.variantType,
        durationMonths: created.durationMonths,
        requestedStartDate: parsedStartDate.toISOString(),
        calculatedEndDate: calculatedEndDate.toISOString(),
        documentedTotal: Number(selectedDuration.documentedTotal),
        addOnsTotal: outcome.addOnsTotal,
        createdRequest: created,
      };
    } catch (error: any) {
      logger.error("Unexpected failure in RenewalSubmissionService.submitRenewalRequest", {
        userId: input.userId,
        carePlanId: input.carePlanId,
        error: error?.message || "Unknown error",
      });
      return {
        success: false,
        code: "SERVER_ERROR",
        error:
          "We could not save your renewal request due to a temporary server issue. Please try again in a moment.",
      };
    }
  }
}
