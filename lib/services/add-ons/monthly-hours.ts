import { formatCalendarDate, parseCalendarDateKey, parseCalendarDateToUTC } from "@/lib/utils/calendar-date";
import { getBusinessTodayKey } from "@/lib/services/out-of-station/date-utils";
import { roundCurrency } from "./tax-config";
import { resolveAddOnServiceHours } from "./catalog";

export interface OhaMonthlyPeriodSummary {
  periodIndex: number;
  totalPeriods: number;
  periodStartKey: string;
  periodEndKey: string;
  periodLabel: string;
}

export interface OhaMonthlyHoursMonitor {
  isOhaSeries: boolean;
  monthlyEntitledHours: number;
  completedHoursInPeriod: number;
  upcomingScheduledHoursInPeriod: number;
  remainingAvailableInPeriod: number;
  currentPeriod: OhaMonthlyPeriodSummary | null;
  packageTotalHours: number;
  packageCompletedHours: number;
  packageUpcomingHours: number;
  packageRemainingHours: number;
  completedVisitsCount: number;
  upcomingVisitsCount: number;
  cancelledVisitsCount: number;
}

function addMonthsISTKey(dateKey: string, monthsToAdd: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const targetMonthZero = m - 1 + monthsToAdd;
  const targetYear = y + Math.floor(targetMonthZero / 12);
  const targetMonth = ((targetMonthZero % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDay);
  const mm = String(targetMonth + 1).padStart(2, "0");
  const dd = String(clampedDay).padStart(2, "0");
  return `${targetYear}-${mm}-${dd}`;
}

function subtractOneDayISTKey(dateKey: string): string {
  const utc = parseCalendarDateToUTC(dateKey);
  if (!utc) return dateKey;
  utc.setUTCDate(utc.getUTCDate() - 1);
  return parseCalendarDateKey(utc) || dateKey;
}

function getVisitDurationHours(visit: any): number {
  if (
    visit?.status === "COMPLETED" &&
    visit?.actualStart &&
    visit?.actualEnd
  ) {
    const startMs = new Date(visit.actualStart).getTime();
    const endMs = new Date(visit.actualEnd).getTime();
    if (endMs > startMs) {
      return roundCurrency((endMs - startMs) / 3_600_000);
    }
  }
  if (typeof visit?.approvedServiceHours === "number" && visit.approvedServiceHours > 0) {
    return roundCurrency(visit.approvedServiceHours);
  }
  if (visit?.scheduledStart && visit?.scheduledEnd) {
    const startMs = new Date(visit.scheduledStart).getTime();
    const endMs = new Date(visit.scheduledEnd).getTime();
    if (endMs > startMs) {
      return roundCurrency((endMs - startMs) / 3_600_000);
    }
  }
  return 1;
}

function getVisitISTDateKey(visit: any): string | null {
  const raw = visit?.scheduledStart || visit?.actualStart;
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  // Convert UTC timestamp to Asia/Kolkata (+05:30) YYYY-MM-DD cleanly
  const ist = new Date(d.getTime() + 5.5 * 3_600_000);
  return ist.toISOString().slice(0, 10);
}

/**
 * Computes monthly and total package OHA/OHA Lite hour monitoring metrics
 * strictly from verified completed visits (never upcoming/cancelled visits).
 */
export function computeOhaMonthlyHourMonitor(
  purchase: {
    addOnSlug?: string | null;
    addOn?: { slug?: string | null; defaultHours?: number | null } | null;
    addOnNameSnapshot?: string | null;
    billingModel?: string | null;
    durationMonths?: number | null;
    quantity?: number | null;
    unitHours?: number | null;
    totalHoursPurchased?: number | null;
    hoursUsed?: number | null;
    hoursRemaining?: number | null;
    serviceStartDate?: string | Date | null;
    activatedAt?: string | Date | null;
    purchasedAt?: string | Date | null;
    expiresAt?: string | Date | null;
  },
  visits: Array<any> = [],
  usageLogs: Array<any> = [],
  now: Date = new Date()
): OhaMonthlyHoursMonitor {
  const slug = String(purchase.addOn?.slug || purchase.addOnSlug || "").toLowerCase().trim();
  const isOhaLite = slug === "oha-lite" || /oha\s*lite/i.test(String(purchase.addOnNameSnapshot || ""));
  const isOha = slug === "oha" || (!isOhaLite && /\boha\b/i.test(String(purchase.addOnNameSnapshot || "")));
  const isOhaSeries =
    purchase.billingModel === "RECURRING_DURATION" && (isOhaLite || isOha);

  const resolvedInfo = resolveAddOnServiceHours({
    addOn: {
      slug: isOhaLite ? "oha-lite" : isOha ? "oha" : slug,
      billingModel: purchase.billingModel,
      defaultHours: purchase.addOn?.defaultHours ?? purchase.unitHours ?? (isOha ? 10 : isOhaLite ? 5 : null),
    },
    option: {
      durationMonths: purchase.durationMonths ?? 1,
      hoursIncluded: purchase.totalHoursPurchased ?? null,
    },
    quantity: purchase.quantity ?? 1,
  });

  const durationMonths = Math.max(1, Number(purchase.durationMonths || 1));
  const monthlyEntitledHours =
    resolvedInfo.hoursPerMonth ??
    (isOha ? 10 : isOhaLite ? 5 : Number(purchase.unitHours || purchase.totalHoursPurchased || 0));

  const packageTotalHours =
    purchase.totalHoursPurchased !== null && purchase.totalHoursPurchased !== undefined
      ? roundCurrency(Number(purchase.totalHoursPurchased))
      : resolvedInfo.totalHoursPurchased ??
        (purchase.billingModel === "RECURRING_DURATION"
          ? roundCurrency(monthlyEntitledHours * durationMonths)
          : 0);

  // Determine current monthly period anchored to serviceStartDate (or activatedAt/purchasedAt)
  const anchorRaw = purchase.serviceStartDate || purchase.activatedAt || purchase.purchasedAt || now;
  const anchorKey = parseCalendarDateKey(anchorRaw) || getBusinessTodayKey(now);
  const expiresKey = purchase.expiresAt ? parseCalendarDateKey(purchase.expiresAt) : null;
  const todayKey = getBusinessTodayKey(now);

  let currentPeriod: OhaMonthlyPeriodSummary | null = null;
  if (purchase.billingModel === "RECURRING_DURATION") {
    let chosenIndex = 1;
    let chosenStart = anchorKey;
    let chosenEnd = addMonthsISTKey(anchorKey, 1);
    chosenEnd = subtractOneDayISTKey(chosenEnd);

    for (let idx = 1; idx <= durationMonths; idx++) {
      const pStart = idx === 1 ? anchorKey : addMonthsISTKey(anchorKey, idx - 1);
      const nextMonthStart = addMonthsISTKey(anchorKey, idx);
      let pEnd = subtractOneDayISTKey(nextMonthStart);
      if (idx === durationMonths && expiresKey && expiresKey < pEnd) {
        pEnd = expiresKey;
      }
      chosenIndex = idx;
      chosenStart = pStart;
      chosenEnd = pEnd;

      if (todayKey < pStart) {
        break;
      }
      if (todayKey >= pStart && todayKey <= pEnd) {
        break;
      }
    }

    currentPeriod = {
      periodIndex: chosenIndex,
      totalPeriods: durationMonths,
      periodStartKey: chosenStart,
      periodEndKey: chosenEnd,
      periodLabel: `${formatCalendarDate(chosenStart, "short")} – ${formatCalendarDate(chosenEnd, "short")}`,
    };
  }

  // Build map of logged visit completions so hours always match AddOnHourUsageLog exact audit numbers when present
  const completionLogByVisitId = new Map<string, number>();
  for (const log of usageLogs || []) {
    if (log.actionType === "VISIT_COMPLETION" && log.careVisitId) {
      const absDelta = roundCurrency(Math.abs(Number(log.hoursDelta || 0)));
      completionLogByVisitId.set(log.careVisitId, absDelta);
    }
  }

  let completedHoursInPeriod = 0;
  let upcomingScheduledHoursInPeriod = 0;
  let packageCompletedFromVisits = 0;
  let packageUpcomingHours = 0;
  let completedVisitsCount = 0;
  let upcomingVisitsCount = 0;
  let cancelledVisitsCount = 0;

  for (const visit of visits || []) {
    const status = String(visit.status || "").toUpperCase();
    const visitKey = getVisitISTDateKey(visit);
    const inPeriod =
      !currentPeriod ||
      (visitKey !== null &&
        visitKey >= currentPeriod.periodStartKey &&
        visitKey <= currentPeriod.periodEndKey);

    if (status === "CANCELLED" || status === "MISSED") {
      cancelledVisitsCount += 1;
      continue;
    }

    if (status === "COMPLETED") {
      const hrs = completionLogByVisitId.has(visit.id)
        ? completionLogByVisitId.get(visit.id)!
        : getVisitDurationHours(visit);
      completedVisitsCount += 1;
      packageCompletedFromVisits = roundCurrency(packageCompletedFromVisits + hrs);
      if (inPeriod) {
        completedHoursInPeriod = roundCurrency(completedHoursInPeriod + hrs);
      }
    } else if (["SCHEDULED", "CONFIRMED", "IN_PROGRESS", "WAITLISTED"].includes(status)) {
      const hrs = getVisitDurationHours(visit);
      upcomingVisitsCount += 1;
      packageUpcomingHours = roundCurrency(packageUpcomingHours + hrs);
      if (inPeriod) {
        upcomingScheduledHoursInPeriod = roundCurrency(upcomingScheduledHoursInPeriod + hrs);
      }
    }
  }

  const storedUsed = Number(purchase.hoursUsed || 0);
  const packageCompletedHours = Math.max(roundCurrency(storedUsed), packageCompletedFromVisits);
  const remainingAvailableInPeriod = Math.max(
    0,
    roundCurrency(monthlyEntitledHours - completedHoursInPeriod)
  );
  const packageRemainingHours =
    purchase.hoursRemaining !== null && purchase.hoursRemaining !== undefined
      ? Math.max(0, roundCurrency(Number(purchase.hoursRemaining)))
      : Math.max(0, roundCurrency(packageTotalHours - packageCompletedHours));

  return {
    isOhaSeries,
    monthlyEntitledHours: roundCurrency(monthlyEntitledHours),
    completedHoursInPeriod,
    upcomingScheduledHoursInPeriod,
    remainingAvailableInPeriod,
    currentPeriod,
    packageTotalHours,
    packageCompletedHours,
    packageUpcomingHours,
    packageRemainingHours,
    completedVisitsCount,
    upcomingVisitsCount,
    cancelledVisitsCount,
  };
}
