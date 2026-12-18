"use server"

import { auth } from "@/auth"
import { db } from "@/lib/db"
import { logger } from "@/lib/logger"
import { revalidatePath } from "next/cache"
import { notificationService } from "@/lib/services/notification"
import { RateLimitError, RateLimitService } from "@/lib/services/rate-limit"
import {
  RenewalSubmissionService,
  SubmitRenewalResult,
} from "@/lib/services/renewal-submission"

export async function getUserSubscription(preferredSubscriptionId?: string | null) {
  const session = await auth()
  if (!session?.user?.id) return null

  return RenewalSubmissionService.getAuthoritativeSubscriptionForUser(
    session.user.id,
    preferredSubscriptionId
  )
}

export async function getEmergencyContact() {
  const session = await auth()
  if (!session?.user?.id) return null

  return db.emergencyContact.findUnique({
    where: { userId: session.user.id }
  })
}

export async function updateEmergencyContact(formData: FormData) {
  const session = await auth()
  if (!session?.user?.id) throw new Error("Unauthorized")
  await RateLimitService.checkLimit('ADMINISTRATIVE')

  const fullName = formData.get("fullName") as string
  const relationship = formData.get("relationship") as string
  const phone = formData.get("phone") as string
  const alternatePhone = formData.get("alternatePhone") as string || null
  const email = formData.get("email") as string || null
  const address = formData.get("address") as string || null
  const notes = formData.get("notes") as string || null

  await db.emergencyContact.upsert({
    where: { userId: session.user.id },
    update: { fullName, relationship, phone, alternatePhone, email, address, notes },
    create: { userId: session.user.id, fullName, relationship, phone, alternatePhone, email, address, notes }
  })

  revalidatePath('/dashboard/emergency-contact')
}

export async function submitFeedback(formData: FormData) {
  const session = await auth()
  if (!session?.user?.id) throw new Error("Unauthorized")
  await RateLimitService.checkLimit('PUBLIC_FORMS') // Or ADMINISTRATIVE

  const category = formData.get("category") as string
  const rating = parseInt(formData.get("rating") as string, 10)
  const message = formData.get("message") as string

  await db.feedback.create({
    data: {
      userId: session.user.id,
      category,
      rating,
      message
    }
  })

  revalidatePath('/dashboard/feedback')
}

export async function submitRenewalRequest(
  formData: FormData
): Promise<Omit<Extract<SubmitRenewalResult, { success: true }>, "createdRequest"> | Extract<SubmitRenewalResult, { success: false }>> {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return {
        success: false,
        code: "UNAUTHORIZED",
        error: "Your session has expired or you are signed out. Please sign in again to submit your renewal request.",
      }
    }

    try {
      await RateLimitService.checkLimit('FINANCIAL')
    } catch (rateErr) {
      if (rateErr instanceof RateLimitError) {
        return {
          success: false,
          code: "RATE_LIMIT",
          error: "Too many submission attempts. Please wait a minute and try again.",
        }
      }
    }

    const carePlanId = String(formData.get("carePlanId") || "").trim()
    const variantType = String(formData.get("variantType") || "").trim()
    const durationMonths = parseInt(String(formData.get("durationMonths") || "0"), 10)
    const requestedStartDate = String(formData.get("requestedStartDate") || "").trim()
    const subscriptionIdRaw = formData.get("subscriptionId")
    const subscriptionId = typeof subscriptionIdRaw === "string" ? subscriptionIdRaw.trim() || null : null
    const addOnIds = formData.getAll("addOns").map((v) => String(v))
    const addOnSelectionsRaw = formData.get("addOnSelections")
    let addOnSelections: Array<{ addOnId: string; durationMonths?: number | null; quantity?: number | null }> = []
    if (typeof addOnSelectionsRaw === "string" && addOnSelectionsRaw.trim()) {
      try {
        const parsed = JSON.parse(addOnSelectionsRaw)
        if (Array.isArray(parsed)) addOnSelections = parsed
      } catch {
        addOnSelections = []
      }
    }

    const result = await RenewalSubmissionService.submitRenewalRequest({
      userId: session.user.id,
      carePlanId,
      variantType,
      durationMonths,
      requestedStartDate,
      addOnIds,
      addOnSelections,
      subscriptionId,
    })

    if (!result.success) {
      return result
    }

    // Fire notification AFTER transaction succeeds (non-blocking)
    notificationService.onRenewalSubmitted(result.createdRequest).catch((notifyErr) => {
      logger.warn("Renewal notification dispatch warning (non-fatal)", {
        renewalRequestId: result.renewalRequestId,
        error: notifyErr?.message || String(notifyErr),
      })
    })

    try {
      revalidatePath('/dashboard')
      revalidatePath('/dashboard/renew')
      revalidatePath('/admin/renewals')
    } catch {
      // Safe outside Next request scope
    }

    const { createdRequest: _ignored, ...safeClientResult } = result
    return safeClientResult
  } catch (error: any) {
    logger.error("Unhandled error in submitRenewalRequest action", {
      error: error?.message || "Unknown error",
    })
    return {
      success: false,
      code: "SERVER_ERROR",
      error: "We encountered an unexpected server error while submitting your renewal request. Please try again.",
    }
  }
}

