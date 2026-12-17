"use server"

import { auth } from "@/auth"
import { db } from "@/lib/db"
import { submitOfflinePayment } from "@/lib/services/payment"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { AuthorizationService } from "@/lib/services/authorization"
import { PERMISSIONS } from "@/lib/auth/permissions"
import { RateLimitService } from '@/lib/services/rate-limit'

export async function processOfflinePayment(
  invoiceId: string,
  renewalRequestId: string | null,
  amount: number,
  reference: string
) {
  const session = await auth()
  if (!session?.user?.id) {
    throw new Error("Unauthorized")
  }

  await RateLimitService.checkLimit('FINANCIAL')

  // Submit offline payment
  await submitOfflinePayment(
    session.user.id,
    invoiceId,
    renewalRequestId || null,
    amount,
    reference
  )

  // Redirect to dedicated payment confirmation page
  revalidatePath("/dashboard")
  redirect(`/checkout/${encodeURIComponent(invoiceId)}/confirmation?mode=offline`)
}

// Admin Server Actions for Payment Verification
export async function getPendingPayments() {
  const session = await auth()
  if (!session?.user?.id) {
    throw new Error("Unauthorized")
  }

  const authorized = await AuthorizationService.can(session.user.id, PERMISSIONS.PAYMENT_VIEW, session.user.email)
  if (!authorized) {
    throw new Error("Forbidden")
  }

  return db.payment.findMany({
    where: { status: "VERIFICATION_PENDING" },
    include: {
      user: {
        select: {
          name: true,
          email: true,
          memberProfile: { select: { memberId: true } },
        },
      },
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          referenceNumber: true,
          status: true,
          issueDate: true,
        },
      },
      renewalRequest: { select: { planName: true, variantType: true, durationMonths: true } }
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })
}

export async function getPaymentById(id: string) {
  const session = await auth()
  if (!session?.user?.id) throw new Error("Unauthorized")
  const authorized = await AuthorizationService.can(session.user.id, PERMISSIONS.PAYMENT_VIEW, session.user.email)
  if (!authorized) throw new Error("Forbidden")
  return await db.payment.findUnique({
    where: { id },
    include: {
      user: { include: { memberProfile: true } },
      invoice: { include: { lineItems: true } },
      renewalRequest: { include: { carePlan: true } },
      verifiedBy: true,
      receipt: true,
    },
  })
}

export async function resendPaymentConfirmationEmailAction(paymentId: string) {
  const session = await auth()
  if (!session?.user?.id) throw new Error("Unauthorized")

  const authorized =
    (await AuthorizationService.can(session.user.id, PERMISSIONS.PAYMENT_VERIFY, session.user.email)) ||
    (await AuthorizationService.can(session.user.id, PERMISSIONS.PAYMENT_VIEW, session.user.email))

  if (!authorized) throw new Error("Forbidden: Administrator privilege required")

  const { notificationService } = await import('@/lib/services/notification')
  const result = await notificationService.resendPaymentConfirmation(paymentId)

  if (!result.success) {
    throw new Error(result.error || 'Failed to resend confirmation email')
  }

  const { revalidatePath } = await import('next/cache')
  revalidatePath(`/admin/payments/${paymentId}`)
  revalidatePath('/admin/payments')

  return { success: true, message: 'Confirmation email and receipt resent successfully.' }
}
