import { db as defaultDb } from "@/lib/db";
import { roundCurrency } from "./tax-config";
import { computeOhaMonthlyHourMonitor } from "./monthly-hours";
import {
  normalize12HourTime,
  to24HourTime,
  PREFERRED_VISIT_DAYS,
} from "@/lib/services/preferred-schedule";
import { RecurringSchedulerService } from "@/lib/services/recurring-scheduler";
import {
  formatDateKey,
  parseISTDateTimeToUTC,
} from "@/components/admin/schedule/schedule-date-utils";
import {
  parseCalendarDateKey,
  parseCalendarDateToUTC,
} from "@/lib/utils/calendar-date";
import {
  findSuspendingOutOfStationRequest,
  getBusinessTodayKey,
} from "@/lib/services/out-of-station/date-utils";
import { deductAddOnHoursOnVisitCompletionInTx } from "./purchases";

export interface OhaScheduleSlotInput {
  id?: string | null;
  frequency?: "WEEKLY" | "FORTNIGHTLY" | string | null;
  fortnightPattern?: "WEEK_1_3" | "WEEK_2_4" | string | null;
  weekday: string;
  visitTime: string; // e.g. "08:00 AM" or "08:00"
  durationMinutes: number;
  assignedEmpId?: string | null;
  notes?: string | null;
}

export interface SaveOhaVisitScheduleInput {
  purchaseId: string;
  slots: OhaScheduleSlotInput[];
  effectiveStartDate?: string | Date | null;
  effectiveEndDate?: string | Date | null;
  horizonDays?: number;
  confirmFutureVisitUpdates?: boolean;
  includePastOccurrences?: boolean;
}

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

function normalizeWeekday(raw: string): (typeof PREFERRED_VISIT_DAYS)[number] | null {
  const clean = String(raw || "").trim().toLowerCase();
  const matched = PREFERRED_VISIT_DAYS.find((d) => d.toLowerCase() === clean);
  return matched || null;
}

function addDaysToDateKey(dateKey: string, days: number): string {
  const utc = parseCalendarDateToUTC(dateKey);
  if (!utc) return dateKey;
  utc.setUTCDate(utc.getUTCDate() + days);
  return parseCalendarDateKey(utc) || dateKey;
}

function timeTo24(visitTime: string): { hour24: number; minute: number; canonical12: string } | null {
  const normalized12 = normalize12HourTime(visitTime) || visitTime.trim();
  const t24 = to24HourTime(normalized12);
  if (!t24) return null;
  const [hh, mm] = t24.split(":").map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  return {
    hour24: hh,
    minute: mm,
    canonical12: normalize12HourTime(`${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`) || normalized12,
  };
}

export function getOhaEventTitle(addOnSlugOrName: { slug?: string | null; name?: string | null }): string {
  const slug = String(addOnSlugOrName.slug || "").toLowerCase().trim();
  const name = String(addOnSlugOrName.name || "");
  if (slug === "oha-lite" || /oha\s*lite/i.test(name)) {
    return "OHA Lite Visit";
  }
  return "OHA Visit";
}

export function summarizeOhaPurchaseSchedule(
  visitSchedules: Array<any> = [],
  careVisits: Array<any> = []
): {
  statusLabel: string;
  slotCount: number;
  upcomingCount: number;
  completedCount: number;
  primaryCaregiverName: string | null;
} {
  const activeSlots = (visitSchedules || []).filter((s) => s.isActive !== false);
  const upcomingVisits = (careVisits || []).filter((v) =>
    ["SCHEDULED", "CONFIRMED", "IN_PROGRESS", "WAITLISTED"].includes(String(v.status || "").toUpperCase())
  );
  const completedVisits = (careVisits || []).filter(
    (v) => String(v.status || "").toUpperCase() === "COMPLETED"
  );

  let primaryCaregiverName: string | null = null;
  const firstEmp =
    activeSlots.find((s) => s.assignedEmp)?.assignedEmp ||
    upcomingVisits.find((v) => v.assignedEmp)?.assignedEmp ||
    null;
  if (firstEmp) {
    primaryCaregiverName = `${firstEmp.firstName} ${firstEmp.lastName}`.trim();
  }

  let statusLabel = "Not Scheduled";
  if (activeSlots.length === 1) {
    const slot = activeSlots[0];
    const freqLabel =
      String(slot.frequency || "WEEKLY").toUpperCase() === "FORTNIGHTLY"
        ? "Fortnightly"
        : "Weekly";
    statusLabel = `${freqLabel} · ${slot.weekday} · ${slot.visitTime}`;
  } else if (activeSlots.length > 1) {
    statusLabel = "Multiple Visits Scheduled";
  } else if (upcomingVisits.length === 1) {
    const d = new Date(upcomingVisits[0].scheduledStart);
    const ist = new Date(d.getTime() + 5.5 * 3_600_000);
    const wd = PREFERRED_VISIT_DAYS[(ist.getUTCDay() + 6) % 7] || "Scheduled";
    const hh = String(ist.getUTCHours()).padStart(2, "0");
    const mm = String(ist.getUTCMinutes()).padStart(2, "0");
    statusLabel = `Adhoc · ${wd} · ${normalize12HourTime(`${hh}:${mm}`) || `${hh}:${mm}`}`;
  } else if (upcomingVisits.length > 1) {
    statusLabel = "Multiple Visits Scheduled";
  } else if (completedVisits.length > 0) {
    statusLabel = `${completedVisits.length} Completed`;
  }

  return {
    statusLabel,
    slotCount: activeSlots.length,
    upcomingCount: upcomingVisits.length,
    completedCount: completedVisits.length,
    primaryCaregiverName,
  };
}