export async function getActiveAddOns() {
  const { getAddOnCatalogCore } = await import('@/lib/services/add-ons/catalog')
  const { addOns } = await getAddOnCatalogCore({ includeInactive: false, publicOnly: true }, db)
  return addOns.map((a: any) => ({
    id: a.id,
    slug: a.slug || '',
    name: a.name,
    description: a.description,
    billingModel: a.billingModel,
    taxMode: a.taxMode,
    defaultHours: a.defaultHours ?? null,
    price: Number(a.price || 0),
    active: Boolean(a.active),
    durationOptions: (a.options || []).map((o: any) => ({
      id: o.id,
      label:
        o.durationMonths > 0
          ? `${o.durationMonths} Month${o.durationMonths > 1 ? 's' : ''}`
          : o.hoursIncluded
          ? `${o.hoursIncluded} Hour${o.hoursIncluded > 1 ? 's' : ''}`
          : 'Standard',
      durationMonths: o.durationMonths ?? 0,
      hoursIncluded: o.hoursIncluded ?? null,
      basePrice: Number(o.storedBaseAmount || 0),
      taxRate: Number(o.storedTaxRate || 0),
      totalPrice: Number(o.storedTotalAmount || 0),
      isActive: Boolean(o.active),
    })),
  }))
}

export async function getFeedbackHistory() {
  const session = await auth()
  if (!session?.user?.id) return []

  return db.feedback.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: 'desc' }
  })
}
export async function getUserRenewalState(preferredSubscriptionId?: string | null) {
  const session = await auth()
  if (!session?.user?.id) return null

  return RenewalSubmissionService.getActiveRenewalStateForUser(
    session.user.id,
    preferredSubscriptionId
  )
}

export async function getMembershipHistory() {
  const session = await auth()
  if (!session?.user?.id) return []

  return db.subscription.findMany({
    where: { userId: session.user.id },
    include: {
      carePlan: true,
      customPlan: true
    },
    orderBy: { createdAt: 'desc' }
  })
}

export async function getMemberDocuments() {
  const session = await auth()
  if (!session?.user?.id) return { invoices: [], receipts: [], documents: [] }

  const invoices = await db.invoice.findMany({
    where: { userId: session.user.id, invoiceNumber: { not: null } },
    orderBy: { issueDate: 'desc' }
  })

  const receipts = await db.receipt.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: 'desc' }
  })
  
  const documents = await db.memberDocument.findMany({
    where: { userId: session.user.id, visibility: "PRIVATE", status: "ACTIVE" },
    orderBy: { createdAt: 'desc' }
  })

  return { invoices, receipts, documents }
}
