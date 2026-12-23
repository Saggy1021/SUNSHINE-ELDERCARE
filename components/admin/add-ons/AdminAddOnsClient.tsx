"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileText,
  Info,
  Layers,
  PackagePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  adminAdjustAddOnHoursAction,
  adminCreateManualAddOnPurchaseAction,
  adminEditAddOnPurchaseAction,
  adminRefundAddOnPurchaseAction,
  adminScheduleAddOnVisitAction,
  adminSearchMembersForAddOnAction,
  adminUpdateAddOnOptionPricingAction,
  adminUpdateAddOnServiceAction,
  adminUpdateCompanyTaxConfigAction,
  adminVerifyAddOnOfflinePaymentAction,
} from "@/app/actions/add-ons";
import { formatCalendarDate, toCalendarDateInputValue } from "@/lib/utils/calendar-date";
import type { OhaMonthlyHoursMonitor } from "@/lib/services/add-ons/monthly-hours";
import {
  ManageOhaVisitsModal,
  type ManageOhaSlotRow,
} from "@/components/admin/add-ons/ManageOhaVisitsModal";
import RecurringCareScheduleSelector from "@/components/admin/members/RecurringCareScheduleSelector";
import { FORTNIGHTLY_PATTERN_LABELS } from "@/lib/services/preferred-schedule";

