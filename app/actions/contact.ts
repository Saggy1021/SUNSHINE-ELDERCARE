'use server'

import { z } from 'zod'
import { db } from '@/lib/db'
import { notificationService } from '@/lib/services/notification'
import { RateLimitService } from '@/lib/services/rate-limit'

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.'),
  email: z.string().trim().email('Please enter a valid email address.'),
  phone: z
    .string()
    .trim()
    .min(10, 'Please enter a valid 10-digit Indian phone number.')
    .max(16, 'Phone number is too long.')
    .regex(/^[+0-9\-\s()]+$/, 'Phone number contains invalid characters.'),
  message: z.string().trim().min(10, 'Message must be at least 10 characters.'),
})

const newsletterSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
})

export async function submitContactForm(formData: FormData) {
  try {
    await RateLimitService.checkLimit('PUBLIC_FORMS')
    const data = {
      name: String(formData.get('name') || ''),
      email: String(formData.get('email') || ''),
      phone: String(formData.get('phone') || ''),
      message: String(formData.get('message') || ''),
    }

    const validatedData = contactSchema.parse(data)

    const inquiry = await db.inquiry.create({
      data: {
        fullName: validatedData.name,
        email: validatedData.email,
        phone: validatedData.phone,
        message: validatedData.message,
        status: 'NEW',
      },
    })

    notificationService.onInquiryReceived(inquiry).catch(() => {})

    return { success: true }
  } catch (error: any) {
    console.error('Contact form submission failed:', error)
    if (error?.name === 'RateLimitError') {
      return { success: false, error: 'Too many requests. Please try again later.' }
    }
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues[0]?.message || 'Please check the highlighted fields.',
        errors: error.issues,
      }
    }
    return { success: false, error: 'Failed to send message. Please try again.' }
  }
}

export async function submitUpdatesSubscription(email: string) {
  try {
    await RateLimitService.checkLimit('PUBLIC_FORMS')
    const validated = newsletterSchema.parse({ email })

    const existing = await db.inquiry.findFirst({
      where: {
        email: validated.email,
        fullName: 'Newsletter & Care Updates Subscriber',
      },
      select: { id: true },
    })

    if (!existing) {
      await db.inquiry.create({
        data: {
          fullName: 'Newsletter & Care Updates Subscriber',
          email: validated.email,
          phone: 'Not Provided',
          message: 'Subscribed to Sunshine Eldercare community & eldercare updates.',
          status: 'NEW',
        },
      })
    }

    return { success: true }
  } catch (error: any) {
    console.error('Updates subscription failed:', error)
    if (error?.name === 'RateLimitError') {
      return { success: false, error: 'Too many requests. Please try again later.' }
    }
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0]?.message || 'Please enter a valid email address.' }
    }
    return { success: false, error: 'Could not subscribe right now. Please try again.' }
  }
}
