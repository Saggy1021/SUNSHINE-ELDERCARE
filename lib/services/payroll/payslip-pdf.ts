import fs from "fs";
import path from "path";
import { PDFDocument, PDFFont, PDFPage, rgb, StandardFonts } from "pdf-lib";
import { PayslipSnapshot } from "./types";
import { roundINR } from "./calculator";
import { formatCalendarDate } from "../../utils/calendar-date";
import { resolveOfficialCompanyAddress } from "../../config/business-data";

const BLACK = rgb(0, 0, 0);
const BORDER_COLOR = rgb(0.25, 0.25, 0.25);
const WHITE = rgb(1, 1, 1);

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

function drawTextSafe(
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
    color: options.color ?? BLACK,
  });
}

function drawCenteredText(
  page: PDFPage,
  text: string,
  centerX: number,
  y: number,
  size: number,
  font: PDFFont,
  color = BLACK
) {
  const clean = sanitizePdfText(text);
  const w = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: centerX - w / 2, y, size, font, color });
}

function drawRightAlignedText(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  size: number,
  font: PDFFont,
  color = BLACK
) {
  const clean = sanitizePdfText(text);
  const w = font.widthOfTextAtSize(clean, size);
  page.drawText(clean, { x: rightX - w, y, size, font, color });
}

function wrapTextToLines(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number
): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatPlainAmount(amount: number): string {
  const safe = roundINR(Number.isFinite(amount) ? amount : 0);
  return safe.toFixed(2);
}

function formatAttendanceDays(val: number | null | undefined): string {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return "0.00";
  return num.toFixed(2);
}

function formatLeaveValue(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) {
    return "0";
  }
  return String(Number(val));
}

function formatJoiningDateSlash(iso: string | null | undefined): string {
  if (!iso) return "N/A";
  const formatted = formatCalendarDate(iso, "slash");
  return formatted === "-" ? "N/A" : formatted;
}

function formatCompanyDisplayName(name: string | null | undefined): string {
  const clean = sanitizePdfText(name);
  if (!clean || clean.toUpperCase() === "SUNSHINE ELDERCARE") {
    return "Sunshine Eldercare";
  }
  return clean;
}

function formatRupeesInWordsLine(netPayInWords: string | null | undefined): string {
  const clean = sanitizePdfText(netPayInWords || "Zero Only");
  const stripped = clean.replace(/^Rupees\s+/i, "").trim();
  return `RUPEES : ${stripped.toUpperCase()}`;
}

function drawHLine(page: PDFPage, x1: number, x2: number, y: number, thickness = 0.65) {
  page.drawLine({
    start: { x: x1, y },
    end: { x: x2, y },
    thickness,
    color: BORDER_COLOR,
  });
}

function drawVLine(page: PDFPage, x: number, yTop: number, yBottom: number, thickness = 0.65) {
  page.drawLine({
    start: { x, y: yTop },
    end: { x, y: yBottom },
    thickness,
    color: BORDER_COLOR,
  });
}

