import fs from "fs";
import path from "path";
import { PDFDocument, PDFFont, PDFPage, rgb, StandardFonts } from "pdf-lib";
import { PayslipSnapshot } from "./types";
import { formatINRCurrency } from "./calculator";

/**
 * Replaces characters unsupported by StandardFonts WinAnsi encoding (e.g. ₹ or em-dashes)
 * with clean ASCII/WinAnsi equivalents so pdf-lib never throws an encoding exception.
 */
function sanitizePdfText(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .replace(/₹/g, "INR ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
    .trim();
}

function drawTruncatedText(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    size: number;
    font: PDFFont;
    color?: ReturnType<typeof rgb>;
    maxWidth?: number;
  }
) {
  let clean = sanitizePdfText(text);
  if (options.maxWidth) {
    while (clean.length > 3 && options.font.widthOfTextAtSize(clean, options.size) > options.maxWidth) {
      clean = `${clean.slice(0, -4)}...`;
    }
  }
  page.drawText(clean, {
    x: options.x,
    y: options.y,
    size: options.size,
    font: options.font,
    color: options.color ?? rgb(0.08, 0.11, 0.16),
  });
}

function drawRightAlignedText(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  size: number,
  font: PDFFont,
  color = rgb(0.08, 0.11, 0.16)
) {
  const clean = sanitizePdfText(text);
  const w = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: rightX - w, y, size, font, color });
}

function formatDisplayDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

function tryLoadBrandLogoBytes(): Buffer | null {
  try {
    return fs.readFileSync(path.join(process.cwd(), "public", "images", "logo-new.png"));
  } catch {
    return null;
  }
}

/**
 * Generates an official, self-contained Sunshine Eldercare PDF Payslip from an immutable snapshot.
 */
