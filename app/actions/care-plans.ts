'use server'

import { z } from 'zod'
import { carePricingService, carePlanLookupSchema } from '@/lib/services/care-plans'

/**
 * Public server action — no authentication required.
 * Guests can look up documented prices by submitting identifiers only.
 * The server ALWAYS resolves the authoritative price from the database.
 * Client-submitted price/GST/total are IGNORED.
 */
import { RateLimitService } from '@/lib/services/rate-limit'

export async function getCarePlanPrice(formData: FormData) {
  try {
    await RateLimitService.checkLimit('PUBLIC_PRICING')
    const raw = {
      planSlug: formData.get('planSlug') as string,
      variantType: formData.get('variantType') as string,
      months: Number(formData.get('months')),
    }

    const parsed = carePlanLookupSchema.safeParse(raw)
    if (!parsed.success) {
      return { success: false, error: 'Invalid selection. Please choose a valid plan, variant, and duration.' }
    }

    const result = await carePricingService.lookupPrice(parsed.data)
    return { success: true, data: result }
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.startsWith('PLAN_NOT_FOUND') ||
          error.message.startsWith('VARIANT_NOT_FOUND') ||
          error.message.startsWith('DURATION_NOT_FOUND')) {
        return { success: false, error: 'The selected care plan configuration is not available.' }
      }
    }
    return { success: false, error: 'Unable to retrieve pricing information. Please try again.' }
  }
}

/**
 * Public server action — returns the full active care plan catalog.
 * Used by the membership page to display database-backed pricing.
 * No authentication required.
 */
export async function getCarePlanCatalog() {
  try {
    const catalog = await carePricingService.getCatalog()
    return { success: true, data: catalog }
  } catch (error) {
    return { success: false, error: 'Unable to load care plan catalog.' }
  }
}

export interface PublicSelectedAddOnInput {
  addOnIdOrSlug: string
  durationMonths?: number | null
  quantity?: number | null
}

/**
 * Authoritative public server action for Dynamic Price Calculator.
 * Combines CarePlan documented pricing (unchanged) with selected Add-On pricing
 * using server-side catalog & company GST settings. Ignores any client totals.
 */
export async function calculatePublicPlanAndAddOnsAction(input: {
  planSlug: string
  variantType: string
  months: number
  addOns?: PublicSelectedAddOnInput[]
}) {
  try {
    await RateLimitService.checkLimit('PUBLIC_PRICING')

    const parsed = carePlanLookupSchema.safeParse({
      planSlug: input.planSlug,
      variantType: input.variantType,
      months: Number(input.months),
    })

    if (!parsed.success) {
      return {
        success: false as const,
        error: 'Invalid selection. Please choose a valid plan, variant, and duration.',
      }
    }

    const plan = await carePricingService.lookupPrice(parsed.data)
    const { db } = await import('@/lib/db')
    const { getCompanyTaxConfig, roundCurrency } = await import('@/lib/services/add-ons/tax-config')
    const { previewAddOnQuoteCore } = await import('@/lib/services/add-ons/purchases')

    const taxConfig = await getCompanyTaxConfig(db)

    // Deduplicate by addOnIdOrSlug
    const deduped = new Map<string, PublicSelectedAddOnInput>()
    for (const item of input.addOns || []) {
      const key = String(item?.addOnIdOrSlug || '').trim()
      if (key) deduped.set(key, item)
    }

    const addOnItems: Array<{
      addOnId: string
      slug: string | null
      name: string
      billingModel: string
      durationMonths: number | null
      quantity: number
      hoursIncluded: number | null
      baseAmount: number
      taxRate: number
      taxAmount: number
      totalAmount: number
      isGstTaxInvoice: boolean
    }> = []

    let addOnsBaseTotal = 0
    let addOnsTaxTotal = 0
    let addOnsGrandTotal = 0

    for (const reqItem of deduped.values()) {
      const q = await previewAddOnQuoteCore(
        {
          addOnIdOrSlug: reqItem.addOnIdOrSlug,
          durationMonths: reqItem.durationMonths ?? undefined,
          quantity: reqItem.quantity ?? 1,
        },
        db
      )
      if (!q.success) {
        return { success: false as const, error: q.error }
      }
      const hoursIncluded =
        q.option.hoursIncluded !== null && q.option.hoursIncluded !== undefined
          ? roundCurrency(Number(q.option.hoursIncluded) * q.quantity)
          : q.addOn.defaultHours
          ? roundCurrency(Number(q.addOn.defaultHours) * q.quantity)
          : null

      addOnItems.push({
        addOnId: q.addOn.id,
        slug: q.addOn.slug || null,
        name: q.addOn.name,
        billingModel: q.addOn.billingModel,
        durationMonths:
          q.addOn.billingModel === 'RECURRING_DURATION' ? q.option.durationMonths : null,
        quantity: q.quantity,
        hoursIncluded,
        baseAmount: q.quote.baseAmount,
        taxRate: q.quote.taxRate,
        taxAmount: q.quote.taxAmount,
        totalAmount: q.quote.totalAmount,
        isGstTaxInvoice: q.quote.isGstTaxInvoice,
      })

      addOnsBaseTotal = roundCurrency(addOnsBaseTotal + q.quote.baseAmount)
      addOnsTaxTotal = roundCurrency(addOnsTaxTotal + q.quote.taxAmount)
      addOnsGrandTotal = roundCurrency(addOnsGrandTotal + q.quote.totalAmount)
    }

    const combinedTotal = roundCurrency(plan.documentedTotal + addOnsGrandTotal)

    return {
      success: true as const,
      plan,
      addOns: addOnItems,
      addOnsBaseTotal,
      addOnsTaxTotal,
      addOnsGrandTotal,
      combinedTotal,
      taxConfig: {
        gstRegistered: taxConfig.gstRegistered,
        gstRatePercent: taxConfig.gstRatePercent,
        gstReviewStatus: taxConfig.gstReviewStatus,
      },
    }
  } catch (error) {
    if (error instanceof Error) {
      if (
        error.message.startsWith('PLAN_NOT_FOUND') ||
        error.message.startsWith('VARIANT_NOT_FOUND') ||
        error.message.startsWith('DURATION_NOT_FOUND')
      ) {
        return {
          success: false as const,
          error: 'The selected care plan configuration is not available.',
        }
      }
    }
    return {
      success: false as const,
      error: 'Unable to retrieve pricing information. Please try again.',
    }
  }
}