function getTodayIstKey(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Computes inclusive End Date YYYY-MM-DD (Start + N calendar months - 1 day).
 * Example: 2026-12-18 + 6 months -> 2027-06-17.
 */
function calculateInclusiveEndDateKey(startKey: string, durationMonths: number): string {
  const m = startKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  const y = Number(m[1]);
  const mon = Number(m[2]) - 1;
  const d = Number(m[3]);
  const result = new Date(Date.UTC(y, mon, d, 0, 0, 0, 0));
  const targetMonth = result.getUTCMonth() + Math.max(1, Math.floor(durationMonths || 1));
  const expectedMonth = ((targetMonth % 12) + 12) % 12;
  result.setUTCMonth(targetMonth);
  if (result.getUTCMonth() !== expectedMonth) {
    result.setUTCDate(0);
  }
  result.setUTCDate(result.getUTCDate() - 1);
  return result.toISOString().slice(0, 10);
}

export interface SerializedAdminAddOnsData {
  taxConfig: {
    gstRegistered: boolean;
    gstin: string | null;
    gstReviewStatus: "PENDING_REVIEW" | "VERIFIED_GST_REGISTERED" | "NON_GST_EXEMPT";
    gstRatePercent: number;
    legalNotice: string;
    updatedAt: string | null;
    updatedById: string | null;
  };
  addOns: Array<{
    id: string;
    slug: string;
    name: string;
    description: string | null;
    billingModel: string;
    taxMode: string;
    defaultHours: number | null;
    requiresScheduling: boolean;
    allowMultipleActive: boolean;
    active: boolean;
    price: number;
    durationOptions: Array<{
      id: string;
      label: string;
      durationMonths: number | null;
      hoursIncluded: number | null;
      basePrice: number;
      taxRate: number;
      totalPrice: number;
      isActive: boolean;
    }>;
  }>;
  purchases: Array<{
    id: string;
    purchaseNumber: string;
    userId: string;
    addOnId: string;
    addOnNameSnapshot: string;
    billingModel: string;
    durationMonths: number | null;
    quantity: number;
    totalHoursPurchased: number | null;
    hoursUsed: number;
    hoursRemaining: number | null;
    baseAmount: number;
    taxRate: number;
    taxAmount: number;
    totalAmount: number;
    gstRegisteredAtPurchase: boolean;
    gstinSnapshot: string | null;
    taxTreatmentSnapshot: string;
    status: string;
    paymentStatus: string;
    source: string;
    purchasedAt: string;
    activatedAt: string | null;
    serviceStartDate: string | null;
    expiresAt: string | null;
    notes: string | null;
    adminRemarks: string | null;
    memberName: string;
    memberId: string | null;
    memberEmail: string | null;
    memberPhone: string | null;
    invoice: {
      id: string;
      invoiceNumber: string | null;
      referenceNumber: string;
      paymentStatus: string;
      isGstTaxInvoice: boolean;
    } | null;
    payments: Array<{
      id: string;
      status: string;
      amount: number;
      provider: string;
      reference: string | null;
      paymentMethod: string;
      createdAt: string;
    }>;
    usageLogs: Array<{
      id: string;
      hoursDelta: number;
      hoursBefore: number;
      hoursAfter: number;
      actionType: string;
      reason: string | null;
      employeeName: string | null;
      createdAt: string;
    }>;
    refunds: Array<{
      id: string;
      amount: number;
      reason: string;
      status: string;
      providerRefundId: string | null;
      createdAt: string;
    }>;
    editLogs: Array<{
      id: string;
      action: string;
      actorUserId: string | null;
      actorName: string;
      actorEmail: string | null;
      metadata: any;
      createdAt: string;
    }>;
    visitSchedules: Array<{
      id: string;
      frequency?: "WEEKLY" | "FORTNIGHTLY";
      fortnightPattern?: "WEEK_1_3" | "WEEK_2_4" | null;
      weekday: string;
      visitTime: string;
      durationMinutes: number;
      assignedEmpId: string | null;
      assignedEmpName: string | null;
      notes: string | null;
      isActive: boolean;
    }>;
    careVisits: Array<{
      id: string;
      scheduledStart: string;
      scheduledEnd: string;
      actualStart: string | null;
      actualEnd: string | null;
      status: string;
      assignedEmpId: string | null;
      assignedEmpName: string | null;
      approvedServiceHours: number | null;
      occurrenceType: string;
      isIndividuallyRescheduled: boolean;
      operationalNotes: string | null;
      cancellationReason: string | null;
      addOnScheduleSlotId: string | null;
    }>;
    scheduleSummary: {
      statusLabel: string;
      slotCount: number;
      upcomingCount: number;
      completedCount: number;
      primaryCaregiverName: string | null;
    };
    monthlyMonitor: OhaMonthlyHoursMonitor | null;
  }>;
  addOnVisits: Array<{
    id: string;
    purchaseNumber: string | null;
    addOnName: string | null;
    memberElderName: string;
    employeeName: string | null;
    scheduledStart: string;
    scheduledEnd: string;
    status: string;
    approvedServiceHours: number | null;
  }>;
  employees: Array<{
    id: string;
    employeeId: string;
    firstName: string;
    lastName: string;
    designation: string | null;
  }>;
  report: {
    totalPurchases: number;
    activeCount: number;
    activeMemberCount: number;
    expiredCount: number;
    depletedCount: number;
    pendingPaymentCount: number;
    paidCount: number;
    refundedCount: number;
    totalPaidRevenue: number;
    totalPaidBase: number;
    totalPaidTax: number;
    totalPendingAmount: number;
    totalRefundedAmount: number;
    totalHoursPurchased: number;
    totalHoursConsumed: number;
    totalHoursRemaining: number;
    salesByService: Array<{ name: string; count: number; base: number; tax: number; total: number }>;
    salesByDuration: Array<{ label: string; count: number; total: number }>;
  };
}

function formatINR(val: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const cal = formatCalendarDate(iso, "short");
  if (cal && cal !== "-") return cal;
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function statusPill(status: string) {
  switch (status) {
    case "ACTIVE":
    case "PAID":
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "PENDING_PAYMENT":
    case "UNPAID":
    case "VERIFICATION_PENDING":
    case "SCHEDULED":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "EXPIRED":
    case "DEPLETED":
      return "bg-slate-100 text-slate-700 border-slate-200";
    case "REFUNDED":
    case "FAILED":
    case "CANCELLED":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-50 text-slate-600 border-slate-200";
  }
}

export function AdminAddOnsClient({
  data,
  permissions,
}: {
  data: SerializedAdminAddOnsData;
  permissions: {
    canManagePlan: boolean;
    canVerifyPayment: boolean;
    canScheduleVisit: boolean;
    canCreateManual: boolean;
    canEditPurchase: boolean;
  };
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"purchases" | "catalog" | "tax" | "reports">("purchases");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Manual assign modal
  const [showManualModal, setShowManualModal] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberResults, setMemberResults] = useState<any[]>([]);
  const [selectedMember, setSelectedMember] = useState<any | null>(null);
  const [manualAddOnId, setManualAddOnId] = useState<string>(data.addOns[0]?.id || "");
  const [manualDuration, setManualDuration] = useState<number>(1);
  const [manualQuantity, setManualQuantity] = useState<number>(1);
  const [manualStartDate, setManualStartDate] = useState<string>(() => getTodayIstKey());
  const [manualEndDate, setManualEndDate] = useState<string>(() =>
    calculateInclusiveEndDateKey(getTodayIstKey(), 1)
  );
  const [manualEndOverridden, setManualEndOverridden] = useState<boolean>(false);
  const [manualNotes, setManualNotes] = useState("");
  const [manualAdminRemarks, setManualAdminRemarks] = useState("");
  const [manualMarkPaid, setManualMarkPaid] = useState(false);
  const [manualPayRef, setManualPayRef] = useState("");
  const [manualScheduleSlots, setManualScheduleSlots] = useState<ManageOhaSlotRow[]>([
    {
      frequency: "WEEKLY",
      fortnightPattern: "WEEK_1_3",
      weekday: "",
      visitTime: "09:00",
      durationMinutes: 60,
      assignedEmpId: "",
      notes: "",
    },
  ]);

  // Manage OHA Visits modal + Offline Payment Verification modal
  const [manageVisitsPurchaseId, setManageVisitsPurchaseId] = useState<string | null>(null);
  const manageVisitsPurchase = useMemo(
    () => data.purchases.find((p) => p.id === manageVisitsPurchaseId) || null,
    [data.purchases, manageVisitsPurchaseId]
  );

  const [verifyPayPurchase, setVerifyPayPurchase] = useState<SerializedAdminAddOnsData["purchases"][0] | null>(null);
  const [verifyPayRef, setVerifyPayRef] = useState("");
  const [verifyPayNotes, setVerifyPayNotes] = useState("");

  // Edit Purchase modal
  const [editPurchase, setEditPurchase] = useState<SerializedAdminAddOnsData["purchases"][0] | null>(null);
  const [editAddOnId, setEditAddOnId] = useState("");
  const [editDurationMonths, setEditDurationMonths] = useState<number>(1);
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [editEndOverridden, setEditEndOverridden] = useState(true);
  const [editTotalHours, setEditTotalHours] = useState("");
  const [editStatus, setEditStatus] = useState("ACTIVE");
  const [editNotes, setEditNotes] = useState("");
  const [editAdminRemarks, setEditAdminRemarks] = useState("");
  const [editReason, setEditReason] = useState("");
  const [editConfirmSignificant, setEditConfirmSignificant] = useState(false);
  const [editApproveCommercialVariance, setEditApproveCommercialVariance] = useState(false);
  const [editModalError, setEditModalError] = useState<string | null>(null);

  // Edit Service modal
  const [editingService, setEditingService] = useState<SerializedAdminAddOnsData["addOns"][0] | null>(null);
  const [svcName, setSvcName] = useState("");
  const [svcDesc, setSvcDesc] = useState("");
  const [svcActive, setSvcActive] = useState(true);
  const [svcAllowMultiple, setSvcAllowMultiple] = useState(true);
  const [svcSched, setSvcSched] = useState(true);
  const [svcTaxMode, setSvcTaxMode] = useState<"STANDARD_GST" | "EXEMPT" | "ZERO_RATED">("STANDARD_GST");

  // Edit Option Price modal
  const [editingOption, setEditingOption] = useState<{
    addOnName: string;
    opt: SerializedAdminAddOnsData["addOns"][0]["durationOptions"][0];
  } | null>(null);
  const [optBasePrice, setOptBasePrice] = useState("");
  const [optTaxRate, setOptTaxRate] = useState("");
  const [optActive, setOptActive] = useState(true);
  const [optReason, setOptReason] = useState("");

  // Purchase modals: Adjust Hours / Refund / Schedule Visit / Details
  const [inspectPurchase, setInspectPurchase] = useState<SerializedAdminAddOnsData["purchases"][0] | null>(null);
  const [adjustPurchase, setAdjustPurchase] = useState<SerializedAdminAddOnsData["purchases"][0] | null>(null);
  const [adjustDelta, setAdjustDelta] = useState("1");
  const [adjustReason, setAdjustReason] = useState("");

  const [refundPurchase, setRefundPurchase] = useState<SerializedAdminAddOnsData["purchases"][0] | null>(null);
  const [refundAmt, setRefundAmt] = useState("");
  const [refundReason, setRefundReason] = useState("");

  const [schedulePurchase, setSchedulePurchase] = useState<SerializedAdminAddOnsData["purchases"][0] | null>(null);
  const [schedDate, setSchedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [schedStartTime, setSchedStartTime] = useState("10:00");
  const [schedEndTime, setSchedEndTime] = useState("12:00");
  const [schedEmpId, setSchedEmpId] = useState("");
  const [schedNotes, setSchedNotes] = useState("");

  // Tax Settings Form
  const [gstRegistered, setGstRegistered] = useState(data.taxConfig.gstRegistered);
  const [gstin, setGstin] = useState(data.taxConfig.gstin || "");
  const [gstReviewStatus, setGstReviewStatus] = useState<
    "PENDING_REVIEW" | "VERIFIED_GST_REGISTERED" | "NON_GST_EXEMPT"
  >(data.taxConfig.gstReviewStatus);
  const [gstRate, setGstRate] = useState(String(data.taxConfig.gstRatePercent ?? 18));

  const filteredPurchases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.purchases.filter((p) => {
      if (statusFilter !== "ALL" && p.status !== statusFilter && p.paymentStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.purchaseNumber.toLowerCase().includes(q) ||
        p.memberName.toLowerCase().includes(q) ||
        (p.memberId || "").toLowerCase().includes(q) ||
        p.addOnNameSnapshot.toLowerCase().includes(q) ||
        (p.invoice?.invoiceNumber || p.invoice?.referenceNumber || "").toLowerCase().includes(q)
      );
    });
  }, [data.purchases, searchQuery, statusFilter]);

  const assignableAddOns = useMemo(() => {
    const filtered = data.addOns.filter((a) => {
      const slug = (a.slug || "").toLowerCase().trim();
      const name = (a.name || "").toLowerCase().trim();
      return (
        a.active &&
        (slug === "oha-lite" || slug === "oha" || name === "oha lite" || name === "oha")
      );
    });
    return [...filtered].sort((a, b) => {
      const aLite = (a.slug || "").toLowerCase() === "oha-lite" || /oha\s*lite/i.test(a.name);
      const bLite = (b.slug || "").toLowerCase() === "oha-lite" || /oha\s*lite/i.test(b.name);
      if (aLite && !bLite) return -1;
      if (!aLite && bLite) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [data.addOns]);

  const selectedManualService = useMemo(
    () =>
      assignableAddOns.find((a) => a.id === manualAddOnId) ||
      assignableAddOns[0] ||
      data.addOns.find((a) => a.id === manualAddOnId) ||
      data.addOns[0],
    [assignableAddOns, data.addOns, manualAddOnId]
  );

  useEffect(() => {
    if (
      assignableAddOns.length > 0 &&
      !assignableAddOns.some((a) => a.id === manualAddOnId)
    ) {
      setManualAddOnId(assignableAddOns[0].id);
    }
  }, [assignableAddOns, manualAddOnId]);

  // Auto-calculate manual assignment end date unless admin manually overrode it
  useEffect(() => {
    if (!selectedManualService || manualEndOverridden) return;
    if (selectedManualService.billingModel === "RECURRING_DURATION") {
      if (manualStartDate) {
        setManualEndDate(calculateInclusiveEndDateKey(manualStartDate, manualDuration));
      } else {
        setManualEndDate("");
      }
    } else {
      // Hour-based services do not treat hours as a monthly subscription
      setManualEndDate("");
    }
  }, [selectedManualService, manualStartDate, manualDuration, manualEndOverridden]);

  const manualDateError = useMemo(() => {
    if (!manualStartDate) return "Service Start Date is required.";
    if (
      selectedManualService?.billingModel === "RECURRING_DURATION" &&
      !manualEndDate
    ) {
      return "Service End Date is required for duration-based services.";
    }
    if (manualStartDate && manualEndDate && manualEndDate < manualStartDate) {
      return "Service End Date cannot be earlier than Service Start Date.";
    }
    return null;
  }, [manualStartDate, manualEndDate, selectedManualService]);

  const editSelectedService = useMemo(
    () => data.addOns.find((a) => a.id === editAddOnId) || data.addOns[0],
    [data.addOns, editAddOnId]
  );

  useEffect(() => {
    if (!editPurchase || !editSelectedService || editEndOverridden) return;
    if (editSelectedService.billingModel === "RECURRING_DURATION" && editStartDate) {
      setEditEndDate(calculateInclusiveEndDateKey(editStartDate, editDurationMonths));
    }
  }, [editPurchase, editSelectedService, editStartDate, editDurationMonths, editEndOverridden]);

  const editCommercialEstimate = useMemo(() => {
    if (!editPurchase || !editSelectedService) return null;
    const isCatalogChanged =
      editSelectedService.id !== editPurchase.addOnId ||
      (editSelectedService.billingModel === "RECURRING_DURATION" &&
        editDurationMonths !== (editPurchase.durationMonths ?? null));
    if (!isCatalogChanged) {
      return {
        isCatalogChanged: false,
        estimatedTotal: editPurchase.totalAmount,
        variance: 0,
      };
    }
    const opt =
      editSelectedService.billingModel === "RECURRING_DURATION"
        ? editSelectedService.durationOptions.find((o) => o.durationMonths === editDurationMonths) ||
          editSelectedService.durationOptions[0]
        : editSelectedService.durationOptions[0];
    if (!opt) {
      return {
        isCatalogChanged: true,
        estimatedTotal: editPurchase.totalAmount,
        variance: 0,
      };
    }
    const qty =
      editSelectedService.billingModel === "ADHOC_HOURLY"
        ? Math.max(1, Number(editTotalHours || editPurchase.quantity || 1))
        : 1;
    const unitBase = opt.basePrice;
    const base = Math.round(unitBase * qty * 100) / 100;
    const rate =
      data.taxConfig.gstRegistered && editSelectedService.taxMode === "STANDARD_GST"
        ? opt.taxRate ?? data.taxConfig.gstRatePercent
        : 0;
    const tax = Math.round(((base * rate) / 100) * 100) / 100;
    const estTotal = Math.round((base + tax) * 100) / 100;
    return {
      isCatalogChanged: true,
      estimatedTotal: estTotal,
      variance: Math.round((estTotal - editPurchase.totalAmount) * 100) / 100,
    };
  }, [editPurchase, editSelectedService, editDurationMonths, editTotalHours, data.taxConfig]);

  const editDiffRows = useMemo(() => {
    if (!editPurchase || !editSelectedService) return [];
    const diffs: Array<{ label: string; original: string; proposed: string; significant?: boolean }> = [];
    const origStart = toCalendarDateInputValue(editPurchase.serviceStartDate || editPurchase.activatedAt);
    const origEnd = toCalendarDateInputValue(editPurchase.expiresAt);
    if (editSelectedService.id !== editPurchase.addOnId) {
      diffs.push({
        label: "Service",
        original: editPurchase.addOnNameSnapshot,
        proposed: editSelectedService.name,
        significant: true,
      });
    }
    const nextDur =
      editSelectedService.billingModel === "RECURRING_DURATION" ? editDurationMonths : null;
    if ((editPurchase.durationMonths ?? null) !== nextDur) {
      diffs.push({
        label: "Duration",
        original: editPurchase.durationMonths ? `${editPurchase.durationMonths} Month(s)` : "N/A",
        proposed: nextDur ? `${nextDur} Month(s)` : "N/A",
        significant: true,
      });
    }
    if (origStart !== editStartDate) {
      diffs.push({
        label: "Start Date",
        original: origStart ? formatCalendarDate(origStart) : "Unset",
        proposed: editStartDate ? formatCalendarDate(editStartDate) : "Unset",
        significant: true,
      });
    }
    if (origEnd !== editEndDate) {
      diffs.push({
        label: "End Date",
        original: origEnd ? formatCalendarDate(origEnd) : "Unset",
        proposed: editEndDate ? formatCalendarDate(editEndDate) : "Unset",
        significant: true,
      });
    }
    const isHourly =
      editSelectedService.billingModel === "HOUR_PACKAGE" ||
      editSelectedService.billingModel === "ADHOC_HOURLY";
    const proposedHours = isHourly
      ? editTotalHours !== ""
        ? Number(editTotalHours)
        : null
      : editPurchase.totalHoursPurchased !== null &&
          editSelectedService.billingModel === "RECURRING_DURATION" &&
          (editSelectedService.id !== editPurchase.addOnId || nextDur !== editPurchase.durationMonths)
        ? (nextDur || 1) * ((editSelectedService.slug || "").toLowerCase() === "oha-lite" ? 5 : 10)
        : editPurchase.totalHoursPurchased;
    if ((editPurchase.totalHoursPurchased ?? null) !== (proposedHours ?? null)) {
      diffs.push({
        label: "Purchased Hours",
        original:
          editPurchase.totalHoursPurchased !== null
            ? `${editPurchase.totalHoursPurchased} hrs`
            : "N/A",
        proposed: proposedHours !== null ? `${proposedHours} hrs` : "N/A",
        significant: true,
      });
    }
    if (editStatus !== editPurchase.status) {
      diffs.push({
        label: "Status",
        original: editPurchase.status,
        proposed: editStatus,
        significant: true,
      });
    }
    if ((editNotes || "") !== (editPurchase.notes || "")) {
      diffs.push({
        label: "Service Notes",
        original: editPurchase.notes || "—",
        proposed: editNotes || "—",
      });
    }
    if ((editAdminRemarks || "") !== (editPurchase.adminRemarks || "")) {
      diffs.push({
        label: "Admin Remarks",
        original: editPurchase.adminRemarks || "—",
        proposed: editAdminRemarks || "—",
      });
    }
    return diffs;
  }, [
    editPurchase,
    editSelectedService,
    editDurationMonths,
    editStartDate,
    editEndDate,
    editTotalHours,
    editStatus,
    editNotes,
    editAdminRemarks,
  ]);

  function openEditPurchaseModal(p: SerializedAdminAddOnsData["purchases"][0]) {
    const startVal = toCalendarDateInputValue(p.serviceStartDate || p.activatedAt || p.purchasedAt);
    const endVal = toCalendarDateInputValue(p.expiresAt);
    setEditPurchase(p);
    setEditAddOnId(p.addOnId);
    setEditDurationMonths(p.durationMonths || 1);
    setEditStartDate(startVal);
    setEditEndDate(endVal);
    setEditEndOverridden(true);
    setEditTotalHours(p.totalHoursPurchased !== null ? String(p.totalHoursPurchased) : "");
    setEditStatus(p.status);
    setEditNotes(p.notes || "");
    setEditAdminRemarks(p.adminRemarks || "");
    setEditReason("");
    setEditConfirmSignificant(false);
    setEditApproveCommercialVariance(false);
    setEditModalError(null);
  }

  const manualQuotePreview = useMemo(() => {
    if (!selectedManualService) return null;
    if (selectedManualService.billingModel === "RECURRING_DURATION") {
      const opt =
        selectedManualService.durationOptions.find((o) => o.durationMonths === manualDuration) ||
        selectedManualService.durationOptions[0];
      if (!opt) return null;
      return {
        base: opt.basePrice,
        tax: 0,
        total: opt.totalPrice,
      };
    }
    const qty = Math.max(1, Number(manualQuantity || 1));
    const opt = selectedManualService.durationOptions[0];
    const unitBase = opt ? opt.basePrice : selectedManualService.price;
    const base = Math.round(unitBase * qty * 100) / 100;
    const taxRate =
      data.taxConfig.gstRegistered && selectedManualService.taxMode === "STANDARD_GST"
        ? opt?.taxRate ?? data.taxConfig.gstRatePercent
        : 0;
    const tax = Math.round(((base * taxRate) / 100) * 100) / 100;
    return { base, tax, total: Math.round((base + tax) * 100) / 100 };
  }, [selectedManualService, manualDuration, manualQuantity, data.taxConfig]);

  async function handleMemberSearch() {
    setBusy(true);
    try {
      const res = await adminSearchMembersForAddOnAction(memberSearch);
      if (res.success) setMemberResults(res.members);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateManualPurchase(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMember || !selectedManualService) {
      setFeedback({ type: "error", text: "Please select both a member and an add-on service." });
      return;
    }
    if (manualDateError) {
      setFeedback({ type: "error", text: manualDateError });
      return;
    }
    const configuredInitialSlots = manualScheduleSlots
      .filter((s) => Boolean(s.weekday.trim()))
      .map((s) => ({
        frequency: s.frequency,
        fortnightPattern: s.frequency === "FORTNIGHTLY" ? s.fortnightPattern : null,
        weekday: s.weekday,
        visitTime: s.visitTime,
        durationMinutes: Number(s.durationMinutes) || 60,
        assignedEmpId: s.assignedEmpId || null,
        notes: s.notes || null,
      }));
    setBusy(true);
    setFeedback(null);
    try {
      const res = await adminCreateManualAddOnPurchaseAction({
        userId: selectedMember.userId,
        addOnIdOrSlug: selectedManualService.id,
        durationMonths:
          selectedManualService.billingModel === "RECURRING_DURATION" ? manualDuration : null,
        quantity: selectedManualService.billingModel === "ADHOC_HOURLY" ? manualQuantity : 1,
        serviceStartDate: manualStartDate,
        expiresAt: manualEndDate || null,
        notes: manualNotes || null,
        adminRemarks: manualAdminRemarks || null,
        markVerifiedOffline: manualMarkPaid,
        paymentReference: manualPayRef || null,
        initialScheduleSlots:
          manualMarkPaid && configuredInitialSlots.length > 0
            ? configuredInitialSlots
            : null,
      });
      if (!res.success) {
        setFeedback({ type: "error", text: (res as any).error || "Failed to assign add-on." });
      } else {
        setShowManualModal(false);
        setSelectedMember(null);
        setManualStartDate(getTodayIstKey());
        setManualEndOverridden(false);
        setManualNotes("");
        setManualAdminRemarks("");
        setManualMarkPaid(false);
        setManualPayRef("");
        setManualScheduleSlots([
          {
            frequency: "WEEKLY",
            fortnightPattern: "WEEK_1_3",
            weekday: "",
            visitTime: "09:00",
            durationMinutes: 60,
            assignedEmpId: "",
            notes: "",
          },
        ]);
        setFeedback({
          type: "success",
          text:
            manualMarkPaid && configuredInitialSlots.length > 0
              ? "Add-on purchase assigned, verified, and recurring OHA care visits scheduled."
              : "Add-on purchase created with service validity dates.",
        });
        router.refresh();
      }
    } catch (err: any) {
      setFeedback({ type: "error", text: err?.message || "Failed to assign add-on." });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEditPurchase(e: React.FormEvent) {
    e.preventDefault();
    if (!editPurchase || !editSelectedService) return;
    setEditModalError(null);

    if (editReason.trim().length < 3) {
      setEditModalError("Please provide a modification reason (at least 3 characters).");
      return;
    }
    if (editStartDate && editEndDate && editEndDate < editStartDate) {
      setEditModalError("Service end date cannot be earlier than service start date.");
      return;
    }
    const hasSignificant = editDiffRows.some((d) => d.significant);
    if (hasSignificant && !editConfirmSignificant) {
      setEditModalError("Please confirm the proposed changes before saving.");
      return;
    }
    const hasCommercialVariance =
      editCommercialEstimate && Math.abs(editCommercialEstimate.variance) > 0.01;
    if (hasCommercialVariance && !editApproveCommercialVariance) {
      setEditModalError(
        "Please acknowledge that historical payments & invoices remain immutable before saving this operational change."
      );
      return;
    }

    setBusy(true);
    try {
      const isHourly =
        editSelectedService.billingModel === "HOUR_PACKAGE" ||
        editSelectedService.billingModel === "ADHOC_HOURLY";
      const res = await adminEditAddOnPurchaseAction({
        purchaseId: editPurchase.id,
        addOnId: editSelectedService.id,
        durationMonths:
          editSelectedService.billingModel === "RECURRING_DURATION" ? editDurationMonths : null,
        serviceStartDate: editStartDate || null,
        expiresAt: editEndDate || null,
        totalHoursPurchased: isHourly && editTotalHours !== "" ? Number(editTotalHours) : undefined,
        status: editStatus,
        notes: editNotes,
        adminRemarks: editAdminRemarks,
        reason: editReason.trim(),
        confirmSignificantChanges: editConfirmSignificant,
        financialAdjustmentApproved: editApproveCommercialVariance,
      });

      if (!res.success) {
        setEditModalError((res as any).error || "Failed to update purchase.");
      } else {
        setEditPurchase(null);
        setFeedback({
          type: "success",
          text: `Purchase ${editPurchase.purchaseNumber} updated & audit logged.`,
        });
        router.refresh();
      }
    } catch (err: any) {
      setEditModalError(err?.message || "Unexpected error saving changes.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveService(e: React.FormEvent) {
    e.preventDefault();
    if (!editingService) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await adminUpdateAddOnServiceAction({
        addOnId: editingService.id,
        name: svcName,
        description: svcDesc,
        active: svcActive,
        allowMultipleActive: svcAllowMultiple,
        requiresScheduling: svcSched,
        taxMode: svcTaxMode,
      });
      if (!res.success) {
        setFeedback({ type: "error", text: (res as any).error || "Failed to update service." });
      } else {
        setEditingService(null);
        setFeedback({ type: "success", text: "Service configuration saved & audit logged." });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveOptionPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOption) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await adminUpdateAddOnOptionPricingAction({
        optionId: editingOption.opt.id,
        baseAmount: Number(optBasePrice),
        taxRate: Number(optTaxRate),
        active: optActive,
        reason: optReason,
      });
      if (!res.success) {
        setFeedback({ type: "error", text: (res as any).error || "Failed to update pricing." });
      } else {
        setEditingOption(null);
        setFeedback({
          type: "success",
          text: "Pricing updated & audit logged. Existing member purchases keep their historical pricing.",
        });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTaxConfig(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await adminUpdateCompanyTaxConfigAction({
        gstRegistered,
        gstin: gstRegistered ? gstin : null,
        gstReviewStatus: gstRegistered ? "VERIFIED_GST_REGISTERED" : gstReviewStatus,
        gstRatePercent: Number(gstRate),
      });
      if (!res.success) {
        setFeedback({ type: "error", text: (res as any).error || "Failed to save tax configuration." });
      } else {
        setFeedback({ type: "success", text: "Company tax configuration updated & audit logged." });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAdjustHours(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustPurchase) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await adminAdjustAddOnHoursAction({
        purchaseId: adjustPurchase.id,
        hoursDelta: Number(adjustDelta),
        reason: adjustReason,
      });
      if (!res.success) {
        setFeedback({ type: "error", text: (res as any).error || "Failed to adjust hours." });
      } else {
        setAdjustPurchase(null);
        setAdjustReason("");
        setFeedback({ type: "success", text: "Hour balance adjusted & logged." });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!refundPurchase) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await adminRefundAddOnPurchaseAction({
        purchaseId: refundPurchase.id,
        reason: refundReason,
        refundAmount: refundAmt ? Number(refundAmt) : undefined,
      });
      if (!res.success) {
        setFeedback({ type: "error", text: (res as any).error || "Failed to process refund." });
      } else {
        setRefundPurchase(null);
        setRefundReason("");
        setFeedback({ type: "success", text: "Refund processed and recorded." });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleScheduleVisit(e: React.FormEvent) {
    e.preventDefault();
    if (!schedulePurchase) return;
    setBusy(true);
    setFeedback(null);
    try {
      const startIso = new Date(`${schedDate}T${schedStartTime}:00+05:30`).toISOString();
      const endIso = new Date(`${schedDate}T${schedEndTime}:00+05:30`).toISOString();
      const res = await adminScheduleAddOnVisitAction({
        purchaseId: schedulePurchase.id,
        scheduledStartIso: startIso,
        scheduledEndIso: endIso,
        assignedEmpId: schedEmpId || null,
        operationalNotes: schedNotes || null,
      });
      if (!res.success) {
        setFeedback({ type: "error", text: (res as any).error || "Failed to schedule visit." });
      } else {
        setSchedulePurchase(null);
        setSchedNotes("");
        setFeedback({
          type: "success",
          text: "Care visit scheduled. Service hours will deduct automatically upon verified completion.",
        });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Add-On Services & OHA Management</h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage OHA Lite, OHA, OHA 10 Hours & Adhoc OHA catalogue, member purchases, hour balances, GST status, and reports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          {permissions.canCreateManual && (
            <button
              type="button"
              onClick={() => {
                setShowManualModal(true);
                handleMemberSearch();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 shadow-sm"
            >
              <UserPlus className="h-4 w-4" />
              + Assign Add-On to Member
            </button>
          )}
        </div>
      </div>

      {/* Legal Tax Compliance Banner */}
      {(!data.taxConfig.gstRegistered || data.taxConfig.gstReviewStatus === "PENDING_REVIEW") && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 space-y-1">
              <p className="font-bold text-sm">
                Tax Configuration Flagged for Authorised Review ({data.taxConfig.gstReviewStatus.replaceAll("_", " ")})
              </p>
              <p>{data.taxConfig.legalNotice}</p>
            </div>
          </div>
          {permissions.canManagePlan && (
            <button
              type="button"
              onClick={() => setActiveTab("tax")}
              className="shrink-0 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              Review Tax Settings
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline ml-4">
            Dismiss
          </button>
        </div>
      )}

      {/* Quick KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 font-medium">Paid Add-On Revenue</p>
          <p className="text-xl font-bold text-slate-900 mt-1">{formatINR(data.report.totalPaidRevenue)}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{data.report.paidCount} verified order(s)</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 font-medium">Active Add-Ons</p>
          <p className="text-xl font-bold text-emerald-700 mt-1">{data.report.activeCount}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{data.report.activeMemberCount} unique member(s)</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 font-medium">Pending Payments</p>
          <p className="text-xl font-bold text-amber-700 mt-1">{data.report.pendingPaymentCount}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{formatINR(data.report.totalPendingAmount)}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 font-medium">OHA Hours Remaining</p>
          <p className="text-xl font-bold text-slate-900 mt-1">
            {data.report.totalHoursRemaining} / {data.report.totalHoursPurchased} hrs
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">{data.report.totalHoursConsumed} hrs completed</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 font-medium">Tax / GST Status</p>
          <p className="text-sm font-bold text-slate-900 mt-1.5 flex items-center gap-1.5">
            {data.taxConfig.gstRegistered ? (
              <>
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Registered ({data.taxConfig.gstin})
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 text-amber-600" /> Not Registered (₹0 GST)
              </>
            )}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Tax collected: {formatINR(data.report.totalPaidTax)}</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { key: "purchases", label: `Purchases & Operations (${data.purchases.length})`, icon: Layers },
          { key: "catalog", label: `Catalogue & Pricing (${data.addOns.length})`, icon: PackagePlus },
          { key: "tax", label: "Tax & GST Config", icon: Settings },
          { key: "reports", label: "Reports & Visits", icon: BarChart3 },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key as any)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PURCHASES & OPERATIONS */}
      {activeTab === "purchases" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Member Name, Member ID, Purchase #, or Add-On..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["ALL", "ACTIVE", "PENDING_PAYMENT", "EXPIRED", "DEPLETED", "REFUNDED"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium border ${
                    statusFilter === st
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {st.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">Purchase #</th>
                  <th className="px-4 py-3 text-left">Member</th>
                  <th className="px-4 py-3 text-left">Care Visit Schedule</th>
                  <th className="px-4 py-3 text-left">Service / Plan</th>
                  <th className="px-4 py-3 text-left">Validity / Hours</th>
                  <th className="px-4 py-3 text-right">Amount Breakdown</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPurchases.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No matching add-on purchases found.
                    </td>
                  </tr>
                ) : (
                  filteredPurchases.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <div className="font-mono text-xs font-semibold text-slate-900">{p.purchaseNumber}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{formatDate(p.purchasedAt)}</div>
                        <div className="text-[10px] text-slate-400 uppercase">{p.source}</div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-semibold text-slate-900">{p.memberName}</div>
                        <div className="text-xs font-mono text-slate-500">{p.memberId || "Pending ID"}</div>
                      </td>
                      <td className="px-4 py-3 align-top text-xs min-w-[165px]">
                        {p.billingModel === "RECURRING_DURATION" ? (
                          <div className="space-y-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                p.scheduleSummary.slotCount > 0
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : p.paymentStatus !== "PAID"
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {p.scheduleSummary.slotCount > 0
                                ? p.scheduleSummary.statusLabel
                                : p.paymentStatus !== "PAID"
                                  ? "Awaiting Payment"
                                  : "Not Scheduled"}
                            </span>
                            {p.visitSchedules
                              .filter((vs) => vs.isActive && vs.frequency === "FORTNIGHTLY" && vs.fortnightPattern)
                              .slice(0, 1)
                              .map((vs) => (
                                <div key={vs.id} className="text-[11px] text-amber-800 font-medium">
                                  {FORTNIGHTLY_PATTERN_LABELS[vs.fortnightPattern || "WEEK_1_3"]}
                                </div>
                              ))}
                            {p.scheduleSummary.primaryCaregiverName && (
                              <div className="text-[11px] text-slate-600 truncate max-w-[180px]">
                                Staff: {p.scheduleSummary.primaryCaregiverName}
                              </div>
                            )}
                            {p.scheduleSummary.upcomingCount > 0 && (
                              <div className="text-[11px] text-slate-500">
                                {p.scheduleSummary.upcomingCount} upcoming visit
                                {p.scheduleSummary.upcomingCount === 1 ? "" : "s"}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500">
                            {p.scheduleSummary.upcomingCount > 0
                              ? `${p.scheduleSummary.upcomingCount} scheduled visit${
                                  p.scheduleSummary.upcomingCount === 1 ? "" : "s"
                                }`
                              : "On-demand / Ad-hoc"}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-slate-900">{p.addOnNameSnapshot}</div>
                        <div className="text-xs text-slate-500">
                          {p.billingModel === "RECURRING_DURATION"
                            ? `${p.durationMonths || 1} Month(s)`
                            : p.billingModel === "HOUR_PACKAGE"
                            ? "10 Hours Package"
                            : `${p.quantity} Hr(s) Adhoc`}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top text-xs min-w-[190px]">
                        {p.billingModel === "RECURRING_DURATION" ? (
                          <div className="space-y-0.5">
                            {(p.serviceStartDate || p.activatedAt) && (
                              <div className="text-slate-600">
                                Start: {formatDate(p.serviceStartDate || p.activatedAt)}
                              </div>
                            )}
                            <div className="font-medium text-slate-800">
                              End: {formatDate(p.expiresAt)}
                            </div>
                            {p.monthlyMonitor && p.monthlyMonitor.isOhaSeries ? (
                              <div className="mt-1 pt-1 border-t border-slate-100 space-y-0.5 text-[11px]">
                                <div className="font-semibold text-[#091329]">
                                  {p.monthlyMonitor.monthlyEntitledHours}h/mo · Left:{" "}
                                  <span className="text-emerald-700">
                                    {p.monthlyMonitor.remainingAvailableInPeriod}h
                                  </span>
                                </div>
                                <div className="text-slate-500">
                                  Done: {p.monthlyMonitor.completedHoursInPeriod}h · Planned:{" "}
                                  {p.monthlyMonitor.upcomingScheduledHoursInPeriod}h
                                </div>
                                {p.monthlyMonitor.packageTotalHours > p.monthlyMonitor.monthlyEntitledHours && (
                                  <div className="text-slate-400">
                                    Total: {p.monthlyMonitor.packageRemainingHours}/
                                    {p.monthlyMonitor.packageTotalHours}h left
                                  </div>
                                )}
                              </div>
                            ) : (
                              p.totalHoursPurchased !== null && (
                                <div className="text-[11px] text-emerald-700 font-semibold">
                                  {p.hoursRemaining ?? 0} / {p.totalHoursPurchased} hrs left
                                </div>
                              )
                            )}
                          </div>
                        ) : p.totalHoursPurchased !== null ? (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-slate-900">
                              {p.hoursRemaining ?? 0} / {p.totalHoursPurchased} hrs left
                            </div>
                            <div className="text-slate-400">Used: {p.hoursUsed} hrs</div>
                            {(p.serviceStartDate || p.expiresAt) && (
                              <div className="text-[11px] text-slate-500">
                                {p.serviceStartDate ? `From ${formatDate(p.serviceStartDate)}` : ""}
                                {p.expiresAt ? `${p.serviceStartDate ? " · " : ""}Until ${formatDate(p.expiresAt)}` : ""}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span>—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-right text-xs">
                        <div className="font-bold text-slate-900">{formatINR(p.totalAmount)}</div>
                        <div className="text-slate-500">
                          Base {formatINR(p.baseAmount)}
                          {p.taxAmount > 0 ? ` + Tax ${formatINR(p.taxAmount)}` : ""}
                        </div>
                        <div className="text-[10px] text-slate-400">{p.taxTreatmentSnapshot}</div>
                      </td>
                      <td className="px-4 py-3 align-top space-y-1">
                        <span className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded-full border ${statusPill(p.status)}`}>
                          {p.status}
                        </span>
                        <div>
                          <span className={`inline-block px-2 py-0.5 text-[10px] font-medium rounded-full border ${statusPill(p.paymentStatus)}`}>
                            {p.paymentStatus}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectPurchase(p)}
                            className="px-2 py-1 text-xs rounded border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            Logs
                          </button>
                          {permissions.canEditPurchase &&
                            p.status !== "REFUNDED" &&
                            p.paymentStatus !== "REFUNDED" && (
                              <button
                                type="button"
                                onClick={() => openEditPurchaseModal(p)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 font-medium cursor-pointer"
                              >
                                <Edit3 className="h-3 w-3" /> Edit
                              </button>
                            )}
                          {p.invoice && (
                            <a
                              href={`/api/invoices/${p.invoice.id}/download`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                            >
                              <Download className="h-3 w-3" /> PDF
                            </a>
                          )}
                          {permissions.canVerifyPayment &&
                            p.paymentStatus !== "PAID" &&
                            p.status !== "REFUNDED" &&
                            p.status !== "CANCELLED" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setVerifyPayPurchase(p);
                                  setVerifyPayRef("");
                                  setVerifyPayNotes("");
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 font-semibold cursor-pointer"
                              >
                                <ShieldCheck className="h-3 w-3" /> Verify Payment
                              </button>
                            )}
                          {permissions.canScheduleVisit &&
                            p.status === "ACTIVE" &&
                            p.paymentStatus === "PAID" &&
                            (p.billingModel === "RECURRING_DURATION" ? (
                              <button
                                type="button"
                                onClick={() => setManageVisitsPurchaseId(p.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-[#091329] text-[#F5D07B] hover:bg-[#162850] font-semibold cursor-pointer"
                              >
                                <CalendarClock className="h-3 w-3" /> Manage Visits
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setSchedulePurchase(p)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 cursor-pointer"
                              >
                                <CalendarPlus className="h-3 w-3" /> Schedule
                              </button>
                            ))}
                          {permissions.canManagePlan && p.totalHoursPurchased !== null && p.paymentStatus === "PAID" && (
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustPurchase(p);
                                setAdjustDelta("1");
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              <SlidersHorizontal className="h-3 w-3" /> Hours
                            </button>
                          )}
                          {permissions.canVerifyPayment && p.paymentStatus === "PAID" && p.status !== "REFUNDED" && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefundPurchase(p);
                                setRefundAmt(String(p.totalAmount));
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" /> Refund
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: CATALOGUE & PRICING */}
      {activeTab === "catalog" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {data.addOns.map((svc) => (
            <div key={svc.id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-slate-900 text-base">{svc.name}</h3>
                    <span className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border ${svc.active ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200"}`}>
                      {svc.active ? "ENABLED" : "DISABLED"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{svc.description || "No description configured."}</p>
                  <div className="flex flex-wrap gap-2 mt-2 text-[11px] text-slate-500">
                    <span className="bg-slate-100 px-2 py-0.5 rounded">Model: {svc.billingModel}</span>
                    <span className="bg-slate-100 px-2 py-0.5 rounded">Tax: {svc.taxMode}</span>
                    <span className="bg-slate-100 px-2 py-0.5 rounded">
                      Scheduling: {svc.requiresScheduling ? "Required" : "Optional"}
                    </span>
                  </div>
                </div>
                {permissions.canManagePlan && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingService(svc);
                      setSvcName(svc.name);
                      setSvcDesc(svc.description || "");
                      setSvcActive(svc.active);
                      setSvcAllowMultiple(svc.allowMultipleActive);
                      setSvcSched(svc.requiresScheduling);
                      setSvcTaxMode((svc.taxMode as any) || "STANDARD_GST");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                )}
              </div>

              <div className="overflow-x-auto border border-slate-100 rounded-lg">
                <table className="min-w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Option</th>
                      <th className="px-3 py-2 text-right">Base</th>
                      <th className="px-3 py-2 text-right">Tax %</th>
                      <th className="px-3 py-2 text-right">Sheet Total</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {svc.durationOptions.map((opt) => (
                      <tr key={opt.id}>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {opt.label}
                          {!opt.isActive && <span className="ml-1.5 text-[10px] text-rose-600">(Inactive)</span>}
                        </td>
                        <td className="px-3 py-2 text-right">{formatINR(opt.basePrice)}</td>
                        <td className="px-3 py-2 text-right">{opt.taxRate}%</td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">{formatINR(opt.totalPrice)}</td>
                        <td className="px-3 py-2 text-right">
                          {permissions.canManagePlan && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingOption({ addOnName: svc.name, opt });
                                setOptBasePrice(String(opt.basePrice));
                                setOptTaxRate(String(opt.taxRate));
                                setOptActive(opt.isActive);
                                setOptReason("");
                              }}
                              className="text-blue-600 hover:underline font-medium"
                            >
                              Modify Price
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: TAX & GST CONFIG */}
      {activeTab === "tax" && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 max-w-2xl space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Tax & GST Compliance Configuration</h2>
            <p className="text-xs text-slate-500 mt-1">
              GST Tax Invoices and 18% GST collection are only enabled when Sunshine Eldercare holds a verified, active 15-character GSTIN. Never enter an unverified or placeholder GSTIN.
            </p>
          </div>

          <form onSubmit={handleSaveTaxConfig} className="space-y-4">
            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                checked={gstRegistered}
                onChange={(e) => setGstRegistered(e.target.checked)}
                disabled={!permissions.canManagePlan}
                className="h-4 w-4 rounded border-slate-300"
              />
              Sunshine Eldercare is GST Registered
            </label>

            {gstRegistered && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Registered 15-Character GSTIN *
                </label>
                <input
                  type="text"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="e.g. 19AAAAA0000A1Z5"
                  maxLength={15}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {!gstRegistered && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Compliance Status</label>
                  <select
                    value={gstReviewStatus}
                    onChange={(e) => setGstReviewStatus(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="PENDING_REVIEW">PENDING_REVIEW (Flagged for Review)</option>
                    <option value="NON_GST_EXEMPT">NON_GST_EXEMPT (Verified Non-GST)</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Default GST Rate (%)</label>
                <input
                  type="number"
                  step="0.01"
                  value={gstRate}
                  onChange={(e) => setGstRate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {permissions.canManagePlan && (
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy ? "Saving..." : "Save Tax Configuration"}
              </button>
            )}
          </form>
        </div>
      )}

      {/* TAB 4: REPORTS & VISITS */}
      {activeTab === "reports" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="font-bold text-slate-900 mb-3 text-sm">Sales by Add-On Service (Verified Paid)</h3>
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Service</th>
                    <th className="px-3 py-2 text-right">Orders</th>
                    <th className="px-3 py-2 text-right">Base</th>
                    <th className="px-3 py-2 text-right">Tax</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.report.salesByService.length === 0 ? (
                    <tr><td colSpan={5} className="px-3 py-4 text-center text-slate-400">No verified sales yet.</td></tr>
                  ) : (
                    data.report.salesByService.map((row) => (
                      <tr key={row.name}>
                        <td className="px-3 py-2 font-medium">{row.name}</td>
                        <td className="px-3 py-2 text-right">{row.count}</td>
                        <td className="px-3 py-2 text-right">{formatINR(row.base)}</td>
                        <td className="px-3 py-2 text-right">{formatINR(row.tax)}</td>
                        <td className="px-3 py-2 text-right font-semibold">{formatINR(row.total)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="font-bold text-slate-900 mb-3 text-sm">Sales by Duration / Package</h3>
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Package</th>
                    <th className="px-3 py-2 text-right">Orders</th>
                    <th className="px-3 py-2 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.report.salesByDuration.length === 0 ? (
                    <tr><td colSpan={3} className="px-3 py-4 text-center text-slate-400">No verified sales yet.</td></tr>
                  ) : (
                    data.report.salesByDuration.map((row) => (
                      <tr key={row.label}>
                        <td className="px-3 py-2 font-medium">{row.label}</td>
                        <td className="px-3 py-2 text-right">{row.count}</td>
                        <td className="px-3 py-2 text-right font-semibold">{formatINR(row.total)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="text-slate-500 block">Expired</span>
                  <span className="font-bold text-slate-900">{data.report.expiredCount}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Depleted</span>
                  <span className="font-bold text-slate-900">{data.report.depletedCount}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Refunded</span>
                  <span className="font-bold text-rose-700">{data.report.refundedCount} ({formatINR(data.report.totalRefundedAmount)})</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="font-bold text-slate-900 mb-3 text-sm">Scheduled & Completed Add-On Service Visits</h3>
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Purchase #</th>
                    <th className="px-3 py-2 text-left">Service</th>
                    <th className="px-3 py-2 text-left">Member / Elder</th>
                    <th className="px-3 py-2 text-left">Assigned Staff</th>
                    <th className="px-3 py-2 text-left">Window</th>
                    <th className="px-3 py-2 text-right">Approved Hrs</th>
                    <th className="px-3 py-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.addOnVisits.length === 0 ? (
                    <tr><td colSpan={7} className="px-3 py-5 text-center text-slate-400">No add-on service visits scheduled yet.</td></tr>
                  ) : (
                    data.addOnVisits.map((v) => (
                      <tr key={v.id}>
                        <td className="px-3 py-2 font-mono">{v.purchaseNumber || "—"}</td>
                        <td className="px-3 py-2 font-medium">{v.addOnName || "Add-On Visit"}</td>
                        <td className="px-3 py-2">{v.memberElderName}</td>
                        <td className="px-3 py-2">{v.employeeName || "Unassigned"}</td>
                        <td className="px-3 py-2">{formatDate(v.scheduledStart)}</td>
                        <td className="px-3 py-2 text-right">{v.approvedServiceHours ?? "—"}</td>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${statusPill(v.status)}`}>
                            {v.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ASSIGN MANUAL ADD-ON */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="font-bold text-lg text-[#091329]">Assign Add-On Service to Member</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Configure OHA or OHA Lite plan, validity dates, payment verification, and optional Care Visit schedule.
                </p>
              </div>
              <button type="button" onClick={() => setShowManualModal(false)} className="text-slate-400 hover:text-slate-600 text-sm cursor-pointer">Close</button>
            </div>

            {/* Step 1: Member Selection */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-[#091329]">
                Step 1 — Select Member
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search Member ID, Name, Email, or Mobile..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                />
                <button
                  type="button"
                  onClick={handleMemberSearch}
                  className="rounded-lg bg-[#091329] text-white px-3.5 py-2 text-xs font-semibold hover:bg-[#162850] cursor-pointer"
                >
                  Search
                </button>
              </div>

              {selectedMember && (
                <div className="p-2.5 rounded-lg bg-white border border-emerald-200 text-xs flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-slate-900">{selectedMember.fullName}</span>
                    <span className="ml-2 font-mono text-indigo-700">{selectedMember.memberId}</span>
                  </div>
                  <span className="text-emerald-700 font-semibold">
                    {selectedMember.subscription?.planName || "Active Member"}
                  </span>
                </div>
              )}

              {memberResults.length > 0 && (
                <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y bg-white">
                  {memberResults.map((m) => (
                    <button
                      key={m.userId}
                      type="button"
                      onClick={() => setSelectedMember(m)}
                      className={`w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex justify-between items-center cursor-pointer ${
                        selectedMember?.userId === m.userId ? "bg-blue-50" : ""
                      }`}
                    >
                      <div>
                        <span className="font-semibold text-slate-900">{m.fullName}</span>
                        <span className="ml-2 font-mono text-slate-500">{m.memberId}</span>
                      </div>
                      <span className="text-slate-400">{m.subscription?.planName || "No active plan"}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleCreateManualPurchase} className="space-y-4">
              {/* Step 2: Service, Duration & Monthly Hours */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-[#091329]">
                  Step 2 — Select Service, Duration & Service Dates
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Add-On Service *</label>
                  <select
                    value={selectedManualService?.id || manualAddOnId}
                    onChange={(e) => {
                      setManualAddOnId(e.target.value);
                      setManualEndOverridden(false);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {assignableAddOns.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  {selectedManualService && (
                    <p className="text-[11px] text-[#7A5D28] font-medium mt-1">
                      Included allocation:{" "}
                      {(selectedManualService.slug || "").toLowerCase() === "oha-lite" ||
                      /oha\s*lite/i.test(selectedManualService.name)
                        ? "5 dedicated service hours per month"
                        : "10 dedicated service hours per month"}{" "}
                      ({manualDuration * ((selectedManualService.slug || "").toLowerCase() === "oha-lite" || /oha\s*lite/i.test(selectedManualService.name) ? 5 : 10)} total hours across {manualDuration} month{manualDuration > 1 ? "s" : ""}).
                    </p>
                  )}
                </div>

                {selectedManualService?.billingModel === "RECURRING_DURATION" && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Duration *</label>
                    <select
                      value={manualDuration}
                      onChange={(e) => {
                        setManualDuration(Number(e.target.value));
                        setManualEndOverridden(false);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {selectedManualService.durationOptions.filter((o) => o.isActive).map((o) => (
                        <option key={o.id} value={o.durationMonths || 1}>
                          {o.label} — {formatINR(o.totalPrice)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

              {/* Service Validity Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Service Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={manualStartDate}
                    onChange={(e) => setManualStartDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Service End Date{" "}
                      {selectedManualService?.billingModel === "RECURRING_DURATION" ? "*" : "(Optional)"}
                    </label>
                    {manualEndOverridden &&
                      selectedManualService?.billingModel === "RECURRING_DURATION" && (
                        <button
                          type="button"
                          onClick={() => {
                            setManualEndOverridden(false);
                            setManualEndDate(
                              calculateInclusiveEndDateKey(manualStartDate, manualDuration)
                            );
                          }}
                          className="text-[11px] text-blue-700 hover:underline font-medium"
                        >
                          Reset Auto-Calc
                        </button>
                      )}
                  </div>
                  <input
                    type="date"
                    required={selectedManualService?.billingModel === "RECURRING_DURATION"}
                    min={manualStartDate || undefined}
                    value={manualEndDate}
                    onChange={(e) => {
                      setManualEndOverridden(true);
                      setManualEndDate(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  {selectedManualService?.billingModel !== "RECURRING_DURATION" && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      Leave blank for no fixed expiry; purchased hours stay tracked independently.
                    </p>
                  )}
                </div>
              </div>

              {manualDateError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                  {manualDateError}
                </div>
              )}

              {!manualDateError && manualStartDate && (
                <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 px-3 py-2 text-xs text-emerald-900">
                  <strong>Service Validity Preview:</strong>{" "}
                  {formatCalendarDate(manualStartDate)}
                  {manualEndDate
                    ? ` – ${formatCalendarDate(manualEndDate)} (inclusive)`
                    : " (No fixed end date — hour balance tracked independently)"}
                  {selectedManualService?.billingModel === "RECURRING_DURATION" &&
                    manualEndOverridden && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                        Custom Override
                      </span>
                    )}
                </div>
              )}

              {manualQuotePreview && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                  <div className="flex justify-between"><span>Base Amount:</span><span>{formatINR(manualQuotePreview.base)}</span></div>
                  <div className="flex justify-between">
                    <span>Applicable GST ({data.taxConfig.gstRegistered ? `${data.taxConfig.gstRatePercent}%` : "Not GST Registered"}):</span>
                    <span>{formatINR(manualQuotePreview.tax)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 pt-1 border-t">
                    <span>Total Payable:</span><span>{formatINR(manualQuotePreview.total)}</span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Administrative Remarks</label>
                <input
                  type="text"
                  value={manualAdminRemarks}
                  onChange={(e) => setManualAdminRemarks(e.target.value)}
                  placeholder="Optional internal audit/operations note..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              </div>

              {/* Step 3: Payment Verification & Preferred Care Visit Schedule */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[#091329]">
                  Step 3 — Payment Verification & Preferred Care Visit Schedule
                </div>

                {permissions.canVerifyPayment ? (
                  <div className="space-y-2 pb-3 border-b border-slate-200">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={manualMarkPaid}
                        onChange={(e) => setManualMarkPaid(e.target.checked)}
                      />
                      Verify offline payment & activate immediately
                    </label>
                    {manualMarkPaid && (
                      <input
                        type="text"
                        value={manualPayRef}
                        onChange={(e) => setManualPayRef(e.target.value)}
                        required
                        placeholder="UTR / Bank Reference Number *"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      />
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 pb-2 border-b border-slate-200">
                    Purchase will be saved as Pending Payment until verified by Finance/Admin.
                  </p>
                )}

                {/* Preferred Care Visit Schedule (EXACT pattern matching /admin/members/new) */}
                <div className="space-y-3">
                  <div className="border-b border-slate-200 pb-2 flex items-center justify-between gap-2">
                    <h4 className="font-serif text-base text-slate-800 flex items-center gap-2">
                      <Clock className="h-4 w-4 text-indigo-700" /> Preferred Care Visit Schedule
                    </h4>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-200/70 text-slate-600">
                      Optional
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Set the add-on&apos;s recurring care visit frequency, day, and time (IST). When payment is verified and active dates are set, visits are automatically generated across the rolling 90-day horizon.
                  </p>

                  <div className="space-y-3">
                    {manualScheduleSlots.map((slot, idx) => (
                      <div key={idx} className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-3 text-xs">
                        {manualScheduleSlots.length > 1 && (
                          <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                            <span className="font-semibold text-slate-800">Schedule Slot #{idx + 1}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setManualScheduleSlots((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" /> Remove
                            </button>
                          </div>
                        )}

                        <RecurringCareScheduleSelector
                          frequency={slot.frequency}
                          onFrequencyChange={(val) =>
                            setManualScheduleSlots((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, frequency: val } : row))
                            )
                          }
                          fortnightlyPattern={slot.fortnightPattern}
                          onPatternChange={(val) =>
                            setManualScheduleSlots((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, fortnightPattern: val } : row
                              )
                            )
                          }
                          preferredDay={slot.weekday}
                          onDayChange={(val) =>
                            setManualScheduleSlots((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, weekday: val } : row))
                            )
                          }
                          preferredTime={slot.visitTime}
                          onTimeChange={(val) =>
                            setManualScheduleSlots((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, visitTime: val } : row))
                            )
                          }
                        />

                        {slot.weekday && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Visit Duration
                              </label>
                              <select
                                value={slot.durationMinutes}
                                onChange={(e) =>
                                  setManualScheduleSlots((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? { ...row, durationMinutes: Number(e.target.value) }
                                        : row
                                    )
                                  )
                                }
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                              >
                                <option value={30}>30 mins (0.5 hr)</option>
                                <option value={60}>60 mins (1 hr)</option>
                                <option value={90}>90 mins (1.5 hrs)</option>
                                <option value={120}>120 mins (2 hrs)</option>
                                <option value={180}>180 mins (3 hrs)</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-1">
                                Assigned Employee (Optional)
                              </label>
                              <select
                                value={slot.assignedEmpId}
                                onChange={(e) =>
                                  setManualScheduleSlots((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, assignedEmpId: e.target.value } : row
                                    )
                                  )
                                }
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                              >
                                <option value="">Unassigned (Assign later)</option>
                                {data.employees.map((emp) => (
                                  <option key={emp.id} value={emp.id}>
                                    {emp.firstName} {emp.lastName} ({emp.employeeId})
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {manualScheduleSlots.some((s) => Boolean(s.weekday)) && (
                    <button
                      type="button"
                      onClick={() =>
                        setManualScheduleSlots((prev) => [
                          ...prev,
                          {
                            frequency: "WEEKLY",
                            fortnightPattern: "WEEK_1_3",
                            weekday: "Thursday",
                            visitTime: "10:00",
                            durationMinutes: 60,
                            assignedEmpId: "",
                            notes: "",
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#091329] hover:underline cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Another Weekly / Fortnightly Slot
                    </button>
                  )}

                  {!manualMarkPaid && manualScheduleSlots.some((s) => Boolean(s.weekday)) && (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                      Payment is not yet verified: you can defer scheduling now or configure the schedule immediately after verifying payment via <strong>Manage Visits</strong>.
                    </div>
                  )}

                  <div className="p-3 bg-indigo-50/80 border border-indigo-200/80 rounded-lg flex items-start gap-2 text-xs text-indigo-950 leading-relaxed">
                    <Info className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
                    <span>
                      Automated Scheduling: When payment is verified and a Preferred Visit Day is selected, recurring visits populate automatically across the rolling 90-day horizon inside Visit Schedule.
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setShowManualModal(false)} className="px-4 py-2 text-xs font-semibold border rounded-lg cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy || !selectedMember} className="px-4 py-2 text-xs font-semibold bg-[#091329] text-white rounded-lg disabled:opacity-50 cursor-pointer">
                  {busy ? "Creating..." : "Create Purchase & Invoice"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT SERVICE */}
      {editingService && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-lg">Edit Add-On Service</h3>
            <form onSubmit={handleSaveService} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Service Name</label>
                <input type="text" value={svcName} onChange={(e) => setSvcName(e.target.value)} className="w-full rounded-lg border px-3 py-2" required />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Description</label>
                <textarea value={svcDesc} onChange={(e) => setSvcDesc(e.target.value)} rows={3} className="w-full rounded-lg border px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tax Mode</label>
                <select value={svcTaxMode} onChange={(e) => setSvcTaxMode(e.target.value as any)} className="w-full rounded-lg border px-3 py-2">
                  <option value="STANDARD_GST">STANDARD_GST (Add GST when registered)</option>
                  <option value="ZERO_RATED">ZERO_RATED (Fixed catalogue price / 0% tax)</option>
                  <option value="EXEMPT">EXEMPT</option>
                </select>
              </div>
              <div className="flex flex-col gap-2 text-xs">
                <label className="flex items-center gap-2"><input type="checkbox" checked={svcActive} onChange={(e) => setSvcActive(e.target.checked)} /> Active in Catalogue</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={svcAllowMultiple} onChange={(e) => setSvcAllowMultiple(e.target.checked)} /> Allow Multiple Active Purchases</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={svcSched} onChange={(e) => setSvcSched(e.target.checked)} /> Requires Employee Visit Scheduling</label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingService(null)} className="px-4 py-2 text-xs border rounded-lg">Cancel</button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs bg-slate-900 text-white rounded-lg">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: MODIFY OPTION PRICE */}
      {editingOption && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-lg">Modify Price — {editingOption.addOnName} ({editingOption.opt.label})</h3>
            <p className="text-xs text-slate-500">Existing completed/historical member purchases will keep their original snapshot amounts.</p>
            <form onSubmit={handleSaveOptionPrice} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Base Amount (₹)</label>
                  <input type="number" step="0.01" value={optBasePrice} onChange={(e) => setOptBasePrice(e.target.value)} className="w-full rounded-lg border px-2.5 py-2" required />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tax Rate (%)</label>
                  <input type="number" step="0.01" value={optTaxRate} onChange={(e) => setOptTaxRate(e.target.value)} className="w-full rounded-lg border px-2.5 py-2" required />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={optActive} onChange={(e) => setOptActive(e.target.checked)} /> Option Enabled</label>
              <div>
                <label className="block text-xs font-semibold mb-1">Mandatory Audit Reason *</label>
                <input type="text" value={optReason} onChange={(e) => setOptReason(e.target.value)} required placeholder="Why is pricing changing?" className="w-full rounded-lg border px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingOption(null)} className="px-4 py-2 text-xs border rounded-lg">Cancel</button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs bg-slate-900 text-white rounded-lg">Save Pricing</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADJUST HOURS */}
      {adjustPurchase && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-lg">Adjust Service Hours — {adjustPurchase.purchaseNumber}</h3>
            <p className="text-xs text-slate-600">
              Current Remaining Balance: <strong>{adjustPurchase.hoursRemaining} hrs</strong>
            </p>
            <form onSubmit={handleAdjustHours} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Hours Adjustment (+ credit / - deduct)</label>
                <input type="number" step="0.25" value={adjustDelta} onChange={(e) => setAdjustDelta(e.target.value)} required className="w-full rounded-lg border px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mandatory Audit Reason *</label>
                <input type="text" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} required className="w-full rounded-lg border px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAdjustPurchase(null)} className="px-4 py-2 text-xs border rounded-lg">Cancel</button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs bg-slate-900 text-white rounded-lg">Apply Adjustment</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REFUND */}
      {refundPurchase && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-lg text-rose-700">Refund Add-On — {refundPurchase.purchaseNumber}</h3>
            <p className="text-xs text-slate-600">Member: {refundPurchase.memberName} | Paid: {formatINR(refundPurchase.totalAmount)}</p>
            <form onSubmit={handleRefund} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Refund Amount (₹)</label>
                <input type="number" step="0.01" max={refundPurchase.totalAmount} min={1} value={refundAmt} onChange={(e) => setRefundAmt(e.target.value)} required className="w-full rounded-lg border px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Refund Reason *</label>
                <input type="text" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} required className="w-full rounded-lg border px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRefundPurchase(null)} className="px-4 py-2 text-xs border rounded-lg">Cancel</button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs bg-rose-600 text-white rounded-lg">Process Refund</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SCHEDULE ADD-ON VISIT */}
      {schedulePurchase && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-lg">Schedule Visit — {schedulePurchase.addOnNameSnapshot}</h3>
            <p className="text-xs text-slate-600">
              Member: {schedulePurchase.memberName} ({schedulePurchase.memberId || "Member"})
              {schedulePurchase.hoursRemaining !== null && ` • Remaining: ${schedulePurchase.hoursRemaining} hrs`}
            </p>
            <form onSubmit={handleScheduleVisit} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold mb-1">Visit Date *</label>
                <input type="date" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} required className="w-full rounded-lg border px-3 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Start (IST) *</label>
                  <input type="time" value={schedStartTime} onChange={(e) => setSchedStartTime(e.target.value)} required className="w-full rounded-lg border px-3 py-2" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">End (IST) *</label>
                  <input type="time" value={schedEndTime} onChange={(e) => setSchedEndTime(e.target.value)} required className="w-full rounded-lg border px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Assign Care Staff</label>
                <select value={schedEmpId} onChange={(e) => setSchedEmpId(e.target.value)} className="w-full rounded-lg border px-3 py-2">
                  <option value="">-- Assign Later --</option>
                  {data.employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.firstName} {emp.lastName} ({emp.employeeId})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Service Instructions</label>
                <textarea value={schedNotes} onChange={(e) => setSchedNotes(e.target.value)} rows={2} className="w-full rounded-lg border px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSchedulePurchase(null)} className="px-4 py-2 text-xs border rounded-lg">Cancel</button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs bg-slate-900 text-white rounded-lg">Schedule Visit</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PURCHASE LOGS & DETAILS */}
      {manageVisitsPurchase && (
        <ManageOhaVisitsModal
          purchase={manageVisitsPurchase}
          employees={data.employees.map((e) => ({
            id: e.id,
            employeeId: e.employeeId,
            name: `${e.firstName} ${e.lastName}`,
            designation: e.designation || "Caregiver",
          }))}
          canScheduleVisit={permissions.canScheduleVisit}
          onClose={() => setManageVisitsPurchaseId(null)}
          onSaved={(msg) => {
            setFeedback({ type: "success", text: msg });
            router.refresh();
          }}
        />
      )}

      {/* MODAL: VERIFY OFFLINE PAYMENT */}
      {verifyPayPurchase && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-lg text-[#091329]">
              Verify Offline Payment — {verifyPayPurchase.purchaseNumber}
            </h3>
            <p className="text-xs text-slate-600">
              Member: <strong>{verifyPayPurchase.memberName}</strong> ({verifyPayPurchase.memberId || "Member"}) ·{" "}
              {verifyPayPurchase.addOnNameSnapshot} · Amount:{" "}
              <strong>{formatINR(verifyPayPurchase.totalAmount)}</strong>
            </p>
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
              Only verify payment after confirming the bank UTR / offline receipt for{" "}
              {formatINR(verifyPayPurchase.totalAmount)}.
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setFeedback(null);
                try {
                  const res = await adminVerifyAddOnOfflinePaymentAction({
                    purchaseId: verifyPayPurchase.id,
                    paymentReference: verifyPayRef,
                    notes: verifyPayNotes || null,
                  });
                  if (!res.success) {
                    setFeedback({
                      type: "error",
                      text: (res as any).error || "Failed to verify offline payment.",
                    });
                  } else {
                    setVerifyPayPurchase(null);
                    setVerifyPayRef("");
                    setVerifyPayNotes("");
                    setFeedback({
                      type: "success",
                      text: `Verified offline payment and activated ${verifyPayPurchase.purchaseNumber}.`,
                    });
                    router.refresh();
                  }
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-3 text-sm"
            >
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Verified UTR / Bank Reference Number *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={verifyPayRef}
                  onChange={(e) => setVerifyPayRef(e.target.value)}
                  placeholder="e.g. IMPS / NEFT / UTR reference"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Reconciliation Notes (Optional)</label>
                <input
                  type="text"
                  value={verifyPayNotes}
                  onChange={(e) => setVerifyPayNotes(e.target.value)}
                  placeholder="Bank settlement verification note..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setVerifyPayPurchase(null)}
                  className="px-4 py-2 text-xs border rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || verifyPayRef.trim().length < 3}
                  className="px-4 py-2 text-xs font-semibold bg-[#091329] text-white rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {busy ? "Verifying..." : "Verify & Activate Add-On"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PURCHASE LOGS & DETAILS */}
      {inspectPurchase && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-lg">{inspectPurchase.purchaseNumber} — Details & Usage History</h3>
              <button type="button" onClick={() => setInspectPurchase(null)} className="text-xs text-slate-500">Close</button>
            </div>
            <div className="text-xs space-y-1.5 bg-slate-50 p-3 rounded-lg">
              <div><strong>Member:</strong> {inspectPurchase.memberName} ({inspectPurchase.memberId || "N/A"})</div>
              <div><strong>Service:</strong> {inspectPurchase.addOnNameSnapshot}</div>
              <div>
                <strong>Service Validity:</strong>{" "}
                {inspectPurchase.serviceStartDate || inspectPurchase.activatedAt
                  ? formatDate(inspectPurchase.serviceStartDate || inspectPurchase.activatedAt)
                  : "Unset"}{" "}
                –{" "}
                {inspectPurchase.expiresAt ? formatDate(inspectPurchase.expiresAt) : "No fixed expiry"}
              </div>
              {inspectPurchase.notes && (
                <div><strong>Service Notes:</strong> {inspectPurchase.notes}</div>
              )}
              {inspectPurchase.adminRemarks && (
                <div><strong>Admin Remarks:</strong> {inspectPurchase.adminRemarks}</div>
              )}
              <div><strong>Tax Treatment:</strong> {inspectPurchase.taxTreatmentSnapshot} {inspectPurchase.gstinSnapshot ? `(GSTIN: ${inspectPurchase.gstinSnapshot})` : ""}</div>
              <div><strong>Invoice:</strong> {inspectPurchase.invoice?.invoiceNumber || inspectPurchase.invoice?.referenceNumber || "—"}</div>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Payments</h4>
              {inspectPurchase.payments.length === 0 ? (
                <p className="text-xs text-slate-400">No payment attempts recorded yet.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {inspectPurchase.payments.map((pay) => (
                    <div key={pay.id} className="flex justify-between border rounded p-2">
                      <span>{pay.provider} ({pay.paymentMethod}) • Ref: {pay.reference || "—"}</span>
                      <span className="font-semibold">{formatINR(pay.amount)} ({pay.status})</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {inspectPurchase.totalHoursPurchased !== null && (
              <div>
                <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Hour Usage Log</h4>
                {inspectPurchase.usageLogs.length === 0 ? (
                  <p className="text-xs text-slate-400">No hour deductions or adjustments logged yet.</p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {inspectPurchase.usageLogs.map((log) => (
                      <div key={log.id} className="border rounded p-2 flex justify-between">
                        <div>
                          <span className="font-semibold">{log.actionType}</span>
                          <span className="text-slate-500 ml-2">{log.reason}</span>
                          {log.employeeName && <span className="text-slate-400 ml-2">({log.employeeName})</span>}
                        </div>
                        <span className={log.hoursDelta < 0 ? "text-rose-700 font-semibold" : "text-emerald-700 font-semibold"}>
                          {log.hoursDelta > 0 ? `+${log.hoursDelta}` : log.hoursDelta} hrs → {log.hoursAfter} hrs
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">
                Audit &amp; Modification History
              </h4>
              {inspectPurchase.editLogs.length === 0 ? (
                <p className="text-xs text-slate-400">No administrative audit entries logged yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {inspectPurchase.editLogs.map((log) => (
                    <div key={log.id} className="border border-slate-200 rounded-lg p-2.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">{log.action}</span>
                        <span className="text-[11px] text-slate-400">{formatDate(log.createdAt)}</span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        By: <strong>{log.actorName}</strong>
                        {log.actorEmail ? ` (${log.actorEmail})` : ""}
                      </div>
                      {log.metadata?.reason && (
                        <div className="text-slate-700">
                          <strong>Reason:</strong> {log.metadata.reason}
                        </div>
                      )}
                      {log.metadata?.previousValues && log.metadata?.updatedValues && (
                        <div className="bg-slate-50 rounded p-2 text-[11px] space-y-0.5 border border-slate-100">
                          {Object.keys(log.metadata.updatedValues).map((k) => {
                            const prevV = log.metadata.previousValues[k];
                            const nextV = log.metadata.updatedValues[k];
                            if (JSON.stringify(prevV) === JSON.stringify(nextV)) return null;
                            return (
                              <div key={k} className="flex flex-wrap gap-1">
                                <span className="font-semibold text-slate-600">{k}:</span>
                                <span className="line-through text-rose-600">{String(prevV ?? "—")}</span>
                                <span>→</span>
                                <span className="text-emerald-700 font-semibold">{String(nextV ?? "—")}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT PURCHASE */}
      {editPurchase && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="font-bold text-lg text-slate-900">
                  Edit Purchase — {editPurchase.purchaseNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  {editPurchase.memberName} ({editPurchase.memberId || "Member"}) • Paid Total:{" "}
                  <strong>{formatINR(editPurchase.totalAmount)}</strong> ({editPurchase.paymentStatus})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditPurchase(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>

            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900 flex items-start gap-2">
              <ShieldCheck className="h-4 w-4 text-blue-700 shrink-0 mt-0.5" />
              <span>
                <strong>Financial Protection Active:</strong> Editing operational details here will
                preserve historical invoices, Razorpay/verified payment transactions, and the
                original purchase total ({formatINR(editPurchase.totalAmount)}) untouched.
              </span>
            </div>

            {editModalError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {editModalError}
              </div>
            )}

            <form onSubmit={handleSaveEditPurchase} className="space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Add-On Service *
                  </label>
                  <select
                    value={editAddOnId}
                    onChange={(e) => {
                      setEditAddOnId(e.target.value);
                      setEditEndOverridden(false);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {data.addOns.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                {editSelectedService?.billingModel === "RECURRING_DURATION" ? (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Duration *
                    </label>
                    <select
                      value={editDurationMonths}
                      onChange={(e) => {
                        setEditDurationMonths(Number(e.target.value));
                        setEditEndOverridden(false);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {editSelectedService.durationOptions.map((o) => (
                        <option key={o.id} value={o.durationMonths || 1}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Purchased Hours (Used: {editPurchase.hoursUsed} hrs)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={editPurchase.hoursUsed}
                      value={editTotalHours}
                      onChange={(e) => setEditTotalHours(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Service Start Date
                  </label>
                  <input
                    type="date"
                    value={editStartDate}
                    onChange={(e) => setEditStartDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Service End Date{" "}
                      {editSelectedService?.billingModel === "RECURRING_DURATION" ? "*" : "(Optional)"}
                    </label>
                    {editSelectedService?.billingModel === "RECURRING_DURATION" && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditEndOverridden(false);
                          if (editStartDate) {
                            setEditEndDate(
                              calculateInclusiveEndDateKey(editStartDate, editDurationMonths)
                            );
                          }
                        }}
                        className="text-[11px] text-blue-700 hover:underline"
                      >
                        Auto-Calc End Date
                      </button>
                    )}
                  </div>
                  <input
                    type="date"
                    required={editSelectedService?.billingModel === "RECURRING_DURATION"}
                    min={editStartDate || undefined}
                    value={editEndDate}
                    onChange={(e) => {
                      setEditEndOverridden(true);
                      setEditEndDate(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Operational Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {editPurchase.paymentStatus === "PAID" ? (
                      <>
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="EXPIRED">EXPIRED</option>
                        <option value="DEPLETED">DEPLETED</option>
                        <option value="PENDING_APPROVAL">PENDING_APPROVAL</option>
                        <option value="CANCELLED">CANCELLED</option>
                      </>
                    ) : (
                      <>
                        <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
                        <option value="CANCELLED">CANCELLED</option>
                      </>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Service Notes
                  </label>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Administrative Remarks
                </label>
                <input
                  type="text"
                  value={editAdminRemarks}
                  onChange={(e) => setEditAdminRemarks(e.target.value)}
                  placeholder="Operational context or approval remarks..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mandatory Reason for Modification *
                </label>
                <textarea
                  rows={2}
                  required
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Explain why this purchase is being modified (recorded in audit logs)..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {/* Original vs Proposed Summary */}
              {editDiffRows.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
                  <div className="font-bold text-slate-800 uppercase tracking-wide text-[11px]">
                    Original vs Proposed Changes ({editDiffRows.length})
                  </div>
                  <div className="divide-y divide-slate-200">
                    {editDiffRows.map((d) => (
                      <div key={d.label} className="py-1.5 grid grid-cols-3 gap-2 items-center">
                        <span className="font-semibold text-slate-700">{d.label}</span>
                        <span className="text-slate-500 line-through">{d.original}</span>
                        <span className="font-semibold text-emerald-700">{d.proposed}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {editCommercialEstimate && Math.abs(editCommercialEstimate.variance) > 0.01 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
                  <p>
                    <strong>Commercial Variance Detected:</strong> New catalog pricing is{" "}
                    <strong>{formatINR(editCommercialEstimate.estimatedTotal)}</strong> vs original{" "}
                    <strong>{formatINR(editPurchase.totalAmount)}</strong> (difference:{" "}
                    {editCommercialEstimate.variance > 0 ? "+" : ""}
                    {formatINR(editCommercialEstimate.variance)}). Historical invoice &amp; verified
                    payment records will remain untouched. Process any monetary adjustment separately.
                  </p>
                  <label className="flex items-start gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={editApproveCommercialVariance}
                      onChange={(e) => setEditApproveCommercialVariance(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I confirm this is an operational adjustment only and original financial records
                      must remain preserved.
                    </span>
                  </label>
                </div>
              )}

              {editDiffRows.some((d) => d.significant) && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 bg-slate-100 rounded-lg p-2.5">
                  <input
                    type="checkbox"
                    checked={editConfirmSignificant}
                    onChange={(e) => setEditConfirmSignificant(e.target.checked)}
                  />
                  <span>
                    I confirm the proposed service/date/hour changes for{" "}
                    {editPurchase.purchaseNumber}.
                  </span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setEditPurchase(null)}
                  className="px-4 py-2 text-xs font-semibold border rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || editDiffRows.length === 0}
                  className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg disabled:opacity-50"
                >
                  {busy ? "Saving..." : "Save Audit-Logged Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
