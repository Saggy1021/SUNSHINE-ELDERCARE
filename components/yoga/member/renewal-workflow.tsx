"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertCircle, CheckCircle2, Clock } from "lucide-react"
import { submitRenewalRequest } from "@/app/actions/membership"
import { calculateEndDate } from "@/lib/services/dates"

interface ExistingRenewalSummary {
  id: string
  planName: string
  variantType: string
  durationMonths: number
  status: string
  documentedTotal: number
  requestedStartDate: string
  calculatedEndDate: string
}

interface RenewalAddOnSelectionInit {
  addOnId: string
  durationMonths?: number | null
  quantity?: number
}

interface RenewalWorkflowProps {
  plans: any[]
  addOns: any[]
  initialPlanId?: string
  initialVariantType?: string
  initialDurationMonths?: number
  initialAddOnIds?: string[]
  initialAddOnSelections?: RenewalAddOnSelectionInit[]
  currentSubscriptionId?: string | null
  existingRenewal?: ExistingRenewalSummary | null
}

function getISTTomorrowDateKey(): string {
  const tomorrow = new Date(Date.now() + 86_400_000)
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(tomorrow)
}

function formatCalendarUTC(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date
  if (isNaN(d.getTime())) return "-"
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
}

export default function RenewalWorkflow({
  plans,
  addOns,
  initialPlanId = "",
  initialVariantType = "SINGLE",
  initialDurationMonths = 1,
  initialAddOnIds = [],
  initialAddOnSelections = [],
  currentSubscriptionId = null,
  existingRenewal = null,
}: RenewalWorkflowProps) {
  const router = useRouter()
  const validInitialPlan = plans.find((p) => p.id === initialPlanId)
  const effectivePlanId = validInitialPlan ? initialPlanId : ""
  const hasPreselectedPlan = Boolean(validInitialPlan)

  const initialStep = hasPreselectedPlan ? 4 : 1

  const [step, setStep] = useState(initialStep)
  const [carePlanId, setCarePlanId] = useState<string>(effectivePlanId)
  const [variantType, setVariantType] = useState<string>(
    initialVariantType === "COUPLE" ? "COUPLE" : "SINGLE"
  )
  const [durationMonths, setDurationMonths] = useState<number>(
    [1, 3, 6, 12].includes(initialDurationMonths) ? initialDurationMonths : 1
  )
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<string[]>(() =>
    initialAddOnSelections.length > 0
      ? initialAddOnSelections.map((s) => s.addOnId)
      : initialAddOnIds
  )
  const [addOnDurations, setAddOnDurations] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {}
    for (const a of addOns) {
      if (a.billingModel === "RECURRING_DURATION" && a.durationOptions?.length > 0) {
        map[a.id] = a.durationOptions[0].durationMonths || 1
      }
    }
    for (const s of initialAddOnSelections) {
      if (s.durationMonths) map[s.addOnId] = s.durationMonths
    }
    return map
  })
  const [addOnQuantities, setAddOnQuantities] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {}
    for (const s of initialAddOnSelections) {
      if (s.quantity && s.quantity > 1) map[s.addOnId] = s.quantity
    }
    return map
  })
  const [startDateStr, setStartDateStr] = useState<string>(() => getISTTomorrowDateKey())

  const [isSubmitting, setIsSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [submittedResult, setSubmittedResult] = useState<{
    renewalRequestId: string
    planName: string
    variantType: string
    durationMonths: number
    requestedStartDate: string
    calculatedEndDate: string
    documentedTotal: number
    addOnsTotal: number
    requestType: string
  } | null>(null)

  const selectedPlan = plans.find((p) => p.id === carePlanId)
  const selectedVariant = selectedPlan?.variants.find((v: any) => v.variantType === variantType)
  const selectedDuration = selectedVariant?.durations.find((d: any) => d.months === durationMonths)

  const parsedStartValid = /^\d{4}-\d{2}-\d{2}$/.test(startDateStr)
  const startDate = parsedStartValid
    ? new Date(`${startDateStr}T00:00:00.000Z`)
    : new Date(`${getISTTomorrowDateKey()}T00:00:00.000Z`)
  const endDate = calculateEndDate(startDate, durationMonths)

  const getSelectedAddOnPrice = (addon: any) => {
    if (!addon) return 0
    if (addon.billingModel === "RECURRING_DURATION" && addon.durationOptions?.length > 0) {
      const targetDur = addOnDurations[addon.id] || addon.durationOptions[0]?.durationMonths || 1
      const opt =
        addon.durationOptions.find((o: any) => o.durationMonths === targetDur) ||
        addon.durationOptions[0]
      return Number(opt?.totalPrice ?? addon.price ?? 0)
    }
    if (addon.billingModel === "ADHOC_HOURLY") {
      const qty = Math.max(1, addOnQuantities[addon.id] || 1)
      const opt = addon.durationOptions?.[0]
      return Number(opt?.totalPrice ?? addon.price ?? 0) * qty
    }
    return Number(addon.durationOptions?.[0]?.totalPrice ?? addon.price ?? 0)
  }

  const selectedAddOnTotal = selectedAddOnIds.reduce((sum, id) => {
    const a = addOns.find((x) => x.id === id)
    return sum + getSelectedAddOnPrice(a)
  }, 0)

  const handleNext = () => {
    setSubmitError(null)
    setErrorCode(null)
    setStep((s) => s + 1)
  }

  const handleBack = () => {
    setSubmitError(null)
    setErrorCode(null)
    setStep((s) => s - 1)
  }

  const handleSubmit = async () => {
    if (submittingRef.current || isSubmitting || submittedResult) return
    if (!parsedStartValid || !selectedPlan || !selectedDuration) {
      setSubmitError("Please select a valid package, duration, and start date before submitting.")
      setErrorCode("VALIDATION_ERROR")
      return
    }

    submittingRef.current = true
    setIsSubmitting(true)
    setSubmitError(null)
    setErrorCode(null)

    try {
      const formData = new FormData()
      formData.append("carePlanId", carePlanId)
      formData.append("variantType", variantType)
      formData.append("durationMonths", durationMonths.toString())
      formData.append("requestedStartDate", startDateStr)
      if (currentSubscriptionId) {
        formData.append("subscriptionId", currentSubscriptionId)
      }
      selectedAddOnIds.forEach((id) => formData.append("addOns", id))
      formData.append(
        "addOnSelections",
        JSON.stringify(
          selectedAddOnIds.map((id) => ({
            addOnId: id,
            durationMonths: addOnDurations[id] || null,
            quantity: addOnQuantities[id] || 1,
          }))
        )
      )

      const res = await submitRenewalRequest(formData)

      if (!res || !res.success) {
        setSubmitError(
          res?.error || "We could not submit your renewal request. Please verify your selection and try again."
        )
        setErrorCode(res?.code || "SERVER_ERROR")
        return
      }

      setSubmittedResult({
        renewalRequestId: res.renewalRequestId,
        planName: res.planName,
        variantType: res.variantType,
        durationMonths: res.durationMonths,
        requestedStartDate: res.requestedStartDate,
        calculatedEndDate: res.calculatedEndDate,
        documentedTotal: res.documentedTotal,
        addOnsTotal: res.addOnsTotal,
        requestType: res.requestType,
      })
      router.refresh()
    } catch (e: any) {
      console.error("[RENEWAL_SUBMIT_CLIENT_ERROR]", e)
      setSubmitError(
        e?.message || "Network or session error while submitting your renewal request. Please try again."
      )
      setErrorCode("SERVER_ERROR")
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  const toggleAddOn = (id: string) => {
    setSelectedAddOnIds((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    )
  }

  // If the member already has a submitted/approved renewal in progress for the current cycle
  if (existingRenewal && !submittedResult) {
    return (
      <div className="bg-white p-6 rounded-xl border border-slate-200 max-w-2xl space-y-5">
        <div className="flex items-start gap-3 p-4 rounded-lg bg-amber-50 border border-amber-200">
          <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-bold text-amber-900">
              Renewal Request Already In Progress
            </h2>
            <p className="text-sm text-amber-800 mt-1">
              You already have an active renewal request (Reference:{" "}
              <span className="font-mono font-semibold">{existingRenewal.id.slice(-8).toUpperCase()}</span>) with status{" "}
              <strong>{existingRenewal.status}</strong>.
            </p>
          </div>
        </div>

        <div className="space-y-2.5 text-sm border border-slate-100 rounded-lg p-4 bg-slate-50/70">
          <div className="flex justify-between">
            <span className="text-slate-600">Selected Package</span>
            <span className="font-semibold text-slate-900">{existingRenewal.planName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Variant &amp; Duration</span>
            <span className="font-semibold text-slate-900">
              {existingRenewal.variantType} • {existingRenewal.durationMonths} Months
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Requested Period</span>
            <span className="font-semibold text-slate-900">
              {formatCalendarUTC(existingRenewal.requestedStartDate)} –{" "}
              {formatCalendarUTC(existingRenewal.calculatedEndDate)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Package Base Price</span>
            <span className="font-semibold text-slate-900">
              ₹{Number(existingRenewal.documentedTotal).toLocaleString("en-IN")}
            </span>
          </div>
        </div>

        <div className="flex justify-end">
          <Link
            href="/dashboard"
            className="bg-[#091329] text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-[#162850] transition-colors"
          >
            View Status on Dashboard
          </Link>
        </div>
      </div>
    )
  }

  // Success confirmation view
  if (submittedResult) {
    return (
      <div className="bg-white p-6 rounded-xl border border-emerald-200 shadow-xs max-w-2xl space-y-6">
        <div className="flex items-start gap-3 p-4 rounded-lg bg-emerald-50 border border-emerald-200">
          <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-lg font-bold text-emerald-950">
              Renewal Request Submitted Successfully
            </h2>
            <p className="text-sm text-emerald-800 mt-1">
              Your renewal request has been saved and sent to our team for approval. No payment is required until your request is approved.
            </p>
          </div>
        </div>

        <div className="space-y-3 text-sm">
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-slate-600">Request Reference</span>
            <span className="font-mono font-bold text-slate-900">
              {submittedResult.renewalRequestId.slice(-8).toUpperCase()}
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-slate-600">Package</span>
            <span className="font-semibold text-slate-900">{submittedResult.planName}</span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-slate-600">Variant &amp; Duration</span>
            <span className="font-semibold text-slate-900">
              {submittedResult.variantType} • {submittedResult.durationMonths} Months
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-slate-600">Start Date</span>
            <span className="font-semibold text-slate-900">
              {formatCalendarUTC(submittedResult.requestedStartDate)}
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-slate-600">End Date</span>
            <span className="font-semibold text-slate-900">
              {formatCalendarUTC(submittedResult.calculatedEndDate)}
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-2">
            <span className="text-slate-600">Package Base Price</span>
            <span className="font-bold text-slate-900">
              ₹{submittedResult.documentedTotal.toLocaleString("en-IN")}
            </span>
          </div>
          {submittedResult.addOnsTotal > 0 && (
            <div className="flex justify-between border-b border-slate-100 pb-2">
              <span className="text-slate-600">Selected Add-ons Total</span>
              <span className="font-semibold text-slate-900">
                ₹{submittedResult.addOnsTotal.toLocaleString("en-IN")}
              </span>
            </div>
          )}
          <div className="flex justify-between pt-1">
            <span className="text-slate-600">Status</span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              Awaiting Admin Approval (Payment Deferred)
            </span>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Link
            href="/dashboard?renewal=success"
            className="bg-[#091329] text-white px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-[#162850] transition-colors"
          >
            Go to Dashboard Overview
          </Link>
        </div>
      </div>
    )
  }

  if (step === 1) {
    return (
      <div className="bg-white p-6 rounded-xl border border-slate-200">
        <h2 className="text-xl font-semibold mb-4 text-slate-900">Step 1: Choose Package</h2>
        <div className="grid gap-4">
          {plans.map((p) => (
            <label key={p.id} className={`p-4 border rounded-lg cursor-pointer transition-colors ${carePlanId === p.id ? "border-amber-500 bg-amber-50/50" : "border-slate-200 hover:border-amber-300"}`}>
              <div className="flex items-center gap-3">
                <input type="radio" name="plan" checked={carePlanId === p.id} onChange={() => setCarePlanId(p.id)} className="h-4 w-4 text-amber-600 focus:ring-amber-600" />
                <span className="font-semibold text-slate-900">{p.name}</span>
              </div>
            </label>
          ))}
        </div>
        <div className="mt-6 flex justify-end">
          <button type="button" disabled={!carePlanId} onClick={handleNext} className="bg-amber-500 text-white px-6 py-2 rounded-md font-semibold disabled:opacity-50 hover:bg-amber-600 transition-colors">Next</button>
        </div>
      </div>
    )
  }

  if (step === 2) {
    return (
      <div className="bg-white p-6 rounded-xl border border-slate-200">
        <h2 className="text-xl font-semibold mb-4 text-slate-900">Step 2: Choose Variant</h2>
        <div className="grid gap-4">
          {["SINGLE", "COUPLE"].map((v) => (
            <label key={v} className={`p-4 border rounded-lg cursor-pointer transition-colors ${variantType === v ? "border-amber-500 bg-amber-50/50" : "border-slate-200 hover:border-amber-300"}`}>
              <div className="flex items-center gap-3">
                <input type="radio" name="variant" checked={variantType === v} onChange={() => setVariantType(v)} className="h-4 w-4 text-amber-600 focus:ring-amber-600" />
                <span className="font-semibold text-slate-900">{v}</span>
              </div>
            </label>
          ))}
        </div>
        <div className="mt-6 flex justify-between">
          <button type="button" onClick={handleBack} className="text-slate-600 px-4 py-2 hover:bg-slate-100 rounded-md transition-colors">Back</button>
          <button type="button" onClick={handleNext} className="bg-amber-500 text-white px-6 py-2 rounded-md font-semibold hover:bg-amber-600 transition-colors">Next</button>
        </div>
      </div>
    )
  }

  if (step === 3) {
    return (
      <div className="bg-white p-6 rounded-xl border border-slate-200">
        <h2 className="text-xl font-semibold mb-4 text-slate-900">Step 3: Choose Duration</h2>
        <div className="grid gap-4">
          {[1, 3, 6, 12].map((d) => {
            const durOption = selectedVariant?.durations?.find((item: any) => item.months === d)
            return (
              <label key={d} className={`p-4 border rounded-lg cursor-pointer transition-colors ${durationMonths === d ? "border-amber-500 bg-amber-50/50" : "border-slate-200 hover:border-amber-300"}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <input type="radio" name="duration" checked={durationMonths === d} onChange={() => setDurationMonths(d)} className="h-4 w-4 text-amber-600 focus:ring-amber-600" />
                    <span className="font-semibold text-slate-900">{d} Month{d > 1 ? "s" : ""}</span>
                  </div>
                  {durOption && (
                    <span className="text-sm font-semibold text-slate-700">
                      ₹{Number(durOption.documentedTotal).toLocaleString("en-IN")}
                    </span>
                  )}
                </div>
              </label>
            )
          })}
        </div>
        <div className="mt-6 flex justify-between">
          <button type="button" onClick={handleBack} className="text-slate-600 px-4 py-2 hover:bg-slate-100 rounded-md transition-colors">Back</button>
          <button type="button" onClick={handleNext} className="bg-amber-500 text-white px-6 py-2 rounded-md font-semibold hover:bg-amber-600 transition-colors">Next</button>
        </div>
      </div>
    )
  }

  if (step === 4) {
    return (
      <div className="bg-white p-6 rounded-xl border border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Step 4: Optional Add-on Services</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Optional — add-on packages maintain independent validity and hour balances separate from your main membership dates.
            </p>
          </div>
          <Link href="/dashboard/add-ons" className="text-xs font-semibold text-amber-700 hover:underline">
            Buy Standalone OHA Add-On →
          </Link>
        </div>
        <div className="grid gap-4">
          {addOns.map((a) => {
            const isChecked = selectedAddOnIds.includes(a.id)
            const currentDur = addOnDurations[a.id] || a.durationOptions?.[0]?.durationMonths || 1
            const currentQty = Math.max(1, addOnQuantities[a.id] || 1)
            return (
              <div
                key={a.id}
                className={`p-4 border rounded-lg transition-colors ${isChecked ? "border-amber-500 bg-amber-50/50" : "border-slate-200 hover:border-amber-300"}`}
              >
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div className="flex items-start gap-3">
                    <input type="checkbox" checked={isChecked} onChange={() => toggleAddOn(a.id)} className="mt-1 h-4 w-4 text-amber-600 focus:ring-amber-600 rounded" />
                    <div>
                      <span className="font-semibold text-slate-900 block">{a.name}</span>
                      {a.description && <span className="text-xs text-slate-500 block mt-0.5">{a.description}</span>}
                    </div>
                  </div>
                  <span className="text-sm font-medium text-emerald-700 shrink-0">
                    ₹{getSelectedAddOnPrice(a).toLocaleString("en-IN")}
                  </span>
                </label>

                {isChecked && a.billingModel === "RECURRING_DURATION" && a.durationOptions?.length > 0 && (
                  <div className="mt-3 pl-7 flex flex-wrap gap-2">
                    {a.durationOptions.map((o: any) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setAddOnDurations((prev) => ({ ...prev, [a.id]: o.durationMonths }))}
                        className={`px-2.5 py-1 rounded text-xs font-medium border ${
                          currentDur === o.durationMonths
                            ? "bg-amber-600 text-white border-amber-600"
                            : "bg-white text-slate-700 border-slate-300"
                        }`}
                      >
                        {o.label} — ₹{Number(o.totalPrice).toLocaleString("en-IN")}
                      </button>
                    ))}
                  </div>
                )}

                {isChecked && a.billingModel === "ADHOC_HOURLY" && (
                  <div className="mt-3 pl-7 flex items-center gap-2 text-xs">
                    <span className="text-slate-600 font-medium">Hours:</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={currentQty}
                      onChange={(e) =>
                        setAddOnQuantities((prev) => ({
                          ...prev,
                          [a.id]: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                        }))
                      }
                      className="w-20 rounded border border-slate-300 px-2 py-1 text-xs font-semibold bg-white"
                    />
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <div className="mt-6 flex justify-between">
          <button type="button" onClick={handleBack} className="text-slate-600 px-4 py-2 hover:bg-slate-100 rounded-md transition-colors">Back</button>
          <button type="button" onClick={handleNext} className="bg-amber-500 text-white px-6 py-2 rounded-md font-semibold hover:bg-amber-600 transition-colors">Next</button>
        </div>
      </div>
    )
  }

  if (step === 5) {
    return (
      <div className="bg-white p-6 rounded-xl border border-slate-200">
        <h2 className="text-xl font-semibold mb-4 text-slate-900">Step 5: Select Start Date</h2>
        <div className="max-w-xs">
          <label className="block text-sm font-medium text-slate-700 mb-2">Requested Start Date</label>
          <input
            type="date"
            value={startDateStr}
            onChange={(e) => setStartDateStr(e.target.value)}
            className="w-full border border-slate-300 rounded-md shadow-sm p-3 focus:border-amber-500 focus:ring-amber-500"
          />
        </div>

        <div className="mt-6 p-4 bg-slate-50 rounded-lg border border-slate-100">
          <p className="text-sm text-slate-600">Based on your selected duration of {durationMonths} month(s), your calculated inclusive end date will be:</p>
          <p className="font-semibold text-slate-900 mt-2">{formatCalendarUTC(endDate)}</p>
        </div>

        <div className="mt-6 flex justify-between">
          <button type="button" onClick={handleBack} className="text-slate-600 px-4 py-2 hover:bg-slate-100 rounded-md transition-colors">Back</button>
          <button type="button" disabled={!parsedStartValid} onClick={handleNext} className="bg-amber-500 text-white px-6 py-2 rounded-md font-semibold hover:bg-amber-600 transition-colors disabled:opacity-50">Review</button>
        </div>
      </div>
    )
  }

  // REVIEW STEP
  return (
    <div className="bg-white p-6 rounded-xl border border-slate-200">
      <h2 className="text-xl font-bold mb-6 text-slate-900 border-b pb-4">Renewal Review</h2>

      {submitError && (
        <div className="mb-6 p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-sm flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-2 flex-1">
            <p className="font-medium">{submitError}</p>
            {errorCode === "UNAUTHORIZED" && (
              <Link
                href="/login?callbackUrl=%2Fdashboard%2Frenew"
                className="inline-block text-xs font-semibold px-3 py-1.5 bg-[#091329] text-white rounded-md hover:bg-[#162850]"
              >
                Sign In to Continue
              </Link>
            )}
            {errorCode === "DUPLICATE_ACTIVE_RENEWAL" && (
              <Link
                href="/dashboard"
                className="inline-block text-xs font-semibold px-3 py-1.5 bg-[#091329] text-white rounded-md hover:bg-[#162850]"
              >
                View Pending Request on Dashboard
              </Link>
            )}
          </div>
        </div>
      )}

      <div className="space-y-4 mb-8">
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <span className="text-slate-600 font-medium">Package:</span>
          <span className="text-slate-900 font-semibold">{selectedPlan?.name}</span>
        </div>
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <span className="text-slate-600 font-medium">Variant:</span>
          <span className="text-slate-900 font-semibold">{variantType}</span>
        </div>
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <span className="text-slate-600 font-medium">Duration:</span>
          <span className="text-slate-900 font-semibold">{durationMonths} Months</span>
        </div>
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <span className="text-slate-600 font-medium">Start Date:</span>
          <span className="text-slate-900 font-semibold">{formatCalendarUTC(startDate)}</span>
        </div>
        <div className="flex justify-between border-b border-slate-100 pb-2">
          <span className="text-slate-600 font-medium">End Date:</span>
          <span className="text-slate-900 font-semibold">{formatCalendarUTC(endDate)}</span>
        </div>

        {selectedAddOnIds.length > 0 && (
          <div className="border-b border-slate-100 pb-2">
            <span className="text-slate-600 font-medium block mb-2">Add-ons:</span>
            <ul className="pl-4">
              {selectedAddOnIds.map((id) => {
                const a = addOns.find((x) => x.id === id)
                const subDetail =
                  a?.billingModel === "RECURRING_DURATION"
                    ? ` (${addOnDurations[id] || a?.durationOptions?.[0]?.durationMonths || 1} Month(s))`
                    : a?.billingModel === "ADHOC_HOURLY"
                    ? ` (${addOnQuantities[id] || 1} Hour(s))`
                    : ""
                return (
                  <li key={id} className="text-slate-900 text-sm font-semibold mb-1 flex justify-between">
                    <span>{a?.name}{subDetail}</span>
                    <span>₹{getSelectedAddOnPrice(a).toLocaleString("en-IN")}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <div className="pt-4 flex justify-between items-center text-lg">
          <span className="font-bold text-slate-900">Package Base Price</span>
          <span className="font-bold text-slate-900">
            {selectedDuration ? `₹${Number(selectedDuration.documentedTotal).toLocaleString("en-IN")}` : "---"}
          </span>
        </div>
        {selectedAddOnTotal > 0 && (
          <div className="flex justify-between items-center text-sm text-slate-600">
            <span>Selected Add-ons</span>
            <span className="font-semibold">+ ₹{selectedAddOnTotal.toLocaleString("en-IN")}</span>
          </div>
        )}
      </div>

      <div className="bg-amber-50 p-4 rounded-lg border border-amber-200 mb-6">
        <p className="text-amber-800 text-sm font-medium">
          Payment step is currently deferred. Clicking below will submit your renewal request for admin approval.
        </p>
      </div>

      <div className="flex justify-between">
        <button type="button" onClick={handleBack} disabled={isSubmitting} className="text-slate-600 px-4 py-2 hover:bg-slate-100 rounded-md transition-colors disabled:opacity-50">Back</button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isSubmitting || !selectedDuration}
          className="bg-emerald-600 text-white px-8 py-3 rounded-md font-bold hover:bg-emerald-700 transition-colors disabled:opacity-50"
        >
          {isSubmitting ? "Submitting..." : "Submit Renewal Request"}
        </button>
      </div>
    </div>
  )
}