/**
 * Generates timezone-safe IST visit occurrences across [startKey, endKey] inclusive
 * for a Weekly or Fortnightly slot (using canonical RecurringSchedulerService week-of-month rules).
 */
export function generateWeeklyOhaOccurrences(params: {
  slotIndex: number;
  frequency?: string | null;
  fortnightPattern?: string | null;
  weekday: string;
  visitTime: string;
  durationMinutes: number;
  assignedEmpId?: string | null;
  startDateKey: string;
  endDateKey: string;
}): Array<{
  slotIndex: number;
  dateKey: string;
  weekday: string;
  scheduledStart: Date;
  scheduledEnd: Date;
  durationMinutes: number;
  assignedEmpId: string | null;
}> {
  const wdNormalized = normalizeWeekday(params.weekday);
  if (!wdNormalized) return [];
  const freqNormalized =
    String(params.frequency || "WEEKLY").toUpperCase() === "FORTNIGHTLY"
      ? "FORTNIGHTLY"
      : "WEEKLY";
  const patternNormalized =
    freqNormalized === "FORTNIGHTLY"
      ? String(params.fortnightPattern || "WEEK_1_3").toUpperCase() === "WEEK_2_4"
        ? "WEEK_2_4"
        : "WEEK_1_3"
      : null;
  const parsedTime = timeTo24(params.visitTime);
  if (!parsedTime) return [];

  const durationMins = Math.max(15, Math.min(720, Math.round(Number(params.durationMinutes || 60))));
  const results: Array<{
    slotIndex: number;
    dateKey: string;
    weekday: string;
    scheduledStart: Date;
    scheduledEnd: Date;
    durationMinutes: number;
    assignedEmpId: string | null;
  }> = [];

  let cursor = params.startDateKey;
  let guard = 0;
  while (cursor <= params.endDateKey && guard < 400) {
    guard++;
    const middayUtc = parseISTDateTimeToUTC(cursor, "12:00");
    if (
      RecurringSchedulerService.matchesRecurrencePattern({
        targetDate: middayUtc,
        preferredVisitDay: wdNormalized,
        preferredVisitFrequency: freqNormalized,
        preferredVisitFortnightlyPattern: patternNormalized,
      })
    ) {
      const startTimeStr = `${String(parsedTime.hour24).padStart(2, "0")}:${String(parsedTime.minute).padStart(2, "0")}`;
      const startUtc = parseISTDateTimeToUTC(cursor, startTimeStr);
      const endUtc = new Date(startUtc.getTime() + durationMins * 60_000);
      results.push({
        slotIndex: params.slotIndex,
        dateKey: cursor,
        weekday: wdNormalized,
        scheduledStart: startUtc,
        scheduledEnd: endUtc,
        durationMinutes: durationMins,
        assignedEmpId: params.assignedEmpId || null,
      });
    }
    cursor = addDaysToDateKey(cursor, 1);
  }

  return results;
}

/**
 * Configures or updates recurring OHA / OHA Lite visit schedule(s) on an ACTIVE, PAID AddOnPurchase
 * and synchronizes future unstarted CareVisit rows as the single source of truth with Care Operations calendar.
 */
