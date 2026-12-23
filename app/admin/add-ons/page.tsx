import { auth } from "@/auth";
import { db } from "@/lib/db";
import { AuthorizationService } from "@/lib/services/authorization";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { redirect } from "next/navigation";
import { getAdminAddOnsDashboardDataCore } from "@/lib/services/add-ons/purchases";
import {
  AdminAddOnsClient,
  type SerializedAdminAddOnsData,
} from "@/components/admin/add-ons/AdminAddOnsClient";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Add-ons & OHA Management — Admin" };

export default async function AdminAddOnsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin/add-ons");
  }

  const isOwner = session.user.email === "info.sunshineeldercare@gmail.com";
  const userPerms = isOwner
    ? null
    : await AuthorizationService.getUserPermissions(session.user.id);

  const canView =
    isOwner ||
    Boolean(
      userPerms?.has(PERMISSIONS.PLAN_VIEW) ||
        userPerms?.has(PERMISSIONS.PLAN_MANAGE) ||
        userPerms?.has(PERMISSIONS.PAYMENT_VIEW) ||
        userPerms?.has(PERMISSIONS.INVOICE_VIEW)
    );

  if (!canView) {
    redirect("/admin");
  }

  const raw = await getAdminAddOnsDashboardDataCore(db);

  const serialized: SerializedAdminAddOnsData = {
    taxConfig: {
      gstRegistered: raw.taxConfig.gstRegistered,
      gstin: raw.taxConfig.gstin,
      gstReviewStatus: raw.taxConfig.gstReviewStatus,
      gstRatePercent: raw.taxConfig.gstRatePercent,
      legalNotice: raw.taxConfig.legalNotice,
      updatedAt: raw.taxConfig.updatedAt || null,
      updatedById: raw.taxConfig.updatedById || null,
    },
    addOns: raw.addOns.map((a: any) => ({
      id: a.id,
      slug: a.slug || "",
      name: a.name,
      description: a.description,
      billingModel: a.billingModel,
      taxMode: a.taxMode,
      defaultHours: a.defaultHours ?? null,
      requiresScheduling: Boolean(a.requiresScheduling),
      allowMultipleActive: Boolean(a.allowMultipleActive ?? true),
      active: Boolean(a.active),
      price: Number(a.price || 0),
      durationOptions: (a.options || a.durationOptions || []).map((o: any) => ({
        id: o.id,
        label:
          o.durationMonths && o.durationMonths > 0
            ? `${o.durationMonths} Month${o.durationMonths > 1 ? "s" : ""}`
            : o.hoursIncluded
            ? `${o.hoursIncluded} Hour${o.hoursIncluded > 1 ? "s" : ""}`
            : "Standard",
        durationMonths: o.durationMonths ?? 0,
        hoursIncluded: o.hoursIncluded ?? null,
        basePrice: Number(o.storedBaseAmount ?? o.baseAmount ?? 0),
        taxRate: Number(o.storedTaxRate ?? o.taxRate ?? 0),
        totalPrice: Number(o.storedTotalAmount ?? o.totalAmount ?? 0),
        isActive: Boolean(o.active ?? true),
      })),
    })),
    purchases: raw.purchases.map((p: any) => {
      const mp = p.user?.memberProfile;
      const memberName = mp
        ? `${mp.salutation ? mp.salutation + " " : ""}${mp.firstName} ${mp.lastName}`.trim()
        : p.user?.name || "Member";
      return {
        id: p.id,
        purchaseNumber: p.purchaseNumber,
        userId: p.userId,
        addOnId: p.addOnId,
        addOnNameSnapshot: p.addOnNameSnapshot,
        billingModel: p.billingModel,
        durationMonths: p.durationMonths ?? null,
        quantity: p.quantity ?? 1,
        totalHoursPurchased: p.totalHoursPurchased ?? null,
        hoursUsed: Number(p.hoursUsed || 0),
        hoursRemaining: p.hoursRemaining ?? null,
        baseAmount: Number(p.baseAmount || 0),
        taxRate: Number(p.taxRate || 0),
        taxAmount: Number(p.taxAmount || 0),
        totalAmount: Number(p.totalAmount || 0),
        gstRegisteredAtPurchase: Boolean(p.gstRegisteredAtPurchase),
        gstinSnapshot: p.gstinSnapshot || null,
        taxTreatmentSnapshot: p.taxTreatmentSnapshot,
        status: p.status,
        paymentStatus: p.paymentStatus,
        source: p.source,
        purchasedAt: new Date(p.purchasedAt).toISOString(),
        activatedAt: p.activatedAt ? new Date(p.activatedAt).toISOString() : null,
        serviceStartDate: p.serviceStartDate ? new Date(p.serviceStartDate).toISOString() : null,
        expiresAt: p.expiresAt ? new Date(p.expiresAt).toISOString() : null,
        notes: p.notes || null,
        adminRemarks: p.adminRemarks || null,
        memberName,
        memberId: mp?.memberId || null,
        memberEmail: p.user?.email || null,
        memberPhone: mp?.mobileNumber || null,
        invoice: p.invoice
          ? {
              id: p.invoice.id,
              invoiceNumber: p.invoice.invoiceNumber || null,
              referenceNumber: p.invoice.referenceNumber,
              paymentStatus: p.invoice.paymentStatus,
              isGstTaxInvoice: Boolean(p.invoice.isGstTaxInvoice),
            }
          : null,
        payments: (p.payments || []).map((pay: any) => ({
          id: pay.id,
          status: pay.status,
          amount: Number(pay.amount || 0),
          provider: pay.provider,
          reference: pay.reference || null,
          paymentMethod: pay.paymentMethod,
          createdAt: new Date(pay.createdAt).toISOString(),
        })),
        usageLogs: (p.usageLogs || []).map((u: any) => ({
          id: u.id,
          hoursDelta: u.hoursDelta,
          hoursBefore: u.hoursBefore,
          hoursAfter: u.hoursAfter,
          actionType: u.actionType,
          reason: u.reason || null,
          employeeName: u.employee
            ? `${u.employee.firstName} ${u.employee.lastName} (${u.employee.employeeId})`
            : null,
          createdAt: new Date(u.createdAt).toISOString(),
        })),
        refunds: (p.refunds || []).map((r: any) => ({
          id: r.id,
          amount: Number(r.amount || 0),
          reason: r.reason,
          status: r.status,
          providerRefundId: r.providerRefundId || null,
          createdAt: new Date(r.createdAt).toISOString(),
        })),
        editLogs: (p.editLogs || []).map((l: any) => ({
          id: l.id,
          action: l.action,
          actorUserId: l.actorUserId || null,
          actorName: l.actorName || "Admin",
          actorEmail: l.actorEmail || null,
          metadata: l.metadata || null,
          createdAt: new Date(l.createdAt).toISOString(),
        })),
        visitSchedules: (p.visitSchedules || []).map((vs: any) => ({
          id: vs.id,
          frequency: (vs.frequency === "FORTNIGHTLY" ? "FORTNIGHTLY" : "WEEKLY") as
            | "WEEKLY"
            | "FORTNIGHTLY",
          fortnightPattern:
            vs.fortnightPattern === "WEEK_2_4"
              ? "WEEK_2_4"
              : vs.fortnightPattern === "WEEK_1_3"
                ? "WEEK_1_3"
                : null,
          weekday: vs.weekday,
          visitTime: vs.visitTime,
          durationMinutes: Number(vs.durationMinutes || 60),
          assignedEmpId: vs.assignedEmpId || null,
          assignedEmpName: vs.assignedEmp
            ? `${vs.assignedEmp.firstName} ${vs.assignedEmp.lastName}`.trim()
            : null,
          notes: vs.notes || null,
          isActive: Boolean(vs.isActive),
        })),
        careVisits: (p.careVisits || []).map((cv: any) => ({
          id: cv.id,
          scheduledStart: new Date(cv.scheduledStart).toISOString(),
          scheduledEnd: new Date(cv.scheduledEnd).toISOString(),
          actualStart: cv.actualStart ? new Date(cv.actualStart).toISOString() : null,
          actualEnd: cv.actualEnd ? new Date(cv.actualEnd).toISOString() : null,
          status: cv.status,
          assignedEmpId: cv.assignedEmpId || null,
          assignedEmpName: cv.assignedEmp
            ? `${cv.assignedEmp.firstName} ${cv.assignedEmp.lastName} (${cv.assignedEmp.employeeId})`.trim()
            : null,
          approvedServiceHours: cv.approvedServiceHours ?? null,
          occurrenceType: cv.occurrenceType || "RECURRING",
          isIndividuallyRescheduled: Boolean(cv.isIndividuallyRescheduled),
          operationalNotes: cv.operationalNotes || null,
          cancellationReason: cv.cancellationReason || null,
          addOnScheduleSlotId: cv.addOnScheduleSlotId || null,
        })),
        scheduleSummary: p.scheduleSummary || {
          statusLabel: "Not Scheduled",
          slotCount: 0,
          upcomingCount: 0,
          completedCount: 0,
          primaryCaregiverName: null,
        },
        monthlyMonitor: p.monthlyMonitor || null,
      };
    }),
    addOnVisits: raw.addOnVisits.map((v: any) => ({
      id: v.id,
      purchaseNumber: v.addOnPurchase?.purchaseNumber || null,
      addOnName: v.addOnPurchase?.addOnNameSnapshot || null,
      memberElderName: v.careCase?.elder
        ? `${v.careCase.elder.firstName} ${v.careCase.elder.lastName}`.trim()
        : "Member",
      employeeName: v.assignedEmp
        ? `${v.assignedEmp.firstName} ${v.assignedEmp.lastName} (${v.assignedEmp.employeeId})`
        : null,
      scheduledStart: new Date(v.scheduledStart).toISOString(),
      scheduledEnd: new Date(v.scheduledEnd).toISOString(),
      status: v.status,
      approvedServiceHours: v.approvedServiceHours ?? null,
    })),
    employees: raw.employees,
    report: raw.report,
  };

  const canManagePlan = isOwner || Boolean(userPerms?.has(PERMISSIONS.PLAN_MANAGE));
  const canVerifyPayment = isOwner || Boolean(userPerms?.has(PERMISSIONS.PAYMENT_VERIFY));
  const canScheduleVisit =
    isOwner ||
    Boolean(
      userPerms?.has(PERMISSIONS.CARE_VISIT_MANAGE) ||
        userPerms?.has(PERMISSIONS.CARE_ASSIGNMENT_MANAGE)
    );
  const canCreateManual =
    isOwner ||
    canManagePlan ||
    canVerifyPayment ||
    Boolean(userPerms?.has(PERMISSIONS.MEMBER_EDIT));
  const canEditPurchase = isOwner || canManagePlan || canVerifyPayment;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <AdminAddOnsClient
        data={serialized}
        permissions={{
          canManagePlan,
          canVerifyPayment,
          canScheduleVisit,
          canCreateManual,
          canEditPurchase,
        }}
      />
    </div>
  );
}
