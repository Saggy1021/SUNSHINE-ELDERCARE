import { auth } from "@/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { getMemberAddOnsStateCore } from "@/lib/services/add-ons/purchases";
import {
  MemberAddOnsClient,
  type SerializedMemberAddOnsState,
} from "@/components/member/MemberAddOnsClient";

export const dynamic = "force-dynamic";

export default async function MemberAddOnsPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/dashboard/add-ons");
  }

  const state = await getMemberAddOnsStateCore(session.user.id, db);

  const serialized: SerializedMemberAddOnsState = {
    taxConfig: {
      gstRegistered: state.taxConfig.gstRegistered,
      gstin: state.taxConfig.gstin,
      defaultGstRatePercent: state.taxConfig.gstRatePercent,
    },
    catalog: state.catalog.map((c: any) => ({
      id: c.id,
      slug: c.slug || "",
      name: c.name,
      description: c.description,
      billingModel: c.billingModel,
      taxMode: c.taxMode,
      defaultHours: c.defaultHours ?? null,
      price: Number(c.price || 0),
      durationOptions: (c.options || c.durationOptions || []).map((o: any) => ({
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
    purchases: state.purchases.map((p: any) => ({
      id: p.id,
      purchaseNumber: p.purchaseNumber,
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
      taxTreatmentSnapshot: p.taxTreatmentSnapshot,
      status: p.status,
      paymentStatus: p.paymentStatus,
      purchasedAt: new Date(p.purchasedAt).toISOString(),
      activatedAt: p.activatedAt ? new Date(p.activatedAt).toISOString() : null,
      serviceStartDate: p.serviceStartDate ? new Date(p.serviceStartDate).toISOString() : null,
      expiresAt: p.expiresAt ? new Date(p.expiresAt).toISOString() : null,
      notes: p.notes || null,
      invoice: p.invoice
        ? {
            id: p.invoice.id,
            invoiceNumber: p.invoice.invoiceNumber || null,
            referenceNumber: p.invoice.referenceNumber,
            paymentStatus: p.invoice.paymentStatus,
            isGstTaxInvoice: Boolean(p.invoice.isGstTaxInvoice),
          }
        : null,
      usageLogs: (p.usageLogs || []).map((u: any) => ({
        id: u.id,
        hoursDelta: u.hoursDelta,
        hoursAfter: u.hoursAfter,
        actionType: u.actionType,
        reason: u.reason || null,
        employeeName: u.employee
          ? `${u.employee.firstName} ${u.employee.lastName} (${u.employee.employeeId})`
          : null,
        createdAt: new Date(u.createdAt).toISOString(),
      })),
    })),
  };

  return <MemberAddOnsClient data={serialized} />;
}
