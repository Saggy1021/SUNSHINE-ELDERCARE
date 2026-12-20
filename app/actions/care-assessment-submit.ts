'use server'

import { z } from 'zod'
import { db } from '@/lib/db'
import { RateLimitError, RateLimitService } from '@/lib/services/rate-limit'

const indianPhoneSchema = z
  .string()
  .trim()
  .min(1, 'Phone number is required.')
  .refine(
    (val) => {
      const cleaned = val.replace(/[\s\-()]/g, '')
      return /^(\+91|91|0)?[6-9]\d{9}$/.test(cleaned)
    },
    { message: 'Please enter a valid 10-digit Indian mobile number (e.g. +91 98300 00000).' }
  )

const careAssessmentSchema = z.object({
  customerName: z.string().trim().min(2, 'Your name is required (minimum 2 characters).').max(120),
  elderName: z.string().trim().max(120).optional(),
  customerPhone: indianPhoneSchema,
  customerEmail: z.string().trim().email('Please enter a valid email address.').max(160),
  city: z.string().trim().max(120).optional(),
  urgency: z.enum(['routine', 'soon', 'immediate']).default('routine'),
  requirements: z
    .string()
    .trim()
    .min(10, 'Please describe the care requirements in at least 10 characters.')
    .max(3000),
})

export interface CareAssessmentActionResult {
  success: boolean
  error?: string
  fieldErrors?: Partial<Record<'customerName' | 'customerPhone' | 'customerEmail' | 'requirements', string>>
}

export async function submitCareAssessmentAction(
  formData: FormData
): Promise<CareAssessmentActionResult> {
  try {
    await RateLimitService.checkLimit('PUBLIC_FORMS')
  } catch (err) {
    if (err instanceof RateLimitError) {
      return {
        success: false,
        error: 'Too many requests received from your network. Please wait a while and try again.',
      }
    }
    throw err
  }

  const parsed = careAssessmentSchema.safeParse({
    customerName: String(formData.get('customerName') ?? ''),
    elderName: String(formData.get('elderName') ?? '') || undefined,
    customerPhone: String(formData.get('customerPhone') ?? ''),
    customerEmail: String(formData.get('customerEmail') ?? ''),
    city: String(formData.get('city') ?? '') || undefined,
    urgency: String(formData.get('urgency') ?? 'routine') || 'routine',
    requirements: String(formData.get('requirements') ?? ''),
  })

  if (!parsed.success) {
    const flattened = parsed.error.flatten().fieldErrors
    const fieldErrors: CareAssessmentActionResult['fieldErrors'] = {}
    if (flattened.customerName?.[0]) fieldErrors.customerName = flattened.customerName[0]
    if (flattened.customerPhone?.[0]) fieldErrors.customerPhone = flattened.customerPhone[0]
    if (flattened.customerEmail?.[0]) fieldErrors.customerEmail = flattened.customerEmail[0]
    if (flattened.requirements?.[0]) fieldErrors.requirements = flattened.requirements[0]

    return {
      success: false,
      error:
        flattened.customerName?.[0] ||
        flattened.customerPhone?.[0] ||
        flattened.customerEmail?.[0] ||
        flattened.requirements?.[0] ||
        'Please review the highlighted fields and try again.',
      fieldErrors,
    }
  }

  try {
    await db.careAssessment.create({
      data: {
        customerName: parsed.data.customerName,
        customerPhone: parsed.data.customerPhone,
        customerEmail: parsed.data.customerEmail,
        elderName: parsed.data.elderName || null,
        city: parsed.data.city || null,
        urgency: parsed.data.urgency,
        requirements: parsed.data.requirements,
        status: 'NEW',
      },
    })

    return { success: true }
  } catch (err) {
    console.error('[CareAssessment] Failed to save assessment:', err)
    return {
      success: false,
      error: 'Unable to save your care assessment right now. Please try again or call our team directly.',
    }
  }
}