export async function saveOhaVisitScheduleCore(
  input: SaveOhaVisitScheduleInput,
  actorUserId: string,
  database: any = defaultDb,
  now: Date = new Date()
): Promise<{
  success: boolean;
  error?: string;
  requiresConfirmation?: boolean;
  affectedFutureCount?: number;
  schedules?: any[];
  createdCount?: number;
  updatedCount?: number;
  removedCount?: number;
  preservedCompletedCount?: number;
}> {
  if (!Array.isArray(input.slots)) {
    return { success: false, error: "Weekly visit schedule slots are required." };
  }

  // Validate and normalize every slot
  const normalizedSlots: Array<{
    id?: string | null;
    frequency: "WEEKLY" | "FORTNIGHTLY";
    fortnightPattern: "WEEK_1_3" | "WEEK_2_4" | null;
    weekday: (typeof PREFERRED_VISIT_DAYS)[number];
    visitTime: string;
    startMinuteOfDay: number;
    endMinuteOfDay: number;
    durationMinutes: number;
    assignedEmpId: string | null;
    notes: string | null;
  }> = [];

  for (const rawSlot of input.slots) {
    const freq: "WEEKLY" | "FORTNIGHTLY" =
      String(rawSlot.frequency || "WEEKLY").toUpperCase() === "FORTNIGHTLY"
        ? "FORTNIGHTLY"
        : "WEEKLY";
    const pattern: "WEEK_1_3" | "WEEK_2_4" | null =
      freq === "FORTNIGHTLY"
        ? String(rawSlot.fortnightPattern || "WEEK_1_3").toUpperCase() === "WEEK_2_4"
          ? "WEEK_2_4"
          : "WEEK_1_3"
        : null;
    const wd = normalizeWeekday(rawSlot.weekday);
    if (!wd) {
      return { success: false, error: `Invalid weekday: ${rawSlot.weekday}` };
    }
    const t = timeTo24(rawSlot.visitTime);
    if (!t) {
      return { success: false, error: `Invalid visit start time: ${rawSlot.visitTime}` };
    }
    const durationMinutes = Math.round(Number(rawSlot.durationMinutes || 60));
    if (Number.isNaN(durationMinutes) || durationMinutes < 15 || durationMinutes > 720) {
      return {
        success: false,
        error: "Visit duration must be between 15 minutes and 12 hours.",
      };
    }
    const startMin = t.hour24 * 60 + t.minute;
    const endMin = startMin + durationMinutes;

    // Duplicate/overlap guard within the same purchase schedule
    const dup = normalizedSlots.find((s) => {
      if (s.weekday !== wd) return false;
      const patternOverlaps =
        s.frequency === "WEEKLY" ||
        freq === "WEEKLY" ||
        s.fortnightPattern === pattern;
      return patternOverlaps && startMin < s.endMinuteOfDay && endMin > s.startMinuteOfDay;
    });
    if (dup) {
      return {
        success: false,
        error: `Duplicate or overlapping schedule slot on ${wd} around ${t.canonical12}.`,
      };
    }

    normalizedSlots.push({
      id: rawSlot.id || null,
      frequency: freq,
      fortnightPattern: pattern,
      weekday: wd,
      visitTime: t.canonical12,
      startMinuteOfDay: startMin,
      endMinuteOfDay: endMin,
      durationMinutes,
      assignedEmpId: rawSlot.assignedEmpId || null,
      notes: rawSlot.notes?.trim() || null,
    });
  }

  const purchase = await database.addOnPurchase.findUnique({
    where: { id: input.purchaseId },
    include: {
      addOn: true,
      visitSchedules: {
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
      },
      careVisits: {
        orderBy: { scheduledStart: "asc" },
      },
      user: {
        include: {
          memberProfile: true,
          elders: { orderBy: { createdAt: "asc" }, take: 5 },
          subscriptions: { orderBy: { createdAt: "desc" }, take: 5 },
        },
      },
    },
  });

  if (!purchase) {
    return { success: false, error: "Add-on purchase record not found." };
  }

  if (purchase.paymentStatus !== "PAID" || purchase.status !== "ACTIVE") {
    return {
      success: false,
      error: `Cannot schedule recurring visits while purchase is ${purchase.status} (${purchase.paymentStatus}). Payment verification and active status are required.`,
    };
  }

  if (purchase.approvalStatus && purchase.approvalStatus !== "APPROVED") {
    return {
      success: false,
      error: "Purchase must be approved by an administrator before scheduling visits.",
    };
  }

  const todayKey = getBusinessTodayKey(now);
  const purchaseStartKey =
    parseCalendarDateKey(input.effectiveStartDate || purchase.serviceStartDate || purchase.activatedAt || purchase.purchasedAt) ||
    todayKey;
  const purchaseEndKey = parseCalendarDateKey(input.effectiveEndDate || purchase.expiresAt);

  if (!purchaseEndKey) {
    return {
      success: false,
      error: "Service end date is required on the purchase before generating recurring visits.",
    };
  }

  if (purchaseEndKey < purchaseStartKey) {
    return {
      success: false,
      error: "Service end date cannot be earlier than service start date.",
    };
  }

  // Only generate/modify visits forward from max(start, today) bounded by min(serviceEndDate, start + 90-day rolling horizon)
  const generationStartKey =
    input.includePastOccurrences || purchaseStartKey > todayKey
      ? purchaseStartKey
      : todayKey;
  const horizonDays = Math.max(1, Math.min(365, input.horizonDays ?? 90));
  const horizonLimitKey = addDaysToDateKey(
    generationStartKey > todayKey ? generationStartKey : todayKey,
    horizonDays
  );
  const generationEndKey =
    purchaseEndKey < horizonLimitKey ? purchaseEndKey : horizonLimitKey;

  // Validate active assigned employees & fetch OOS windows
  const empIds = Array.from(
    new Set(normalizedSlots.map((s) => s.assignedEmpId).filter(Boolean) as string[])
  );
  if (empIds.length > 0 && typeof database.employee?.findMany === "function") {
    const activeEmps = await database.employee.findMany({
      where: { id: { in: empIds } },
      select: { id: true, status: true, firstName: true, lastName: true },
    });
    const empMap = new Map<string, any>(activeEmps.map((e: any) => [e.id, e]));
    for (const empId of empIds) {
      const emp = empMap.get(empId);
      if (!emp || emp.status !== "ACTIVE") {
        return { success: false, error: "Assigned employee must be active." };
      }
    }
  }

  const oosWindows =
    typeof database.outOfStationRequest?.findMany === "function"
      ? await database.outOfStationRequest.findMany({
          where: {
            userId: purchase.userId,
            status: { in: ["APPROVED_OUT_OF_STATION", "RETURN_NOTIFIED", "SERVICES_RESUMED"] },
          },
          select: {
            requestNumber: true,
            status: true,
            approvedDepartureDate: true,
            approvedReturnDate: true,
            actualReturnDate: true,
            resumedAt: true,
          },
        })
      : [];

  // Partition existing purchase visits cleanly
  const existingVisits: any[] = purchase.careVisits || [];
  const completedVisits = existingVisits.filter(
    (v) => String(v.status || "").toUpperCase() === "COMPLETED"
  );
  const protectedVisits = existingVisits.filter(
    (v) =>
      v.status === "COMPLETED" ||
      v.status === "IN_PROGRESS" ||
      v.status === "CANCELLED" ||
      v.isIndividuallyRescheduled === true ||
      Boolean(v.actualStart) ||
      new Date(v.scheduledStart) < now
  );
  const mutableFutureVisits = existingVisits.filter(
    (v) =>
      v.status === "SCHEDULED" &&
      v.isIndividuallyRescheduled !== true &&
      !v.actualStart &&
      new Date(v.scheduledStart) >= now
  );

  // Check confirmation guard when updating/clearing an existing schedule that affects future scheduled visits
  const prevSlots = (purchase.visitSchedules || []).map((s: any) => ({
    id: s.id,
    frequency: String(s.frequency || "WEEKLY").toUpperCase(),
    fortnightPattern: s.fortnightPattern || null,
    weekday: s.weekday,
    visitTime: s.visitTime,
    durationMinutes: s.durationMinutes,
    assignedEmpId: s.assignedEmpId || null,
    notes: s.notes || null,
  }));

  const scheduleActuallyChanged =
    prevSlots.length !== normalizedSlots.length ||
    prevSlots.some((ps: any, idx: number) => {
      const ns = normalizedSlots[idx];
      return (
        !ns ||
        ps.frequency !== ns.frequency ||
        (ps.fortnightPattern || null) !== (ns.fortnightPattern || null) ||
        ps.weekday !== ns.weekday ||
        ps.visitTime !== ns.visitTime ||
        ps.durationMinutes !== ns.durationMinutes ||
        (ps.assignedEmpId || null) !== (ns.assignedEmpId || null)
      );
    });

  if (
    prevSlots.length > 0 &&
    mutableFutureVisits.length > 0 &&
    scheduleActuallyChanged &&
    !input.confirmFutureVisitUpdates
  ) {
    return {
      success: false,
      requiresConfirmation: true,
      affectedFutureCount: mutableFutureVisits.length,
      error: `This schedule update will modify or replace ${mutableFutureVisits.length} upcoming scheduled visit(s). All ${completedVisits.length} completed visit(s) and any individually moved occurrences remain preserved. Please confirm to apply.`,
    };
  }

  // Generate prospective occurrences for every slot inside active window, skipping OOS dates
  const prospectiveOccurrences: Array<{
    slotIndex: number;
    dateKey: string;
    weekday: string;
    scheduledStart: Date;
    scheduledEnd: Date;
    durationMinutes: number;
    assignedEmpId: string | null;
  }> = [];

  if (generationStartKey <= generationEndKey) {
    normalizedSlots.forEach((slot, idx) => {
      const items = generateWeeklyOhaOccurrences({
        slotIndex: idx,
        frequency: slot.frequency,
        fortnightPattern: slot.fortnightPattern,
        weekday: slot.weekday,
        visitTime: slot.visitTime,
        durationMinutes: slot.durationMinutes,
        assignedEmpId: slot.assignedEmpId,
        startDateKey: generationStartKey,
        endDateKey: generationEndKey,
      }).filter((occ) => !findSuspendingOutOfStationRequest(occ.dateKey, oosWindows || []));
      prospectiveOccurrences.push(...items);
    });
  }

  // Check employee conflicts against non-mutable visits across all generated timestamps
  if (empIds.length > 0 && prospectiveOccurrences.length > 0 && typeof database.careVisit?.findMany === "function") {
    const minStart = new Date(
      Math.min(...prospectiveOccurrences.map((o) => o.scheduledStart.getTime()))
    );
    const maxEnd = new Date(
      Math.max(...prospectiveOccurrences.map((o) => o.scheduledEnd.getTime()))
    );
    const mutableIdSet = new Set(mutableFutureVisits.map((v) => v.id));

    const existingEmpVisits = await database.careVisit.findMany({
      where: {
        status: { in: ["SCHEDULED", "CONFIRMED", "IN_PROGRESS"] },
        scheduledStart: { lt: maxEnd },
        scheduledEnd: { gt: minStart },
        OR: [
          { assignedEmpId: { in: empIds } },
          { assignments: { some: { employeeId: { in: empIds } } } },
        ],
      },
      select: {
        id: true,
        assignedEmpId: true,
        scheduledStart: true,
        scheduledEnd: true,
        assignments: { select: { employeeId: true } },
      },
    });

    for (const occ of prospectiveOccurrences) {
      if (!occ.assignedEmpId) continue;
      for (const cv of existingEmpVisits) {
        if (mutableIdSet.has(cv.id)) continue;
        const cvStart = new Date(cv.scheduledStart);
        const cvEnd = new Date(cv.scheduledEnd);
        if (cvStart < occ.scheduledEnd && cvEnd > occ.scheduledStart) {
          const matchesEmp =
            cv.assignedEmpId === occ.assignedEmpId ||
            (cv.assignments || []).some((a: any) => a.employeeId === occ.assignedEmpId);
          if (matchesEmp) {
            return {
              success: false,
              error: `Employee scheduling conflict detected on ${occ.dateKey} (${normalizedSlots[occ.slotIndex].visitTime}). Please choose another caregiver or adjust the time slot.`,
            };
          }
        }
      }
    }
  }

  const protectedSlotSignatures = new Set(
    protectedVisits.map(
      (v) =>
        `${formatDateKey(v.scheduledStart)}|${new Date(v.scheduledStart).toISOString()}`
    )
  );
  const eventTitle = getOhaEventTitle({ slug: purchase.addOn?.slug, name: purchase.addOnNameSnapshot });

  try {
    const txRes = await database.$transaction(async (tx: any) => {
      // 1. Resolve Elder & CareCase anchor cleanly
      const activeSub =
        (purchase.subscriptionId
          ? purchase.user?.subscriptions?.find((s: any) => s.id === purchase.subscriptionId)
          : null) ||
        purchase.user?.subscriptions?.find((s: any) => ["ACTIVE", "SCHEDULED", "EXPIRING"].includes(s.status)) ||
        purchase.user?.subscriptions?.[0] ||
        null;

      let elder =
        purchase.user?.elders?.find((e: any) => e.status === "ACTIVE") ||
        purchase.user?.elders?.[0];

      if (!elder) {
        const mp = purchase.user?.memberProfile;
        elder = await tx.elder.create({
          data: {
            userId: purchase.userId,
            relationship: "Self",
            firstName: mp?.firstName || purchase.user?.name || "Member",
            lastName: mp?.lastName || "",
            address: mp?.serviceAddress || null,
            city: mp?.city || null,
            landmark: mp?.nearestLandmark || null,
            contactNumber: mp?.mobileNumber || null,
            status: "ACTIVE",
          },
        });
      }

      let careCase = await tx.careCase.findFirst({
        where: { elderId: elder.id, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
      });

      if (!careCase && activeSub) {
        careCase = await tx.careCase.findFirst({
          where: { subscriptionId: activeSub.id },
          orderBy: { createdAt: "desc" },
        });
      }

      if (!careCase) {
        careCase = await tx.careCase.create({
          data: {
            elderId: elder.id,
            subscriptionId: activeSub?.id || null,
            status: "ACTIVE",
            startDate: now,
            operationalNotes: `Created for ${purchase.addOnNameSnapshot} (${purchase.purchaseNumber})`,
          },
        });
      }

      // 2. Replace active recurring AddOnVisitSchedule slots atomically
      if (typeof tx.addOnVisitSchedule?.updateMany === "function") {
        await tx.addOnVisitSchedule.updateMany({
          where: { addOnPurchaseId: purchase.id, isActive: true },
          data: { isActive: false },
        });
      }

      const savedSlots: any[] = [];
      for (const s of normalizedSlots) {
        const createdSlot = await tx.addOnVisitSchedule.create({
          data: {
            addOnPurchaseId: purchase.id,
            frequency: s.frequency,
            fortnightPattern: s.fortnightPattern,
            weekday: s.weekday,
            visitTime: s.visitTime,
            durationMinutes: s.durationMinutes,
            assignedEmpId: s.assignedEmpId,
            notes: s.notes,
            isActive: true,
            createdById: actorUserId,
          },
        });
        savedSlots.push(createdSlot);
      }

      // 3. Synchronize future mutable CareVisit rows (never touching completed, cancelled, or individually edited visits)
      const mutableBySlotKey = new Map<string, any>();
      for (const mv of mutableFutureVisits) {
        const k = `${formatDateKey(mv.scheduledStart)}|${mv.addOnScheduleSlotId || "none"}`;
        mutableBySlotKey.set(k, mv);
      }

      const matchedVisitIds = new Set<string>();
      let updatedCount = 0;
      let createdCount = 0;
      let removedCount = 0;

      // Match existing mutable visits by dateKey cleanly when possible
      const availableMutablePool = [...mutableFutureVisits];

      for (const occ of prospectiveOccurrences) {
        const sig = `${occ.dateKey}|${occ.scheduledStart.toISOString()}`;
        if (protectedSlotSignatures.has(sig)) continue;

        const targetSlot = savedSlots[occ.slotIndex];
        const hours = roundCurrency(occ.durationMinutes / 60);
        const notesLabel = `[${eventTitle} | ${purchase.purchaseNumber}]${normalizedSlots[occ.slotIndex].notes ? ` ${normalizedSlots[occ.slotIndex].notes}` : ""}`;

        // Try reusing an unassigned/available future mutable visit on same slot index/order or same dateKey
        const existingIdx = availableMutablePool.findIndex(
          (mv) => !matchedVisitIds.has(mv.id) && formatDateKey(mv.scheduledStart) === occ.dateKey
        );

        if (existingIdx >= 0) {
          const mv = availableMutablePool[existingIdx];
          matchedVisitIds.add(mv.id);
          await tx.careVisit.update({
            where: { id: mv.id },
            data: {
              scheduledStart: occ.scheduledStart,
              scheduledEnd: occ.scheduledEnd,
              assignedEmpId: occ.assignedEmpId,
              addOnScheduleSlotId: targetSlot.id,
              approvedServiceHours: hours,
              operationalNotes: notesLabel,
              occurrenceType: "RECURRING",
            },
          });
          if (typeof tx.visitAssignment?.deleteMany === "function") {
            await tx.visitAssignment.deleteMany({ where: { visitId: mv.id } });
            if (occ.assignedEmpId) {
              await tx.visitAssignment.create({
                data: { visitId: mv.id, employeeId: occ.assignedEmpId },
              });
            }
          }
          updatedCount++;
        } else {
          // Guard against duplicate visit already created at identical start timestamp
          const alreadyExists = existingVisits.some(
            (ev) =>
              ev.addOnPurchaseId === purchase.id &&
              new Date(ev.scheduledStart).getTime() === occ.scheduledStart.getTime() &&
              ev.status !== "CANCELLED"
          );
          if (alreadyExists) continue;

          const createdVisit = await tx.careVisit.create({
            data: {
              careCaseId: careCase.id,
              assignedEmpId: occ.assignedEmpId,
              scheduledStart: occ.scheduledStart,
              scheduledEnd: occ.scheduledEnd,
              status: "SCHEDULED",
              occurrenceType: "RECURRING",
              isIndividuallyRescheduled: false,
              operationalNotes: notesLabel,
              createdById: actorUserId,
              addOnPurchaseId: purchase.id,
              addOnScheduleSlotId: targetSlot.id,
              approvedServiceHours: hours,
            },
          });
          if (occ.assignedEmpId && typeof tx.visitAssignment?.create === "function") {
            await tx.visitAssignment.create({
              data: { visitId: createdVisit.id, employeeId: occ.assignedEmpId },
            });
          }
          createdCount++;
        }
      }

      // Remove remaining obsolete future unstarted mutable visits whose dates no longer match
      const obsoleteIds = availableMutablePool
        .filter((mv) => !matchedVisitIds.has(mv.id))
        .map((mv) => mv.id);
      if (obsoleteIds.length > 0) {
        if (typeof tx.visitAssignment?.deleteMany === "function") {
          await tx.visitAssignment.deleteMany({ where: { visitId: { in: obsoleteIds } } });
        }
        await tx.careVisit.deleteMany({
          where: { id: { in: obsoleteIds } },
        });
        removedCount = obsoleteIds.length;
      }

      // 4. Refresh fulfillmentStatus
      const totalActiveOrCompleted =
        createdCount +
        updatedCount +
        protectedVisits.filter((v) => v.status !== "CANCELLED").length;
      await tx.addOnPurchase.update({
        where: { id: purchase.id },
        data: {
          fulfillmentStatus:
            totalActiveOrCompleted > 0
              ? completedVisits.length > 0 && createdCount === 0 && updatedCount === 0
                ? "COMPLETED"
                : "SCHEDULED"
              : "NOT_SCHEDULED",
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: prevSlots.length > 0 ? "ADDON_VISIT_SCHEDULE_UPDATED" : "ADDON_VISIT_SCHEDULE_CREATED",
          entityType: "AddOnPurchase",
          entityId: purchase.id,
          metadata: {
            purchaseNumber: purchase.purchaseNumber,
            addOnName: purchase.addOnNameSnapshot,
            previousSchedule: prevSlots,
            newSchedule: normalizedSlots.map((s) => ({
              frequency: s.frequency,
              fortnightPattern: s.fortnightPattern,
              weekday: s.weekday,
              visitTime: s.visitTime,
              durationMinutes: s.durationMinutes,
              assignedEmpId: s.assignedEmpId,
            })),
            createdCount,
            updatedCount,
            removedCount,
            preservedCompletedCount: completedVisits.length,
            timestamp: now.toISOString(),
          },
        },
      });

      return {
        schedules: savedSlots,
        createdCount,
        updatedCount,
        removedCount,
        preservedCompletedCount: completedVisits.length,
      };
    });

    return { success: true, ...txRes };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to save OHA recurring visit schedule." };
  }
}

/**
 * Edits, reschedules, reassigns, completes, or cancels a single CareVisit occurrence
 * tied to an AddOnPurchase (marks moved visits as individually rescheduled so pattern edits keep them).
 */
export async function updateSingleOhaVisitOccurrenceCore(
  input: {
    visitId: string;
    dateKey?: string;
    startTime?: string; // "HH:MM" or "08:00 AM"
    durationMinutes?: number;
    assignedEmpId?: string | null;
    status?: string;
    notes?: string | null;
    cancellationReason?: string | null;
  },
  actorUserId: string,
  database: any = defaultDb,
  now: Date = new Date()
): Promise<{ success: boolean; error?: string; visit?: any }> {
  const visit = await database.careVisit.findUnique({
    where: { id: input.visitId },
    include: { addOnPurchase: true },
  });

  if (!visit) {
    return { success: false, error: "Care visit occurrence not found." };
  }

  let nextStart = new Date(visit.scheduledStart);
  let nextEnd = new Date(visit.scheduledEnd);
  let timeOrDateChanged = false;

  if (input.dateKey || input.startTime || input.durationMinutes !== undefined) {
    const dKey = input.dateKey || formatDateKey(visit.scheduledStart);
    let t24 = to24HourTime(input.startTime || "");
    if (!t24 && input.startTime && /^\d{1,2}:\d{2}$/.test(input.startTime.trim())) {
      t24 = input.startTime.trim();
    }
    if (!t24) {
      const ist = new Date(nextStart.getTime() + 5.5 * 3_600_000);
      t24 = `${String(ist.getUTCHours()).padStart(2, "0")}:${String(ist.getUTCMinutes()).padStart(2, "0")}`;
    }
    const durMins =
      input.durationMinutes !== undefined
        ? Math.max(15, Math.min(720, Math.round(Number(input.durationMinutes))))
        : Math.max(15, Math.round((nextEnd.getTime() - nextStart.getTime()) / 60_000));

    nextStart = parseISTDateTimeToUTC(dKey, t24);
    nextEnd = new Date(nextStart.getTime() + durMins * 60_000);
    timeOrDateChanged =
      nextStart.getTime() !== new Date(visit.scheduledStart).getTime() ||
      nextEnd.getTime() !== new Date(visit.scheduledEnd).getTime();
  }

  const nextEmpId =
    input.assignedEmpId !== undefined ? input.assignedEmpId || null : visit.assignedEmpId;
  const nextStatus = input.status ? input.status.trim().toUpperCase() : visit.status;

  if (nextEmpId && ["SCHEDULED", "CONFIRMED", "IN_PROGRESS"].includes(nextStatus)) {
    const emp = await database.employee.findUnique({
      where: { id: nextEmpId },
      select: { id: true, status: true, firstName: true, lastName: true },
    });
    if (!emp || emp.status !== "ACTIVE") {
      return { success: false, error: "Assigned employee must be active." };
    }
    const conflict = await database.careVisit.findFirst({
      where: {
        id: { not: visit.id },
        status: { in: ["SCHEDULED", "CONFIRMED", "IN_PROGRESS"] },
        scheduledStart: { lt: nextEnd },
        scheduledEnd: { gt: nextStart },
        OR: [
          { assignedEmpId: nextEmpId },
          { assignments: { some: { employeeId: nextEmpId } } },
        ],
      },
      select: { id: true },
    });
    if (conflict) {
      return {
        success: false,
        error: `${emp.firstName} ${emp.lastName} already has an overlapping visit scheduled during this time.`,
      };
    }
  }

  const computedHours = roundCurrency((nextEnd.getTime() - nextStart.getTime()) / 3_600_000);

  try {
    const updated = await database.$transaction(async (tx: any) => {
      const updateData: any = {
        scheduledStart: nextStart,
        scheduledEnd: nextEnd,
        assignedEmpId: nextEmpId,
        status: nextStatus,
        approvedServiceHours: computedHours,
        ...(timeOrDateChanged ? { isIndividuallyRescheduled: true } : {}),
        ...(input.notes !== undefined ? { operationalNotes: input.notes?.trim() || visit.operationalNotes } : {}),
        ...(nextStatus === "CANCELLED"
          ? { cancellationReason: input.cancellationReason?.trim() || "Cancelled via OHA visit manager" }
          : {}),
        ...(nextStatus === "COMPLETED"
          ? {
              completedAt: visit.completedAt || now,
              completedById: visit.completedById || actorUserId,
              actualStart: visit.actualStart || nextStart,
              actualEnd: visit.actualEnd || nextEnd,
            }
          : {}),
      };

      const v = await tx.careVisit.update({
        where: { id: visit.id },
        data: updateData,
      });

      if (input.assignedEmpId !== undefined && typeof tx.visitAssignment?.deleteMany === "function") {
        await tx.visitAssignment.deleteMany({ where: { visitId: visit.id } });
        if (nextEmpId) {
          await tx.visitAssignment.create({
            data: { visitId: visit.id, employeeId: nextEmpId },
          });
        }
      }

      if (nextStatus === "COMPLETED") {
        await deductAddOnHoursOnVisitCompletionInTx(tx, {
          careVisitId: visit.id,
          actorUserId,
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: nextStatus === "CANCELLED" ? "ADDON_VISIT_CANCELLED" : "ADDON_VISIT_OCCURRENCE_UPDATED",
          entityType: "CareVisit",
          entityId: visit.id,
          metadata: {
            purchaseId: visit.addOnPurchaseId,
            previousStart: new Date(visit.scheduledStart).toISOString(),
            previousEnd: new Date(visit.scheduledEnd).toISOString(),
            newStart: nextStart.toISOString(),
            newEnd: nextEnd.toISOString(),
            previousStatus: visit.status,
            newStatus: nextStatus,
            assignedEmpId: nextEmpId,
            isIndividuallyRescheduled: timeOrDateChanged || visit.isIndividuallyRescheduled,
          },
        },
      });

      return v;
    });

    return { success: true, visit: updated };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update care visit occurrence." };
  }
}

export function buildOhaMonitorForPurchase(purchase: any) {
  return computeOhaMonthlyHourMonitor(
    purchase,
    purchase.careVisits || [],
    purchase.usageLogs || []
  );
}