function tryLoadBrandLogoBytes(): Buffer | null {
  const candidates = [
    path.join(process.cwd(), "public", "images", "logo-new.png"),
    path.join(process.cwd(), "public", "images", "logo.png"),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate);
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

/**
 * Generates an official Sunshine Eldercare A4 Portrait PDF Payslip
 * replicating the formal black-and-white tabular company payslip format.
 */
export async function generatePayslipPdfBuffer(snapshot: PayslipSnapshot): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const companyDisplayName = formatCompanyDisplayName(snapshot.company?.name);

  pdfDoc.setTitle(
    `Payslip - ${sanitizePdfText(snapshot.employee?.name)} - ${sanitizePdfText(snapshot.periodLabel)}`
  );
  pdfDoc.setAuthor(sanitizePdfText(snapshot.company?.legalName || companyDisplayName));
  pdfDoc.setSubject(`Salary Slip (${sanitizePdfText(snapshot.referenceNumber)})`);

  const page = pdfDoc.addPage([595.28, 841.89]); // A4 Portrait
  const { width, height } = page.getSize();

  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const marginX = 32;
  const contentWidth = width - marginX * 2;
  const rightX = marginX + contentWidth;
  const midX = marginX + contentWidth / 2;
  const tableTopY = height - 42;

  // Fill pure white background cleanly
  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: WHITE,
  });

  // ------------------------------------------------------------------
  // Precompute dynamic heights so outer border wraps everything crisply
  // ------------------------------------------------------------------
  const maxAddressWidth = contentWidth - 220;
  const resolvedAddress = resolveOfficialCompanyAddress(snapshot.company?.address);
  const addressLines = wrapTextToLines(resolvedAddress, regular, 8.5, maxAddressWidth).slice(0, 2);
  const headerBandH = addressLines.length > 1 ? 66 : 56;
  const titleBandH = 19;
  const empBoxH = 92;
  const attSummaryBandH = 20;
  const leaveBalanceBandH = 32;

  const earnings = (snapshot.earnings || []).filter(
    (e) =>
      e.label === "Basic Pay + DA" ||
      e.label === "Basic Salary" ||
      e.label === "Basic Pay and DA" ||
      roundINR(e.amount) > 0
  );
  const deductions = (snapshot.deductions || []).filter((d) => roundINR(d.amount) > 0);
  const earnDedHeaderH = 19;
  const minBodyRows = 6;
  const maxRows = Math.max(earnings.length, deductions.length, minBodyRows);
  const rowStep = maxRows > 24 ? 11.2 : maxRows > 19 ? 12.5 : 14;
  const bodyFontSize = maxRows > 24 ? 7.2 : 8;
  const earnDedBodyH = maxRows * rowStep + 8;
  const earnDedTotalsH = 20;

  const wordsText = formatRupeesInWordsLine(snapshot.totals?.netPayInWords);
  const wordsLines = wrapTextToLines(wordsText, regular, 7.8, midX - marginX - 14).slice(0, 3);
  const netPaySummaryH = wordsLines.length >= 3 ? 34 : 28;
  const extraBreakdownH = 38;
  const bottomSpacerH = 12;

  const totalTableH =
    headerBandH +
    titleBandH +
    empBoxH +
    attSummaryBandH +
    leaveBalanceBandH +
    earnDedHeaderH +
    earnDedBodyH +
    earnDedTotalsH +
    netPaySummaryH +
    extraBreakdownH +
    bottomSpacerH;

  const tableBottomY = tableTopY - totalTableH;

  // Outer Table Rectangle (thin black border on white paper)
  page.drawRectangle({
    x: marginX,
    y: tableBottomY,
    width: contentWidth,
    height: totalTableH,
    color: WHITE,
    borderColor: BORDER_COLOR,
    borderWidth: 0.75,
  });

  let cursorY = tableTopY;

  // ------------------------------------------------------------------
  // 1. HEADER BAND (Top-left Logo + Centred Company Name & Address)
  // ------------------------------------------------------------------
  const logoBytes = tryLoadBrandLogoBytes();
  if (logoBytes) {
    try {
      const embeddedLogo = await pdfDoc.embedPng(logoBytes);
      const maxLogoW = 94;
      const maxLogoH = headerBandH - 14;
      const scale = Math.min(maxLogoW / embeddedLogo.width, maxLogoH / embeddedLogo.height);
      const drawW = embeddedLogo.width * scale;
      const drawH = embeddedLogo.height * scale;

      page.drawImage(embeddedLogo, {
        x: marginX + 8,
        y: cursorY - (headerBandH - drawH) / 2 - drawH,
        width: drawW,
        height: drawH,
      });
    } catch {
      // Non-fatal if logo bytes cannot decode
    }
  }

  const companyNameY = addressLines.length > 0 ? cursorY - 21 : cursorY - headerBandH / 2 - 4;
  drawCenteredText(page, companyDisplayName, width / 2, companyNameY, 11.5, bold, BLACK);

  addressLines.forEach((line, idx) => {
    drawCenteredText(page, line, width / 2, companyNameY - 15 - idx * 11, 8.5, regular, BLACK);
  });

  cursorY -= headerBandH;
  // Prominent header divider matching reference image
  drawHLine(page, marginX, rightX, cursorY, 1.25);

  // Payslip Title Band
  drawCenteredText(
    page,
    `Payslip for the month of ${sanitizePdfText(snapshot.periodLabel)}`,
    width / 2,
    cursorY - 13,
    9,
    regular,
    BLACK
  );
  cursorY -= titleBandH;
  drawHLine(page, marginX, rightX, cursorY, 0.65);

  // ------------------------------------------------------------------
  // 2. EMPLOYEE INFORMATION — TWO COLUMNS
  // ------------------------------------------------------------------
  const empTopY = cursorY;
  const empBottomY = empTopY - empBoxH;
  drawVLine(page, midX, empTopY, empBottomY, 0.65);

  const empLeftRows: Array<[string, string]> = [
    ["Employee Code", snapshot.employee?.employeeCode || "-"],
    ["Employee Name", snapshot.employee?.name || "-"],
    ["Department", snapshot.employee?.department || "-"],
    ["Designation", snapshot.employee?.designation || "-"],
    ["Date of Joining", formatJoiningDateSlash(snapshot.employee?.dateOfJoiningISO)],
    ["UAN Number", snapshot.employee?.uanNumber || "NA"],
  ];

  const displayPan =
    snapshot.employee?.panNumber && String(snapshot.employee.panNumber).trim().length > 0
      ? String(snapshot.employee.panNumber).trim().toUpperCase()
      : "Not Provided";

  const empRightRows: Array<[string, string]> = [
    ["Bank Name", snapshot.employee?.bankName || "NA"],
    ["Bank Account Number", snapshot.employee?.maskedAccountNumber || "NA"],
    ["PAN Number", displayPan],
    ["Aadhaar Number", snapshot.employee?.maskedAadhaarNumber || "NA"],
    ["EPF Number", snapshot.employee?.epfNumber || "NA"],
    ["ESIC Number", snapshot.employee?.esicNumber || "NA"],
  ];

  empLeftRows.forEach(([label, val], idx) => {
    const ry = empTopY - 13 - idx * 14;
    drawTextSafe(page, label, { x: marginX + 6, y: ry, size: 7.8, font: regular, maxWidth: 66 });
    drawTextSafe(page, `: ${val}`, {
      x: marginX + 74,
      y: ry,
      size: 7.8,
      font: regular,
      maxWidth: midX - marginX - 80,
    });
  });

  empRightRows.forEach(([label, val], idx) => {
    const ry = empTopY - 13 - idx * 14;
    drawTextSafe(page, label, { x: midX + 6, y: ry, size: 7.8, font: regular, maxWidth: 86 });
    drawTextSafe(page, `: ${val}`, {
      x: midX + 94,
      y: ry,
      size: 7.8,
      font: regular,
      maxWidth: rightX - midX - 100,
    });
  });

  cursorY = empBottomY;
  drawHLine(page, marginX, rightX, cursorY, 0.65);

  // ------------------------------------------------------------------
  // 3. ATTENDANCE INFORMATION + LEAVE BALANCES
  // ------------------------------------------------------------------
  const attPresent = snapshot.attendance?.presentDays || 0;
  const attLwp =
    (snapshot.attendance?.unpaidLeaveDays || 0) +
    (snapshot.attendance?.reviewedUnapprovedDeductDays || 0);

  const paidDaysValue =
    snapshot.attendance?.paidDays !== undefined && snapshot.attendance?.paidDays !== null
      ? snapshot.attendance.paidDays
      : snapshot.attendance?.totalPayableDays;

  const attRowItems = [
    `Month Days : ${formatAttendanceDays(snapshot.attendance?.calendarDays)}`,
    `Paid Days : ${formatAttendanceDays(paidDaysValue)}`,
    `Present Days : ${formatAttendanceDays(attPresent)}`,
    `Holiday : ${snapshot.attendance?.holidayDays ?? 0}`,
    `Off Day : ${snapshot.attendance?.weeklyOffDays ?? 0}`,
    `LWP/Absent : ${String(attLwp).padStart(2, "0")}`,
  ];

  const attColStarts = [
    marginX + 6,
    marginX + 94,
    marginX + 178,
    midX + 6,
    midX + 74,
    midX + 148,
  ];
  const attTextY = cursorY - 13;
  attRowItems.forEach((item, idx) => {
    drawTextSafe(page, item, {
      x: attColStarts[idx],
      y: attTextY,
      size: 7.8,
      font: regular,
    });
  });

  cursorY -= attSummaryBandH;
  drawHLine(page, marginX, rightX, cursorY, 0.65);

  const leave = snapshot.attendance?.leaveSummary;
  const leaveCol1X = marginX + 6;
  const leaveCol2X = marginX + contentWidth * 0.34;
  const leaveCol3X = marginX + contentWidth * 0.67;

  const leaveY1 = cursorY - 12;
  const leaveY2 = cursorY - 26;

  drawTextSafe(page, `Sick Leave : ${formatLeaveValue(leave?.sickLeaveUsed)}`, {
    x: leaveCol1X,
    y: leaveY1,
    size: 7.8,
    font: regular,
  });
  drawTextSafe(page, `Earn Leave : ${formatLeaveValue(leave?.earnedLeaveUsed)}`, {
    x: leaveCol2X,
    y: leaveY1,
    size: 7.8,
    font: regular,
  });
  drawTextSafe(page, `Casual Leave : ${formatLeaveValue(leave?.casualLeaveUsed)}`, {
    x: leaveCol3X,
    y: leaveY1,
    size: 7.8,
    font: regular,
  });

  drawTextSafe(page, `Balance SL : ${formatLeaveValue(leave?.balanceSl)}`, {
    x: leaveCol1X,
    y: leaveY2,
    size: 7.8,
    font: regular,
  });
  drawTextSafe(page, `Balance EL : ${formatLeaveValue(leave?.balanceEl)}`, {
    x: leaveCol2X,
    y: leaveY2,
    size: 7.8,
    font: regular,
  });
  drawTextSafe(page, `Balance CL : ${formatLeaveValue(leave?.balanceCl)}`, {
    x: leaveCol3X,
    y: leaveY2,
    size: 7.8,
    font: regular,
  });

  cursorY -= leaveBalanceBandH;
  drawHLine(page, marginX, rightX, cursorY, 0.65);

  // ------------------------------------------------------------------
  // 4. EARNINGS & DEDUCTIONS (Two Equal-Width Columns)
  // ------------------------------------------------------------------
  const earnDedTopY = cursorY;
  const earnDedHeaderY = cursorY - 13;

  drawTextSafe(page, "Earnings", { x: marginX + 6, y: earnDedHeaderY, size: 9, font: bold });
  drawRightAlignedText(page, "Amount", midX - 6, earnDedHeaderY, 9, bold);

  drawTextSafe(page, "Deductions", { x: midX + 6, y: earnDedHeaderY, size: 9, font: bold });
  drawRightAlignedText(page, "Amount", rightX - 6, earnDedHeaderY, 9, bold);

  cursorY -= earnDedHeaderH;
  drawHLine(page, marginX, rightX, cursorY, 0.65);

  const bodyTopY = cursorY;
  for (let i = 0; i < maxRows; i++) {
    const ry = bodyTopY - 11.5 - i * rowStep;
    const earnItem = earnings[i];
    if (earnItem) {
      drawTextSafe(page, earnItem.label, {
        x: marginX + 6,
        y: ry,
        size: bodyFontSize,
        font: regular,
        maxWidth: midX - marginX - 72,
      });
      drawRightAlignedText(page, formatPlainAmount(earnItem.amount), midX - 6, ry, bodyFontSize, regular);
    }

    const dedItem = deductions[i];
    if (dedItem) {
      drawTextSafe(page, dedItem.label, {
        x: midX + 6,
        y: ry,
        size: bodyFontSize,
        font: regular,
        maxWidth: rightX - midX - 72,
      });
      drawRightAlignedText(page, formatPlainAmount(dedItem.amount), rightX - 6, ry, bodyFontSize, regular);
    }
  }

  cursorY -= earnDedBodyH;
  drawHLine(page, marginX, rightX, cursorY, 0.65);

  // Totals row
  const totalsTextY = cursorY - 14;
  drawTextSafe(page, "Total Earnings :", { x: marginX + 6, y: totalsTextY, size: 8.8, font: bold });
  drawRightAlignedText(
    page,
    formatPlainAmount(snapshot.totals?.grossSalary ?? 0),
    midX - 6,
    totalsTextY,
    8.8,
    bold
  );

  drawTextSafe(page, "Total Deductions :", { x: midX + 6, y: totalsTextY, size: 8.8, font: bold });
  drawRightAlignedText(
    page,
    formatPlainAmount(snapshot.totals?.totalDeductions ?? 0),
    rightX - 6,
    totalsTextY,
    8.8,
    bold
  );

  cursorY -= earnDedTotalsH;
  drawHLine(page, marginX, rightX, cursorY, 0.65);

  // ------------------------------------------------------------------
  // 5. NET PAY SECTION
  // ------------------------------------------------------------------
  const netRowTopY = cursorY;
  wordsLines.forEach((line, idx) => {
    drawTextSafe(page, line, {
      x: marginX + 6,
      y: netRowTopY - 11 - idx * 9.5,
      size: 7.5,
      font: regular,
    });
  });

  drawTextSafe(page, "Net Pay :", {
    x: midX + 6,
    y: netRowTopY - 14,
    size: 9,
    font: bold,
  });
  drawRightAlignedText(
    page,
    formatPlainAmount(snapshot.totals?.netPay ?? 0),
    rightX - 6,
    netRowTopY - 14,
    10.5,
    bold
  );

  cursorY -= netPaySummaryH;
  drawHLine(page, marginX, rightX, cursorY, 0.65);

  // Incentive / Advance Bonus / Advance Salary Sub-Row
  const breakdown = snapshot.breakdown || {
    incentiveAmount: 0,
    advanceBonusAmount: 0,
    advanceSalaryAmount: 0,
  };
  const incentiveValText =
    breakdown.incentiveAmount > 0 ? formatPlainAmount(breakdown.incentiveAmount) : "NIL";
  const advanceBonusValText =
    breakdown.advanceBonusAmount > 0 ? formatPlainAmount(breakdown.advanceBonusAmount) : "NIL";
  const advanceSalaryValText = formatPlainAmount(breakdown.advanceSalaryAmount);

  drawTextSafe(page, "Incentive :", {
    x: marginX + 6,
    y: cursorY - 14,
    size: 8.5,
    font: regular,
  });
  drawRightAlignedText(page, incentiveValText, midX - 6, cursorY - 14, 8.5, regular);

  drawTextSafe(page, "Advance Bonus", {
    x: midX + 6,
    y: cursorY - 13,
    size: 8.2,
    font: regular,
  });
  drawRightAlignedText(page, advanceBonusValText, rightX - 6, cursorY - 13, 8.2, regular);

  drawTextSafe(page, "Advance Salary", {
    x: midX + 6,
    y: cursorY - 30,
    size: 8.2,
    font: regular,
  });
  drawRightAlignedText(page, advanceSalaryValText, rightX - 6, cursorY - 30, 8.2, regular);

  const subRowBottomY = cursorY - extraBreakdownH;
  drawHLine(page, marginX, rightX, subRowBottomY, 0.65);

  // Center vertical line spanning Earnings/Deductions + Net Pay + Sub-Row cleanly
  drawVLine(page, midX, earnDedTopY, subRowBottomY, 0.65);

  // Bottom empty spacer row ends cleanly on outer rectangle bottom border (tableBottomY)

  // ------------------------------------------------------------------
  // 6. FOOTER (Centred below table border)
  // ------------------------------------------------------------------
  let footerY = tableBottomY - 14;
  drawCenteredText(
    page,
    "*** System generated, signature is not required ***",
    width / 2,
    footerY,
    8,
    regular,
    BLACK
  );
  footerY -= 12;
  drawCenteredText(
    page,
    "N.B.: The above leave balance is not applicable for staff under probationary period.",
    width / 2,
    footerY,
    8,
    bold,
    BLACK
  );
  footerY -= 12;
  drawCenteredText(
    page,
    '"You are required to report discrepancies or errors within 7 days, failing which the contents of this mail are deemed correct."',
    width / 2,
    footerY,
    7.8,
    regular,
    BLACK
  );
  footerY -= 11;
  drawCenteredText(
    page,
    '"In case of clarifications, please contact Sunshine Eldercare office."',
    width / 2,
    footerY,
    7.8,
    regular,
    BLACK
  );

  return await pdfDoc.save();
}