export async function generatePayslipPdfBuffer(snapshot: PayslipSnapshot): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Payslip - ${sanitizePdfText(snapshot.employee.name)} - ${sanitizePdfText(snapshot.periodLabel)}`);
  pdfDoc.setAuthor(sanitizePdfText(snapshot.company.legalName));
  pdfDoc.setSubject(`Salary Slip (${sanitizePdfText(snapshot.referenceNumber)})`);

  const page = pdfDoc.addPage([595.28, 841.89]); // A4 Portrait
  const { width, height } = page.getSize();

  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(0.035, 0.075, 0.161); // #091329
  const gold = rgb(0.69, 0.541, 0.29); // #B08A4A
  const slateText = rgb(0.28, 0.34, 0.42);
  const darkText = rgb(0.08, 0.11, 0.16);
  const borderGray = rgb(0.84, 0.87, 0.91);
  const lightBg = rgb(0.97, 0.98, 0.99);
  const white = rgb(1, 1, 1);

  const marginX = 40;
  const contentWidth = width - marginX * 2;

  // ------------------------------------------------------------------
  // 1. HEADER BANNER
  // ------------------------------------------------------------------
  const headerHeight = 96;
  page.drawRectangle({
    x: 0,
    y: height - headerHeight,
    width,
    height: headerHeight,
    color: navy,
  });
  page.drawRectangle({
    x: 0,
    y: height - headerHeight - 3,
    width,
    height: 3,
    color: gold,
  });

  let textStartX = marginX;
  const logoBytes = tryLoadBrandLogoBytes();
  if (logoBytes) {
    try {
      const embeddedLogo = await pdfDoc.embedPng(logoBytes);
      const maxLogoH = 48;
      const scale = Math.min(maxLogoH / embeddedLogo.height, 96 / embeddedLogo.width);
      const drawW = embeddedLogo.width * scale;
      const drawH = embeddedLogo.height * scale;

      // Subtle white pill behind dark/colored logo so emblem stays crisp
      page.drawRectangle({
        x: marginX,
        y: height - 24 - drawH - 4,
        width: drawW + 10,
        height: drawH + 8,
        color: white,
        borderColor: gold,
        borderWidth: 0.75,
      });
      page.drawImage(embeddedLogo, {
        x: marginX + 5,
        y: height - 24 - drawH,
        width: drawW,
        height: drawH,
      });
      textStartX = marginX + drawW + 22;
    } catch {
      textStartX = marginX;
    }
  }

  drawTruncatedText(page, snapshot.company.name, {
    x: textStartX,
    y: height - 34,
    size: 16,
    font: bold,
    color: white,
    maxWidth: 260,
  });
  drawTruncatedText(page, snapshot.company.legalName, {
    x: textStartX,
    y: height - 50,
    size: 8.5,
    font: bold,
    color: gold,
    maxWidth: 260,
  });
  drawTruncatedText(page, snapshot.company.address, {
    x: textStartX,
    y: height - 64,
    size: 8,
    font: regular,
    color: rgb(0.84, 0.88, 0.94),
    maxWidth: 270,
  });
  drawTruncatedText(page, snapshot.company.contactEmail, {
    x: textStartX,
    y: height - 76,
    size: 8,
    font: regular,
    color: rgb(0.84, 0.88, 0.94),
    maxWidth: 270,
  });

  drawRightAlignedText(page, "SALARY SLIP", width - marginX, height - 34, 15, bold, white);
  drawRightAlignedText(
    page,
    snapshot.periodLabel.toUpperCase(),
    width - marginX,
    height - 50,
    10,
    bold,
    gold
  );
  drawRightAlignedText(
    page,
    `Ref: ${snapshot.referenceNumber}`,
    width - marginX,
    height - 65,
    8,
    regular,
    rgb(0.88, 0.91, 0.96)
  );
  drawRightAlignedText(
    page,
    `Generated: ${formatDisplayDate(snapshot.generatedAtISO)}`,
    width - marginX,
    height - 78,
    8,
    regular,
    rgb(0.88, 0.91, 0.96)
  );

  // ------------------------------------------------------------------
  // 2. EMPLOYEE & BANK DETAILS CARD
  // ------------------------------------------------------------------
  let cursorY = height - headerHeight - 24;
  const infoBoxHeight = 114;

  page.drawRectangle({
    x: marginX,
    y: cursorY - infoBoxHeight,
    width: contentWidth,
    height: infoBoxHeight,
    color: lightBg,
    borderColor: borderGray,
    borderWidth: 1,
  });

  // Vertical divider
  const midX = marginX + contentWidth / 2;
  page.drawLine({
    start: { x: midX, y: cursorY },
    end: { x: midX, y: cursorY - infoBoxHeight },
    thickness: 0.75,
    color: borderGray,
  });

  // Left section
  drawTruncatedText(page, "EMPLOYEE PARTICULARS", {
    x: marginX + 12,
    y: cursorY - 16,
    size: 8.5,
    font: bold,
    color: navy,
  });

  const leftRows: Array<[string, string]> = [
    ["Employee Name", snapshot.employee.name],
    ["Employee ID", snapshot.employee.employeeCode],
    ["Designation", snapshot.employee.designation],
    ["Department", snapshot.employee.department || "Operations"],
    ["Date of Joining", formatDisplayDate(snapshot.employee.dateOfJoiningISO)],
  ];

  leftRows.forEach(([label, val], idx) => {
    const ry = cursorY - 34 - idx * 15;
    drawTruncatedText(page, `${label}:`, { x: marginX + 12, y: ry, size: 8.5, font: regular, color: slateText });
    drawTruncatedText(page, val, {
      x: marginX + 98,
      y: ry,
      size: 8.5,
      font: idx < 2 ? bold : regular,
      color: darkText,
      maxWidth: contentWidth / 2 - 110,
    });
  });

  // Right section
  drawTruncatedText(page, "PAYMENT & PERIOD DETAILS", {
    x: midX + 12,
    y: cursorY - 16,
    size: 8.5,
    font: bold,
    color: navy,
  });

  const periodRange = `${formatDisplayDate(snapshot.periodStartISO)} - ${formatDisplayDate(snapshot.periodEndISO)}`;
  const rightRows: Array<[string, string]> = [
    ["Pay Period", periodRange],
    ["Payment Mode", snapshot.employee.paymentPreference.replace(/_/g, " ")],
    ["Bank Name", snapshot.employee.bankName || "On Record / N/A"],
    ["Bank Account", snapshot.employee.maskedAccountNumber || "Not Configured"],
    ["IFSC / PAN", `${snapshot.employee.ifscCode || "-"} | ${snapshot.employee.panNumber || "-"}`],
  ];

  rightRows.forEach(([label, val], idx) => {
    const ry = cursorY - 34 - idx * 15;
    drawTruncatedText(page, `${label}:`, { x: midX + 12, y: ry, size: 8.5, font: regular, color: slateText });
    drawTruncatedText(page, val, {
      x: midX + 96,
      y: ry,
      size: 8.5,
      font: regular,
      color: darkText,
      maxWidth: contentWidth / 2 - 108,
    });
  });

  // ------------------------------------------------------------------
  // 3. ATTENDANCE SUMMARY STRIP
  // ------------------------------------------------------------------
  cursorY -= infoBoxHeight + 16;
  const attHeight = 50;
  page.drawRectangle({
    x: marginX,
    y: cursorY - attHeight,
    width: contentWidth,
    height: attHeight,
    color: white,
    borderColor: borderGray,
    borderWidth: 1,
  });

  const attCells: Array<[string, string]> = [
    ["Calendar Days", String(snapshot.attendance.calendarDays)],
    ["Days Present", String((snapshot.attendance.presentDays || 0) + (snapshot.attendance.preTrackingDays || 0))],
    ["Paid Weekly Offs", String(snapshot.attendance.weeklyOffDays)],
    ["Paid Holidays", String(snapshot.attendance.holidayDays)],
    ["Paid Leave", String(snapshot.attendance.paidLeaveDays)],
    ["LWP / Unpaid", String(snapshot.attendance.unpaidLeaveDays + snapshot.attendance.reviewedUnapprovedDeductDays)],
    ["Payable Days", String(snapshot.attendance.totalPayableDays)],
  ];

  const cellW = contentWidth / attCells.length;
  attCells.forEach(([label, value], i) => {
    const cx = marginX + i * cellW;
    if (i > 0) {
      page.drawLine({
        start: { x: cx, y: cursorY },
        end: { x: cx, y: cursorY - attHeight },
        thickness: 0.5,
        color: borderGray,
      });
    }
    drawTruncatedText(page, label, {
      x: cx + 6,
      y: cursorY - 17,
      size: 7,
      font: bold,
      color: slateText,
      maxWidth: cellW - 10,
    });
    drawTruncatedText(page, value, {
      x: cx + 6,
      y: cursorY - 36,
      size: 11,
      font: bold,
      color: i === attCells.length - 1 ? navy : darkText,
    });
  });

  // ------------------------------------------------------------------
  // 4. EARNINGS & DEDUCTIONS SIDE-BY-SIDE TABLE
  // ------------------------------------------------------------------
  cursorY -= attHeight + 18;
  const earnings = snapshot.earnings;
  const deductions = snapshot.deductions;
  const maxRows = Math.max(earnings.length, Math.max(deductions.length, 1));
  const rowH = 20;
  const tableHeaderH = 26;
  const tableFooterH = 26;
  const tableH = tableHeaderH + maxRows * rowH + tableFooterH;

  // Outer border
  page.drawRectangle({
    x: marginX,
    y: cursorY - tableH,
    width: contentWidth,
    height: tableH,
    color: white,
    borderColor: navy,
    borderWidth: 1,
  });

  // Header bar
  page.drawRectangle({
    x: marginX,
    y: cursorY - tableHeaderH,
    width: contentWidth,
    height: tableHeaderH,
    color: navy,
  });

  drawTruncatedText(page, "EARNINGS", {
    x: marginX + 10,
    y: cursorY - 17,
    size: 9,
    font: bold,
    color: white,
  });
  drawRightAlignedText(page, "AMOUNT", midX - 10, cursorY - 17, 9, bold, white);

  drawTruncatedText(page, "DEDUCTIONS", {
    x: midX + 10,
    y: cursorY - 17,
    size: 9,
    font: bold,
    color: white,
  });
  drawRightAlignedText(page, "AMOUNT", width - marginX - 10, cursorY - 17, 9, bold, white);

  // Middle column divider
  page.drawLine({
    start: { x: midX, y: cursorY },
    end: { x: midX, y: cursorY - tableH },
    thickness: 0.75,
    color: borderGray,
  });

  for (let i = 0; i < maxRows; i++) {
    const ryTop = cursorY - tableHeaderH - i * rowH;
    const textY = ryTop - 14;

    if (i % 2 === 1) {
      page.drawRectangle({
        x: marginX + 0.5,
        y: ryTop - rowH,
        width: contentWidth - 1,
        height: rowH,
        color: lightBg,
      });
    }

    const earnItem = earnings[i];
    if (earnItem) {
      drawTruncatedText(page, earnItem.label, {
        x: marginX + 10,
        y: textY,
        size: 8.5,
        font: regular,
        color: darkText,
        maxWidth: midX - marginX - 95,
      });
      drawRightAlignedText(
        page,
        formatINRCurrency(earnItem.amount),
        midX - 10,
        textY,
        8.5,
        regular,
        darkText
      );
    }

    if (deductions.length === 0 && i === 0) {
      drawTruncatedText(page, "No Deductions Applicable", {
        x: midX + 10,
        y: textY,
        size: 8.5,
        font: regular,
        color: slateText,
      });
      drawRightAlignedText(page, formatINRCurrency(0), width - marginX - 10, textY, 8.5, regular, slateText);
    } else {
      const dedItem = deductions[i];
      if (dedItem) {
        drawTruncatedText(page, dedItem.label, {
          x: midX + 10,
          y: textY,
          size: 8.5,
          font: regular,
          color: darkText,
          maxWidth: width - marginX - midX - 95,
        });
        drawRightAlignedText(
          page,
          formatINRCurrency(dedItem.amount),
          width - marginX - 10,
          textY,
          8.5,
          regular,
          darkText
        );
      }
    }
  }

  // Re-draw center divider cleanly over zebra rows
  page.drawLine({
    start: { x: midX, y: cursorY - tableHeaderH },
    end: { x: midX, y: cursorY - tableH },
    thickness: 0.75,
    color: borderGray,
  });

  // Table Footer Totals Row
  const footerY = cursorY - tableH;
  page.drawRectangle({
    x: marginX + 0.5,
    y: footerY + 0.5,
    width: contentWidth - 1,
    height: tableFooterH - 0.5,
    color: rgb(0.94, 0.96, 0.98),
  });
  page.drawLine({
    start: { x: marginX, y: footerY + tableFooterH },
    end: { x: width - marginX, y: footerY + tableFooterH },
    thickness: 0.75,
    color: navy,
  });

  drawTruncatedText(page, "Total Gross Earnings (A)", {
    x: marginX + 10,
    y: footerY + 9,
    size: 9,
    font: bold,
    color: navy,
  });
  drawRightAlignedText(
    page,
    formatINRCurrency(snapshot.totals.grossSalary),
    midX - 10,
    footerY + 9,
    9,
    bold,
    navy
  );

  drawTruncatedText(page, "Total Deductions (B)", {
    x: midX + 10,
    y: footerY + 9,
    size: 9,
    font: bold,
    color: navy,
  });
  drawRightAlignedText(
    page,
    formatINRCurrency(snapshot.totals.totalDeductions),
    width - marginX - 10,
    footerY + 9,
    9,
    bold,
    navy
  );

  // ------------------------------------------------------------------
  // 5. NET PAYABLE SUMMARY BOX
  // ------------------------------------------------------------------
  cursorY = footerY - 18;
  const netBoxH = 62;
  page.drawRectangle({
    x: marginX,
    y: cursorY - netBoxH,
    width: contentWidth,
    height: netBoxH,
    color: rgb(0.95, 0.97, 1.0),
    borderColor: navy,
    borderWidth: 1.25,
  });
  page.drawRectangle({
    x: marginX,
    y: cursorY - netBoxH,
    width: 5,
    height: netBoxH,
    color: gold,
  });

  drawTruncatedText(page, "NET SALARY PAYABLE (A - B)", {
    x: marginX + 16,
    y: cursorY - 22,
    size: 10,
    font: bold,
    color: navy,
  });
  drawRightAlignedText(
    page,
    formatINRCurrency(snapshot.totals.netPay),
    width - marginX - 16,
    cursorY - 23,
    14,
    bold,
    navy
  );
  drawTruncatedText(page, `In Words: ${snapshot.totals.netPayInWords}`, {
    x: marginX + 16,
    y: cursorY - 44,
    size: 8.5,
    font: regular,
    color: slateText,
    maxWidth: contentWidth - 32,
  });

  // ------------------------------------------------------------------
  // 6. REMARKS & SYSTEM GENERATED FOOTER
  // ------------------------------------------------------------------
  cursorY -= netBoxH + 18;
  if (snapshot.notes) {
    drawTruncatedText(page, `Notes: ${snapshot.notes}`, {
      x: marginX,
      y: cursorY,
      size: 8.5,
      font: regular,
      color: slateText,
      maxWidth: contentWidth,
    });
    cursorY -= 16;
  }

  drawTruncatedText(
    page,
    `Worked Duty Hours Recorded: ${snapshot.attendance.totalDutyHoursLabel}`,
    {
      x: marginX,
      y: cursorY,
      size: 8,
      font: regular,
      color: slateText,
    }
  );

  page.drawLine({
    start: { x: marginX, y: 66 },
    end: { x: width - marginX, y: 66 },
    thickness: 0.5,
    color: borderGray,
  });
  drawTruncatedText(
    page,
    "This is a system-generated payslip from Sunshine Eldercare and does not require a physical signature.",
    {
      x: marginX,
      y: 50,
      size: 8,
      font: bold,
      color: navy,
      maxWidth: contentWidth,
    }
  );
  drawTruncatedText(
    page,
    `Payslip Reference: ${snapshot.referenceNumber} | Confidential - For Employee Use Only`,
    {
      x: marginX,
      y: 36,
      size: 7.5,
      font: regular,
      color: slateText,
      maxWidth: contentWidth,
    }
  );

  return await pdfDoc.save();
}
