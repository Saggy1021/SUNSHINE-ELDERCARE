import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import {
  OFFICIAL_COMPANY_ADDRESS,
  OFFICIAL_COMPANY_CONTACT_EMAIL,
  OFFICIAL_COMPANY_PHONE,
} from '@/lib/config/business-data'

function formatRs(val: unknown): string {
  const num = Number(val || 0)
  return `Rs. ${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function asciiSafe(text: string | null | undefined): string {
  if (!text) return ''
  return String(text).replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim()
}

export class PdfService {
  async generateInvoicePdf(invoice: any): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.create()
    const page = pdfDoc.addPage([595.28, 841.89]) // A4 size
    const { width, height } = page.getSize()

    const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
    const brandColor = rgb(0.11, 0.24, 0.38)
    const muted = rgb(0.4, 0.4, 0.4)

    const isGstInvoice = Boolean(invoice.isGstTaxInvoice && invoice.gstinSnapshot)
    const docHeading = isGstInvoice ? 'TAX INVOICE' : 'SERVICE INVOICE'

    // Brand Header
    page.drawText('SUNSHINE ELDERCARE', { x: 50, y: height - 48, size: 20, font: boldFont, color: brandColor })
    page.drawText(docHeading, { x: width - 195, y: height - 48, size: 17, font: boldFont, color: brandColor })

    page.drawText(asciiSafe(OFFICIAL_COMPANY_ADDRESS), { x: 50, y: height - 66, size: 8.5, font, color: muted })
    page.drawText(
      asciiSafe(`${OFFICIAL_COMPANY_CONTACT_EMAIL} | ${OFFICIAL_COMPANY_PHONE}`),
      { x: 50, y: height - 79, size: 8.5, font, color: muted }
    )
    if (isGstInvoice && invoice.gstinSnapshot) {
      page.drawText(`GSTIN: ${asciiSafe(invoice.gstinSnapshot)}`, { x: 50, y: height - 92, size: 9, font: boldFont })
    }

    page.drawLine({ start: { x: 50, y: height - 104 }, end: { x: width - 50, y: height - 104 }, thickness: 1, color: rgb(0.85, 0.85, 0.85) })

    // Invoice & Payment Metadata
    const invNo = asciiSafe(invoice.invoiceNumber || invoice.referenceNumber)
    const issueDateStr = new Date(invoice.issueDate || invoice.createdAt).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    const verifiedPayment = Array.isArray(invoice.payments) ? invoice.payments[0] : null
    const payRef = asciiSafe(
      invoice.paymentReference || verifiedPayment?.reference || verifiedPayment?.providerRef || 'N/A'
    )

    page.drawText(`Invoice Number: ${invNo}`, { x: 50, y: height - 124, size: 10.5, font: boldFont })
    page.drawText(`Invoice Date: ${issueDateStr}`, { x: 50, y: height - 140, size: 10, font })
    page.drawText(`Payment Status: ${asciiSafe(invoice.paymentStatus)}`, { x: width - 210, y: height - 124, size: 10, font: boldFont })
    page.drawText(`Payment Ref: ${payRef.slice(0, 28)}`, { x: width - 210, y: height - 140, size: 9.5, font })

    // Member / Customer Details
    const profile = invoice.user?.memberProfile
    const memberName = asciiSafe(
      invoice.customerName ||
        (profile ? `${profile.salutation || ''} ${profile.firstName} ${profile.lastName}` : invoice.user?.name) ||
        'Member'
    )
    const memberId = asciiSafe(profile?.memberId || invoice.userId)
    const address = asciiSafe(invoice.customerAddress || profile?.serviceAddress || '')

    page.drawText('BILL TO:', { x: 50, y: height - 172, size: 10, font: boldFont, color: brandColor })
    page.drawText(`Member Name: ${memberName}`, { x: 50, y: height - 188, size: 10, font })
    page.drawText(`Member ID: ${memberId}`, { x: 50, y: height - 203, size: 10, font })
    if (invoice.customerEmail || invoice.user?.email) {
      page.drawText(`Email: ${asciiSafe(invoice.customerEmail || invoice.user?.email)}`, { x: 50, y: height - 218, size: 9.5, font, color: muted })
    }
    if (address) {
      page.drawText(`Address: ${address.slice(0, 75)}`, { x: 50, y: height - 233, size: 9, font, color: muted })
    }

    // Line Items Table Header
    const tableTop = height - 262
    page.drawLine({ start: { x: 50, y: tableTop }, end: { x: width - 50, y: tableTop }, thickness: 1 })
    page.drawText('Service / Description', { x: 50, y: tableTop - 16, size: 10, font: boldFont })
    page.drawText('Qty', { x: width - 220, y: tableTop - 16, size: 10, font: boldFont })
    page.drawText('Amount', { x: width - 135, y: tableTop - 16, size: 10, font: boldFont })
    page.drawLine({ start: { x: 50, y: tableTop - 25 }, end: { x: width - 50, y: tableTop - 25 }, thickness: 1 })

    let currentY = tableTop - 44
    const lineItems = Array.isArray(invoice.lineItems) ? invoice.lineItems : []
    for (const item of lineItems) {
      const desc = asciiSafe(item.description).slice(0, 56)
      page.drawText(desc, { x: 50, y: currentY, size: 10, font: boldFont })
      page.drawText(String(item.quantity ?? 1), { x: width - 215, y: currentY, size: 10, font })
      page.drawText(formatRs(item.lineTotal), { x: width - 145, y: currentY, size: 10, font })
      currentY -= 16

      const metaParts: string[] = []
      if (item.durationMonths) metaParts.push(`Duration: ${item.durationMonths} Month(s)`)
      if (item.variantType && item.variantType !== 'ADDON') metaParts.push(`Type: ${asciiSafe(item.variantType)}`)
      if (Number(item.taxRateApplied || 0) > 0 && isGstInvoice) {
        metaParts.push(`GST ${Number(item.taxRateApplied)}%: ${formatRs(item.taxAmount)}`)
      }
      if (metaParts.length > 0) {
        page.drawText(metaParts.join(' | ').slice(0, 82), { x: 50, y: currentY, size: 8.5, font, color: muted })
        currentY -= 14
      }
      if (item.discountNote) {
        page.drawText(asciiSafe(item.discountNote).slice(0, 85), { x: 50, y: currentY, size: 8.5, font, color: muted })
        currentY -= 15
      }
      currentY -= 4
    }

    // Totals Section
    currentY -= 10
    page.drawLine({ start: { x: width - 280, y: currentY }, end: { x: width - 50, y: currentY }, thickness: 1 })
    currentY -= 18

    if (invoice.subtotal !== null && invoice.subtotal !== undefined) {
      page.drawText('Base Amount:', { x: width - 270, y: currentY, size: 10, font })
      page.drawText(formatRs(invoice.subtotal), { x: width - 145, y: currentY, size: 10, font })
      currentY -= 16
    }

    const taxNum = Number(invoice.taxAmount || 0)
    if (isGstInvoice && taxNum > 0) {
      page.drawText('GST (18%):', { x: width - 270, y: currentY, size: 10, font })
      page.drawText(formatRs(taxNum), { x: width - 145, y: currentY, size: 10, font })
      currentY -= 16
    } else if (invoice.taxTreatmentNote) {
      page.drawText(asciiSafe(invoice.taxTreatmentNote).slice(0, 62), {
        x: 50,
        y: currentY,
        size: 8.5,
        font,
        color: muted,
      })
      currentY -= 16
    }

    page.drawText('Total Payable:', { x: width - 270, y: currentY, size: 12.5, font: boldFont, color: brandColor })
    page.drawText(formatRs(invoice.total), { x: width - 145, y: currentY, size: 12.5, font: boldFont, color: brandColor })

    // Terms & Conditions Footer
    page.drawLine({ start: { x: 50, y: 112 }, end: { x: width - 50, y: 112 }, thickness: 0.75, color: rgb(0.85, 0.85, 0.85) })
    page.drawText('Terms & Conditions:', { x: 50, y: 97, size: 8.5, font: boldFont, color: muted })
    page.drawText('1. Duration add-ons operate independently of primary membership validity.', { x: 50, y: 84, size: 8, font, color: muted })
    page.drawText('2. Hour-based add-on balances are deducted strictly upon verified visit completion.', { x: 50, y: 73, size: 8, font, color: muted })
    page.drawText('3. This is a system-generated invoice from Sunshine Eldercare and requires no signature.', { x: 50, y: 62, size: 8, font, color: muted })

    const pdfBytes = await pdfDoc.save()
    return pdfBytes
  }
}

export const pdfService = new PdfService()
