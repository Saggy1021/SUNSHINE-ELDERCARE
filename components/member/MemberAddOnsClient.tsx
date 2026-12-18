"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  PackagePlus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { formatCalendarDate } from "@/lib/utils/calendar-date";
import { createMemberAddOnCheckoutAction } from "@/app/actions/add-ons";

export interface SerializedMemberAddOnsState {
  taxConfig: {
    gstRegistered: boolean;
    gstin: string | null;
    defaultGstRatePercent: number;
  };
  catalog: Array<{
    id: string;
    slug: string;
    name: string;
    description: string | null;
    billingModel: string;
    taxMode: string;
    defaultHours: number | null;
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
    taxTreatmentSnapshot: string;
    status: string;
    paymentStatus: string;
    purchasedAt: string;
    activatedAt: string | null;
    serviceStartDate: string | null;
    expiresAt: string | null;
    notes: string | null;
    invoice: {
      id: string;
      invoiceNumber: string | null;
      referenceNumber: string;
      paymentStatus: string;
      isGstTaxInvoice: boolean;
    } | null;
    usageLogs: Array<{
      id: string;
      hoursDelta: number;
      hoursAfter: number;
      actionType: string;
      reason: string | null;
      employeeName: string | null;
      createdAt: string;
    }>;
  }>;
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
  if (!iso) return "Pending";
  const cal = formatCalendarDate(iso, "short");
  return cal === "-" ? "Pending" : cal;
}

