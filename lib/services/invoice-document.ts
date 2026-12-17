import { db } from "../db";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import {
  OFFICIAL_COMPANY_ADDRESS,
  OFFICIAL_COMPANY_CONTACT_EMAIL,
  OFFICIAL_COMPANY_PHONE,
} from "../config/business-data";
function formatINR(amount: number): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `INR ${formatted}`;
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

export class InvoiceDocumentService {
  /**
   * Generates a final PDF document from the immutable invoice snapshot.
   */
  static async generateInvoicePdf(invoiceId: string): Promise<Uint8Array> {
    const invoice = await db.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        lineItems: true,
        user: {
          select: {
            name: true,
            email: true,
            memberProfile: { select: { memberId: true, firstName: true, lastName: true } },
          },
        },
        payments: {
          where: { status: "VERIFIED" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { reference: true, providerRef: true },
        },
      },
    });

    if (!invoice) throw new Error("Invoice not found");

    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([595.28, 841.89]); // A4
    const { width, height } = page.getSize();
    
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    // Styling
    const brandColor = rgb(0.12, 0.22, 0.38); // Navy
    const isGstInvoice = Boolean(invoice.isGstTaxInvoice && invoice.gstinSnapshot);
    const headingLabel = isGstInvoice ? 'TAX INVOICE' : 'SERVICE INVOICE';
    
    // Header
    page.drawText('SUNSHINE ELDERCARE', { x: 50, y: height - 50, size: 22, font: boldFont, color: brandColor });
    page.drawText(headingLabel, { x: width - 185, y: height - 50, size: 16, font: boldFont, color: brandColor });
    
    // Business Info
    page.drawText(OFFICIAL_COMPANY_ADDRESS, { x: 50, y: height - 70, size: 9, font });
    page.drawText(`${OFFICIAL_COMPANY_CONTACT_EMAIL} | ${OFFICIAL_COMPANY_PHONE}`, { x: 50, y: height - 85, size: 9.5, font });
    if (isGstInvoice && invoice.gstinSnapshot) {
      page.drawText(`GSTIN: ${invoice.gstinSnapshot}`, { x: 50, y: height - 99, size: 9, font: boldFont });
    }

    const payRef = invoice.paymentReference || invoice.payments?.[0]?.reference || invoice.payments?.[0]?.providerRef || 'N/A';

    // Invoice Details
    page.drawText(`Invoice Number: ${invoice.invoiceNumber || invoice.referenceNumber}`, { x: width - 220, y: height - 85, size: 9.5, font: boldFont });
    page.drawText(`Issue Date: ${formatDate(invoice.issueDate)}`, { x: width - 220, y: height - 100, size: 9.5, font });
    page.drawText(`Status: ${invoice.paymentStatus}`, { x: width - 220, y: height - 115, size: 9.5, font });
    page.drawText(`Payment Ref: ${String(payRef).slice(0, 26)}`, { x: width - 220, y: height - 130, size: 9, font });

    // Customer Snapshot
    const yCustomer = height - 155;
    const memberIdLabel = invoice.user?.memberProfile?.memberId || invoice.userId;
    page.drawText('BILLED TO:', { x: 50, y: yCustomer, size: 10, font: boldFont });
    page.drawText(`${invoice.customerName || invoice.user.name || 'Member'} (ID: ${memberIdLabel})`, { x: 50, y: yCustomer - 15, size: 10, font });
    if (invoice.customerEmail) page.drawText(invoice.customerEmail, { x: 50, y: yCustomer - 30, size: 10, font });
    if (invoice.customerAddress) page.drawText(invoice.customerAddress.substring(0, 60), { x: 50, y: yCustomer - 45, size: 9.5, font });

    // Line Items Header
    const tableTop = yCustomer - 90;
    page.drawLine({ start: { x: 50, y: tableTop }, end: { x: width - 50, y: tableTop }, thickness: 1 });
    page.drawText('Description', { x: 50, y: tableTop - 15, size: 10, font: boldFont });
    page.drawText('Amount', { x: width - 100, y: tableTop - 15, size: 10, font: boldFont });
    page.drawLine({ start: { x: 50, y: tableTop - 25 }, end: { x: width - 50, y: tableTop - 25 }, thickness: 1 });

    // Line Items
    let yPos = tableTop - 45;
    for (const item of invoice.lineItems) {
      page.drawText(item.description.substring(0, 60), { x: 50, y: yPos, size: 10, font });
      page.drawText(formatINR(item.lineTotal.toNumber()), { x: width - 100, y: yPos, size: 10, font });
      
      if (item.discountNote) {
        yPos -= 15;
        page.drawText(item.discountNote, { x: 50, y: yPos, size: 9, font, color: rgb(0.4, 0.4, 0.4) });
      }
      yPos -= 20;
    }

    // Totals
    page.drawLine({ start: { x: width - 200, y: yPos }, end: { x: width - 50, y: yPos }, thickness: 1 });
    yPos -= 20;
    if (invoice.subtotal) {
      page.drawText('Base Amount:', { x: width - 220, y: yPos, size: 10, font });
      page.drawText(formatINR(invoice.subtotal.toNumber()), { x: width - 110, y: yPos, size: 10, font });
      yPos -= 15;
    }
    if (isGstInvoice && invoice.taxAmount && invoice.taxAmount.toNumber() > 0) {
      page.drawText('GST (18%):', { x: width - 220, y: yPos, size: 10, font });
      page.drawText(formatINR(invoice.taxAmount.toNumber()), { x: width - 110, y: yPos, size: 10, font });
      yPos -= 15;
    } else if (invoice.taxTreatmentNote) {
      page.drawText(invoice.taxTreatmentNote.substring(0, 62), { x: 50, y: yPos, size: 8.5, font, color: rgb(0.4, 0.4, 0.4) });
      yPos -= 15;
    }
    
    page.drawText('Total:', { x: width - 220, y: yPos, size: 12, font: boldFont, color: brandColor });
    page.drawText(formatINR(invoice.total.toNumber()), { x: width - 110, y: yPos, size: 12, font: boldFont, color: brandColor });

    // Footer
    page.drawText('Thank you for choosing Sunshine Eldercare.', { x: 50, y: 50, size: 10, font, color: rgb(0.5, 0.5, 0.5) });
    page.drawText('This is a computer-generated document. No signature is required.', { x: 50, y: 35, size: 8, font, color: rgb(0.5, 0.5, 0.5) });

    return await pdfDoc.save();
  }
}