export function MemberAddOnsClient({ data }: { data: SerializedMemberAddOnsState }) {
  const router = useRouter();
  const [selectedDurationByAddOn, setSelectedDurationByAddOn] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const svc of data.catalog) {
      if (svc.durationOptions.length > 0) {
        init[svc.id] = svc.durationOptions[0].durationMonths || 1;
      }
    }
    return init;
  });
  const [adhocHoursByAddOn, setAdhocHoursByAddOn] = useState<Record<string, number>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // Per-selection stable click key to avoid duplicate charges from repeated clicks
  const [clickSessionSeed] = useState(() => Math.random().toString(36).slice(2, 10));

  const activeAddOns = useMemo(
    () => data.purchases.filter((p) => p.status === "ACTIVE"),
    [data.purchases]
  );

  function computeQuote(svc: SerializedMemberAddOnsState["catalog"][0]) {
    if (svc.billingModel === "RECURRING_DURATION") {
      const dur = selectedDurationByAddOn[svc.id] || svc.durationOptions[0]?.durationMonths || 1;
      const opt =
        svc.durationOptions.find((o) => o.durationMonths === dur && o.isActive) ||
        svc.durationOptions[0];
      const base = opt?.basePrice ?? svc.price;
      const tax = 0;
      const total = opt?.totalPrice ?? base;
      return { base, tax, total, taxRate: 0, durationMonths: dur, quantity: 1 };
    }

    const qty =
      svc.billingModel === "ADHOC_HOURLY" ? Math.max(1, adhocHoursByAddOn[svc.id] || 1) : 1;
    const opt = svc.durationOptions.find((o) => o.isActive) || svc.durationOptions[0];
    const unitBase = opt ? opt.basePrice : svc.price;
    const base = Math.round(unitBase * qty * 100) / 100;
    const taxRate =
      data.taxConfig.gstRegistered && svc.taxMode === "STANDARD_GST"
        ? opt?.taxRate ?? data.taxConfig.defaultGstRatePercent
        : 0;
    const tax = Math.round(((base * taxRate) / 100) * 100) / 100;
    const total = Math.round((base + tax) * 100) / 100;
    return { base, tax, total, taxRate, durationMonths: null, quantity: qty };
  }

  async function handleBuy(svc: SerializedMemberAddOnsState["catalog"][0]) {
    if (submittingId) return;
    setSubmittingId(svc.id);
    setErrorMsg(null);
    const q = computeQuote(svc);
    try {
      const idempotencyKey = `member-${svc.slug}-${q.durationMonths || 0}-${q.quantity}-${clickSessionSeed}`;
      const res = await createMemberAddOnCheckoutAction({
        addOnIdOrSlug: svc.id,
        durationMonths: q.durationMonths,
        quantity: q.quantity,
        idempotencyKey,
      });

      if (!res.success || !(res as any).checkoutUrl) {
        setErrorMsg((res as any).error || "Unable to initiate checkout. Please try again.");
        setSubmittingId(null);
        return;
      }

      router.push((res as any).checkoutUrl);
    } catch (err: any) {
      setErrorMsg(err?.message || "Unexpected error initiating payment.");
      setSubmittingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/40">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-[#091329] dark:text-amber-300 font-medium">Add-on Services</span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-[#091329] dark:text-white flex items-center gap-2">
            <PackagePlus className="h-6 w-6 text-[#B08A4A]" />
            OHA & Add-On Services
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Optional care extensions and hourly packages. Duration add-ons maintain their own independent validity period.
          </p>
        </div>
      </div>

      {!data.taxConfig.gstRegistered && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
          <span>
            Taxes & GST breakdown reflect Sunshine Eldercare&apos;s current non-GST billing configuration (₹0 GST charged; Service Invoices issued).
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* Active Add-Ons & Remaining Balances */}
      {activeAddOns.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-[#091329]">Your Active Add-Ons</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeAddOns.map((p) => (
              <div key={p.id} className="bg-white rounded-xl border border-emerald-200 shadow-xs p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-slate-900">{p.addOnNameSnapshot}</h3>
                    <p className="text-xs font-mono text-slate-500">{p.purchaseNumber}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <CheckCircle2 className="h-3 w-3" /> ACTIVE
                  </span>
                </div>

                {p.billingModel === "RECURRING_DURATION" ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-3 text-xs">
                      <div>
                        <span className="text-slate-500 block">Duration</span>
                        <span className="font-semibold text-slate-900">{p.durationMonths} Month(s)</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Start Date</span>
                        <span className="font-semibold text-slate-900">{formatDate(p.serviceStartDate || p.activatedAt)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Valid Until</span>
                        <span className="font-semibold text-slate-900">{formatDate(p.expiresAt)}</span>
                      </div>
                    </div>
                    {p.totalHoursPurchased !== null && (
                      <div className="bg-slate-50 rounded-lg p-3 text-xs space-y-1.5">
                        <div className="flex justify-between">
                          <span className="text-slate-600 flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-[#B08A4A]" /> Included Service Hours
                          </span>
                          <span className="font-bold text-slate-900">
                            {p.hoursRemaining ?? 0} / {p.totalHoursPurchased} hrs
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(0, ((p.hoursRemaining ?? 0) / p.totalHoursPurchased) * 100)
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ) : p.totalHoursPurchased !== null ? (
                  <div className="space-y-2 bg-slate-50 rounded-lg p-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-600 flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[#B08A4A]" /> Remaining Hour Balance
                      </span>
                      <span className="font-bold text-slate-900">
                        {p.hoursRemaining ?? 0} / {p.totalHoursPurchased} hrs
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, ((p.hoursRemaining ?? 0) / p.totalHoursPurchased) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                    {(p.serviceStartDate || p.expiresAt) && (
                      <div className="flex justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                        <span>Start: {formatDate(p.serviceStartDate || p.activatedAt)}</span>
                        <span>{p.expiresAt ? `Valid Until: ${formatDate(p.expiresAt)}` : "No Fixed Expiry"}</span>
                      </div>
                    )}
                  </div>
                ) : null}

                {p.invoice && (
                  <div className="flex justify-end">
                    <a
                      href={`/api/invoices/${p.invoice.id}/download`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#091329] hover:underline"
                    >
                      <Download className="h-3.5 w-3.5" /> Download Invoice
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Available Add-On Catalogue */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#091329]">Available Add-On Services</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {data.catalog.map((svc) => {
            const q = computeQuote(svc);
            return (
              <div
                key={svc.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 flex flex-col justify-between space-y-5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold text-[#091329]">{svc.name}</h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {svc.description || "Supplementary Sunshine Eldercare add-on service."}
                      </p>
                      {(svc.slug === "oha-lite" || svc.slug === "oha" || svc.defaultHours) &&
                        svc.billingModel === "RECURRING_DURATION" && (
                          <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-[#091329] px-2.5 py-1 text-[11px] font-semibold text-[#F6E2B3]">
                            <Clock className="h-3 w-3 text-[#B08A4A]" />
                            Includes {svc.slug === "oha-lite" ? 5 : svc.slug === "oha" ? 10 : svc.defaultHours} dedicated service hours per month.
                          </p>
                        )}
                    </div>
                    <span className="shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                      {svc.billingModel === "RECURRING_DURATION"
                        ? "Subscription Add-On"
                        : svc.billingModel === "HOUR_PACKAGE"
                        ? "10-Hour Pack"
                        : "Hourly Adhoc"}
                    </span>
                  </div>

                  {svc.billingModel === "RECURRING_DURATION" && svc.durationOptions.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Select Duration
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {svc.durationOptions
                          .filter((o) => o.isActive)
                          .map((opt) => {
                            const selected =
                              (selectedDurationByAddOn[svc.id] || svc.durationOptions[0]?.durationMonths) ===
                              opt.durationMonths;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  setSelectedDurationByAddOn((prev) => ({
                                    ...prev,
                                    [svc.id]: opt.durationMonths || 1,
                                  }))
                                }
                                className={`rounded-lg border px-2.5 py-2 text-left transition-all ${
                                  selected
                                    ? "border-[#091329] bg-[#091329] text-white"
                                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400"
                                }`}
                              >
                                <div className="text-[11px] font-medium opacity-85">{opt.label}</div>
                                <div className="text-xs font-bold mt-0.5">{formatINR(opt.totalPrice)}</div>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {svc.billingModel === "ADHOC_HOURLY" && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Number of Hours
                      </label>
                      <div className="flex items-center gap-3">
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={adhocHoursByAddOn[svc.id] || 1}
                          onChange={(e) =>
                            setAdhocHoursByAddOn((prev) => ({
                              ...prev,
                              [svc.id]: Math.max(1, Number(e.target.value) || 1),
                            }))
                          }
                          className="w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold"
                        />
                        <span className="text-xs text-slate-500">
                          Rate: {formatINR(svc.durationOptions[0]?.basePrice ?? svc.price)} / hour
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <div className="bg-slate-50 rounded-xl p-3 text-xs space-y-1">
                    <div className="flex justify-between text-slate-600">
                      <span>Base Price</span>
                      <span>{formatINR(q.base)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>
                        Applicable GST (
                        {data.taxConfig.gstRegistered && q.taxRate > 0 ? `${q.taxRate}%` : "₹0"})
                      </span>
                      <span>{formatINR(q.tax)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-900 text-sm pt-1 border-t border-slate-200">
                      <span>Total Payable</span>
                      <span>{formatINR(q.total)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={submittingId !== null}
                    onClick={() => handleBuy(svc)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#091329] hover:bg-[#162850] px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4 text-[#B08A4A]" />
                    {submittingId === svc.id ? "Creating Invoice..." : "Proceed to Payment"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Purchase History Table */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[#091329]">Add-On Purchase History</h2>
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm divide-y divide-slate-200">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">Order #</th>
                  <th className="px-4 py-3 text-left">Service</th>
                  <th className="px-4 py-3 text-left">Validity / Balance</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-left">Payment</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.purchases.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      You have not purchased any add-on services yet.
                    </td>
                  </tr>
                ) : (
                  data.purchases.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono text-xs">{p.purchaseNumber}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{p.addOnNameSnapshot}</div>
                        <div className="text-xs text-slate-500">{formatDate(p.purchasedAt)}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {p.billingModel === "RECURRING_DURATION" ? (
                          <div>
                            <div className="font-medium text-slate-800">
                              {p.serviceStartDate ? `${formatDate(p.serviceStartDate)} – ` : ""}
                              {formatDate(p.expiresAt)}
                            </div>
                            <div className="text-[11px] text-slate-400">{p.durationMonths} Month(s)</div>
                          </div>
                        ) : p.totalHoursPurchased !== null ? (
                          <div>
                            <div className="font-medium text-slate-800">
                              {p.hoursRemaining ?? 0} / {p.totalHoursPurchased} hrs left
                            </div>
                            {(p.serviceStartDate || p.expiresAt) && (
                              <div className="text-[11px] text-slate-400">
                                {p.serviceStartDate ? `From ${formatDate(p.serviceStartDate)}` : ""}
                                {p.expiresAt ? `${p.serviceStartDate ? " · " : ""}Until ${formatDate(p.expiresAt)}` : ""}
                              </div>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{formatINR(p.totalAmount)}</td>
                      <td className="px-4 py-3 text-xs">{p.paymentStatus}</td>
                      <td className="px-4 py-3 text-xs font-semibold">{p.status}</td>
                      <td className="px-4 py-3 text-right text-xs space-x-2">
                        {p.paymentStatus === "UNPAID" && p.invoice && (
                          <a
                            href={`/checkout/${p.invoice.id}`}
                            className="inline-block px-2.5 py-1 rounded bg-[#091329] text-white font-semibold"
                          >
                            Pay Now
                          </a>
                        )}
                        {p.invoice && (
                          <a
                            href={`/api/invoices/${p.invoice.id}/download`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block text-[#091329] hover:underline font-medium"
                          >
                            Invoice PDF
                          </a>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
