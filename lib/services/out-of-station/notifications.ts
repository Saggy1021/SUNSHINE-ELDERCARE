import { db as defaultDb } from "@/lib/db";
import { emailService as defaultEmailService } from "@/lib/services/email";
import { getEmailConfig } from "@/lib/services/email/config";
import { baseLayout } from "@/lib/services/email/templates";
import type { NotificationEventType, SendEmailResult } from "@/lib/services/email/types";
import {
  OFFICIAL_COMPANY_CONTACT_EMAIL,
  OFFICIAL_COMPANY_PHONE,
} from "@/lib/config/business-data";
import { logger } from "@/lib/logger";
import { formatDisplayDate } from "./date-utils";

export interface OosNotificationDeps {
  dbClient?: any;
  sendEmailFn?: (req: {
    to: string | string[];
    subject: string;
    html?: string;
    text?: string;
    replyTo?: string;
  }) => Promise<SendEmailResult>;
}

function detailsTableHtml(rows: Array<[string, string]>): string {
  const trs = rows
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:13px;width:42%;">${label}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;">${value}</td>
        </tr>`
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;border-collapse:collapse;">${trs}</table>`;
}

async function dispatchDeduplicatedEmail(params: {
  eventType: NotificationEventType;
  entityType: string;
  entityId: string;
  idempotencySuffix?: string;
  recipientEmail: string | null | undefined;
  subject: string;
  html: string;
  text: string;
  deps?: OosNotificationDeps;
}): Promise<{ sent: boolean; skippedDuplicate?: boolean; error?: string }> {
  const recipient = (params.recipientEmail || "").trim().toLowerCase();
  if (!recipient || !recipient.includes("@")) {
    return { sent: false, error: "Recipient email missing or invalid" };
  }

  const database = params.deps?.dbClient || defaultDb;
  const sender =
    params.deps?.sendEmailFn || ((req) => defaultEmailService.send(req));

  const suffix = params.idempotencySuffix ? `:${params.idempotencySuffix}` : "";
  const idempotencyKey = `${params.eventType}:${params.entityType}:${params.entityId}${suffix}`;

  let notificationId: string | undefined;

  if (typeof database.emailNotification?.findFirst === "function") {
    try {
      const existing = await database.emailNotification.findFirst({
        where: { idempotencyKey, recipientEmail: recipient },
      });
      if (existing) {
        logger.info("Out-of-Station notification deduplicated", {
          eventType: params.eventType,
          entityId: params.entityId,
          recipientEmail: recipient,
        });
        return { sent: false, skippedDuplicate: true };
      }

      const created = await database.emailNotification.create({
        data: {
          eventType: params.eventType,
          entityType: params.entityType,
          entityId: params.entityId,
          recipientEmail: recipient,
          idempotencyKey,
          status: "PENDING",
        },
      });
      notificationId = created?.id;
    } catch (err: any) {
      if (err?.code === "P2002") {
        return { sent: false, skippedDuplicate: true };
      }
      logger.warn("EmailNotification tracking warning", { error: err?.message });
    }
  }

  try {
    const res = await sender({
      to: recipient,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });

    if (notificationId && typeof database.emailNotification?.update === "function") {
      await database.emailNotification
        .update({
          where: { id: notificationId },
          data: {
            status: res.success ? "SENT" : "FAILED",
            sentAt: res.success ? new Date() : undefined,
            failedAt: res.success ? undefined : new Date(),
            error: res.success ? null : res.error || "Email dispatch failed",
            attemptCount: { increment: 1 },
            lastAttemptAt: new Date(),
          },
        })
        .catch(() => {});
    }

    return { sent: res.success, error: res.error };
  } catch (sendErr: any) {
    if (notificationId && typeof database.emailNotification?.update === "function") {
      await database.emailNotification
        .update({
          where: { id: notificationId },
          data: {
            status: "FAILED",
            failedAt: new Date(),
            error: sendErr?.message || "Unexpected send failure",
            attemptCount: { increment: 1 },
            lastAttemptAt: new Date(),
          },
        })
        .catch(() => {});
    }
    return { sent: false, error: sendErr?.message || "Send exception" };
  }
}

export async function notifyOutOfStationSubmitted(
  data: {
    requestId: string;
    requestNumber: string;
    memberName: string;
    memberId: string | null;
    memberEmail: string | null | undefined;
    departureDate: Date | string;
    returnDate: Date | string;
    pauseDays: number;
    pickupOrDestination?: string | null;
    source?: string | null;
    createdByName?: string | null;
  },
  deps?: OosNotificationDeps
) {
  const config = getEmailConfig();
  const depDisp = formatDisplayDate(data.departureDate);
  const retDisp = formatDisplayDate(data.returnDate);
  const isAdminManual = data.source === "ADMIN_MANUAL";

  const memberHtml = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Out of Station Request ${isAdminManual ? "Created" : "Received"}</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.6;">Dear ${data.memberName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.6;">
      ${
        isAdminManual
          ? `An Out of Station temporary service suspension request (<strong>${data.requestNumber}</strong>) has been registered on your behalf by ${data.createdByName || "Sunshine Eldercare Care Desk"} and is currently awaiting approval.`
          : `We have received your temporary service suspension request (<strong>${data.requestNumber}</strong>). Our care coordination team will review your request shortly.`
      }
      Once approved, all approved pause days will be added to your membership validity automatically.
    </p>
    ${detailsTableHtml([
      ["Request ID", data.requestNumber],
      ["Member ID", data.memberId || "—"],
      ["Requested Departure", depDisp],
      ["Expected Return", retDisp],
      ["Requested Pause Duration", `${data.pauseDays} day(s) (inclusive)`],
      ["Destination / Pickup Info", data.pickupOrDestination || "—"],
      ["Status", "Pending Approval"],
    ])}
    <p style="margin:12px 0 0;color:#64748b;font-size:13px;">For urgent assistance, call ${OFFICIAL_COMPANY_PHONE} or email ${OFFICIAL_COMPANY_CONTACT_EMAIL}.</p>
  `);

  const memberText = `Dear ${data.memberName},\n\nYour Out of Station request ${data.requestNumber} (${depDisp} to ${retDisp}, ${data.pauseDays} days) has been ${isAdminManual ? "registered by Sunshine Eldercare Care Desk" : "received"} and is Pending Approval.\n\nSunshine Eldercare`;

  const adminHtml = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">New Out of Station Request: ${data.requestNumber}</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">${isAdminManual ? `Created manually by ${data.createdByName || "Administrator"} on behalf of a member.` : "A member has submitted a temporary Out of Station suspension request requiring review in the Admin Portal."}</p>
    ${detailsTableHtml([
      ["Request ID", data.requestNumber],
      ["Member", `${data.memberName} (${data.memberId || "—"})`],
      ["Requested Departure", depDisp],
      ["Expected Return", retDisp],
      ["Requested Pause Days", `${data.pauseDays} day(s)`],
      ["Destination / Pickup Info", data.pickupOrDestination || "—"],
      ...(isAdminManual ? [["Source", "Admin Manual Entry"] as [string, string]] : []),
    ])}
  `);

  const adminText = `New Out of Station Request ${data.requestNumber} by ${data.memberName} (${data.memberId || "—"}): ${depDisp} to ${retDisp} (${data.pauseDays} days).`;

  await Promise.allSettled([
    dispatchDeduplicatedEmail({
      eventType: "OOS_SUBMITTED_MEMBER",
      entityType: "OutOfStationRequest",
      entityId: data.requestId,
      recipientEmail: data.memberEmail,
      subject: `Sunshine Eldercare — Out of Station Request ${data.requestNumber} Received`,
      html: memberHtml,
      text: memberText,
      deps,
    }),
    dispatchDeduplicatedEmail({
      eventType: "OOS_SUBMITTED_ADMIN",
      entityType: "OutOfStationRequest",
      entityId: data.requestId,
      recipientEmail: config.adminNotificationAddress,
      subject: `[Admin] New Out of Station Request ${data.requestNumber} — ${data.memberName}`,
      html: adminHtml,
      text: adminText,
      deps,
    }),
  ]);
}

export async function notifyOutOfStationApproved(
  data: {
    requestId: string;
    requestNumber: string;
    memberName: string;
    memberId: string | null;
    memberEmail: string | null | undefined;
    approvedDepartureDate: Date | string;
    approvedReturnDate: Date | string;
    approvedPauseDays: number;
    originalExpiryDate: Date | string | null;
    revisedExpiryDate: Date | string | null;
    approvalVersionKey: string;
  },
  deps?: OosNotificationDeps
) {
  const depDisp = formatDisplayDate(data.approvedDepartureDate);
  const retDisp = formatDisplayDate(data.approvedReturnDate);
  const origExp = formatDisplayDate(data.originalExpiryDate);
  const revExp = formatDisplayDate(data.revisedExpiryDate);

  const html = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Out of Station Request Approved</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.6;">Dear ${data.memberName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.6;">
      Your Out of Station service suspension request (<strong>${data.requestNumber}</strong>) has been approved. Regular care visits are suspended for the approved period, and your membership validity has been extended automatically.
    </p>
    ${detailsTableHtml([
      ["Request ID", data.requestNumber],
      ["Approved Departure Date", depDisp],
      ["Approved Return Date", retDisp],
      ["Approved Pause Duration", `${data.approvedPauseDays} calendar day(s)`],
      ["Original Membership Expiry", origExp],
      ["Revised Membership Expiry", revExp],
    ])}
    <p style="margin:12px 0 0;color:#475569;font-size:13px;">
      When you are ready to return to Kolkata, please use <strong>Notify Return / Resume Services</strong> in the Member App or contact us on ${OFFICIAL_COMPANY_PHONE}. You may also request a Home Escort pickup from airport or railway station.
    </p>
  `);

  const text = `Dear ${data.memberName},\n\nYour Out of Station request ${data.requestNumber} has been APPROVED for ${depDisp} to ${retDisp} (${data.approvedPauseDays} days).\nOriginal Expiry: ${origExp}\nRevised Expiry: ${revExp}\n\nPlease notify us in the Member App when you return to resume services.\nSunshine Eldercare`;

  await dispatchDeduplicatedEmail({
    eventType: "OOS_APPROVED",
    entityType: "OutOfStationRequest",
    entityId: data.requestId,
    idempotencySuffix: data.approvalVersionKey,
    recipientEmail: data.memberEmail,
    subject: `Sunshine Eldercare — Out of Station Approved (${data.requestNumber})`,
    html,
    text,
    deps,
  });
}

export async function notifyOutOfStationRejected(
  data: {
    requestId: string;
    requestNumber: string;
    memberName: string;
    memberEmail: string | null | undefined;
    rejectionReason: string;
  },
  deps?: OosNotificationDeps
) {
  const html = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Out of Station Request Update</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Dear ${data.memberName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Your Out of Station request (<strong>${data.requestNumber}</strong>) could not be approved.</p>
    ${detailsTableHtml([
      ["Request ID", data.requestNumber],
      ["Status", "Rejected"],
      ["Reason", data.rejectionReason],
    ])}
    <p style="margin:12px 0 0;color:#64748b;font-size:13px;">Your regular membership schedule continues unchanged. Please call ${OFFICIAL_COMPANY_PHONE} if you need assistance.</p>
  `);
  const text = `Dear ${data.memberName},\n\nYour Out of Station request ${data.requestNumber} was rejected.\nReason: ${data.rejectionReason}\n\nSunshine Eldercare`;

  await dispatchDeduplicatedEmail({
    eventType: "OOS_REJECTED",
    entityType: "OutOfStationRequest",
    entityId: data.requestId,
    recipientEmail: data.memberEmail,
    subject: `Sunshine Eldercare — Out of Station Request ${data.requestNumber} Update`,
    html,
    text,
    deps,
  });
}

export async function notifyReturnApproaching(
  data: {
    requestId: string;
    requestNumber: string;
    memberName: string;
    memberEmail: string | null | undefined;
    expectedReturnDate: Date | string;
    cycleKey: string;
  },
  deps?: OosNotificationDeps
) {
  const retDisp = formatDisplayDate(data.expectedReturnDate);
  const html = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Welcome Back Soon — Confirm Return to Resume Care Services</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Dear ${data.memberName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;line-height:1.6;">
      Your approved Out of Station period (<strong>${data.requestNumber}</strong>) has an expected return date of <strong>${retDisp}</strong>.
      When your return is confirmed, please click <strong>Notify Return / Resume Services</strong> in the Member App so our operations desk can reactivate your care schedule or arrange optional Home Escort pickup from the airport or station.
    </p>
  `);
  const text = `Dear ${data.memberName},\n\nYour expected return date for Out of Station request ${data.requestNumber} is ${retDisp}. Please confirm your return in the Sunshine Eldercare Member App to resume care services or request a Home Escort.\n\nSunshine Eldercare`;

  return dispatchDeduplicatedEmail({
    eventType: "OOS_RETURN_APPROACHING",
    entityType: "OutOfStationRequest",
    entityId: data.requestId,
    idempotencySuffix: data.cycleKey,
    recipientEmail: data.memberEmail,
    subject: `Sunshine Eldercare — Upcoming Return Notification (${data.requestNumber})`,
    html,
    text,
    deps,
  });
}

export async function notifyReturnConfirmed(
  data: {
    requestId: string;
    requestNumber: string;
    memberName: string;
    memberId: string | null;
    memberEmail: string | null | undefined;
    actualReturnDate: Date | string;
    requestedEscort: boolean;
    returnInstructions?: string | null;
  },
  deps?: OosNotificationDeps
) {
  const config = getEmailConfig();
  const retDisp = formatDisplayDate(data.actualReturnDate);

  const memberHtml = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Return Notification Received</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Dear ${data.memberName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">We have received your return confirmation for request <strong>${data.requestNumber}</strong>. Our care desk will approve and resume your regular visits shortly.</p>
    ${detailsTableHtml([
      ["Request ID", data.requestNumber],
      ["Confirmed Return Date", retDisp],
      ["Home Escort Requested", data.requestedEscort ? "Yes" : "No"],
    ])}
  `);
  const memberText = `Dear ${data.memberName},\n\nWe received your return notification for ${data.requestNumber} (Return Date: ${retDisp}). Our care desk will resume your services shortly.`;

  const adminHtml = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Member Confirmed Return: ${data.requestNumber}</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Please verify and approve service resumption in Admin Portal → Out of Station Management.</p>
    ${detailsTableHtml([
      ["Request ID", data.requestNumber],
      ["Member", `${data.memberName} (${data.memberId || "—"})`],
      ["Actual Return Date", retDisp],
      ["Escort Requested", data.requestedEscort ? "Yes" : "No"],
      ["Instructions", data.returnInstructions || "—"],
    ])}
  `);
  const adminText = `Member ${data.memberName} (${data.memberId || "—"}) confirmed return for ${data.requestNumber} on ${retDisp}.`;

  await Promise.allSettled([
    dispatchDeduplicatedEmail({
      eventType: "OOS_RETURN_CONFIRMED_MEMBER",
      entityType: "OutOfStationRequest",
      entityId: data.requestId,
      idempotencySuffix: retDisp,
      recipientEmail: data.memberEmail,
      subject: `Sunshine Eldercare — Return Confirmation Received (${data.requestNumber})`,
      html: memberHtml,
      text: memberText,
      deps,
    }),
    dispatchDeduplicatedEmail({
      eventType: "OOS_RETURN_CONFIRMED_ADMIN",
      entityType: "OutOfStationRequest",
      entityId: data.requestId,
      idempotencySuffix: retDisp,
      recipientEmail: config.adminNotificationAddress,
      subject: `[Admin] Return Notification Received: ${data.requestNumber} — ${data.memberName}`,
      html: adminHtml,
      text: adminText,
      deps,
    }),
  ]);
}

export async function notifyServicesResumed(
  data: {
    requestId: string;
    requestNumber: string;
    memberName: string;
    memberEmail: string | null | undefined;
    resumedDate: Date | string;
    revisedExpiryDate: Date | string | null;
  },
  deps?: OosNotificationDeps
) {
  const resDisp = formatDisplayDate(data.resumedDate);
  const revExp = formatDisplayDate(data.revisedExpiryDate);

  const html = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Welcome Back — Regular Care Services Resumed</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Dear ${data.memberName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">
      Your Sunshine Eldercare services have been officially reactivated under Out of Station record <strong>${data.requestNumber}</strong>.
    </p>
    ${detailsTableHtml([
      ["Request ID", data.requestNumber],
      ["Status", "Services Resumed"],
      ["Resumption Date", resDisp],
      ["Effective Membership Expiry", revExp],
    ])}
  `);
  const text = `Dear ${data.memberName},\n\nYour regular Sunshine Eldercare services have been resumed (${data.requestNumber}, Resumption Date: ${resDisp}, Effective Expiry: ${revExp}).\n\nWelcome back!`;

  await dispatchDeduplicatedEmail({
    eventType: "OOS_SERVICES_RESUMED",
    entityType: "OutOfStationRequest",
    entityId: data.requestId,
    recipientEmail: data.memberEmail,
    subject: `Sunshine Eldercare — Care Services Resumed (${data.requestNumber})`,
    html,
    text,
    deps,
  });
}

export async function notifyEscortSubmitted(
  data: {
    escortId: string;
    escortNumber: string;
    memberName: string;
    memberId: string | null;
    memberEmail: string | null | undefined;
    arrivalDate: Date | string;
    arrivalTime: string;
    pickupLocation: string;
    destinationAddress: string;
  },
  deps?: OosNotificationDeps
) {
  const config = getEmailConfig();
  const arrDisp = formatDisplayDate(data.arrivalDate);

  const memberHtml = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Home Escort Request Received</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Dear ${data.memberName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">We received your Home Escort request (<strong>${data.escortNumber}</strong>). Our team will review pickup availability and confirm details shortly. Note: Home escort is billed as an additional service outside standard membership coverage.</p>
    ${detailsTableHtml([
      ["Escort Request ID", data.escortNumber],
      ["Arrival Date & Time", `${arrDisp} at ${data.arrivalTime}`],
      ["Pickup Location", data.pickupLocation],
      ["Destination", data.destinationAddress],
      ["Status", "Pending Approval"],
    ])}
  `);
  const adminHtml = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">New Home Escort Request: ${data.escortNumber}</h2>
    ${detailsTableHtml([
      ["Escort Request ID", data.escortNumber],
      ["Member", `${data.memberName} (${data.memberId || "—"})`],
      ["Arrival Date & Time", `${arrDisp} at ${data.arrivalTime}`],
      ["Pickup Location", data.pickupLocation],
      ["Destination", data.destinationAddress],
    ])}
  `);

  await Promise.allSettled([
    dispatchDeduplicatedEmail({
      eventType: "ESCORT_SUBMITTED_MEMBER",
      entityType: "EscortRequest",
      entityId: data.escortId,
      recipientEmail: data.memberEmail,
      subject: `Sunshine Eldercare — Home Escort Request ${data.escortNumber} Received`,
      html: memberHtml,
      text: `Home Escort request ${data.escortNumber} received for ${arrDisp} at ${data.arrivalTime}.`,
      deps,
    }),
    dispatchDeduplicatedEmail({
      eventType: "ESCORT_SUBMITTED_ADMIN",
      entityType: "EscortRequest",
      entityId: data.escortId,
      recipientEmail: config.adminNotificationAddress,
      subject: `[Admin] New Home Escort Request ${data.escortNumber} — ${data.memberName}`,
      html: adminHtml,
      text: `New Home Escort ${data.escortNumber} requested by ${data.memberName} (${arrDisp} ${data.arrivalTime}).`,
      deps,
    }),
  ]);
}

export async function notifyEscortReviewed(
  data: {
    escortId: string;
    escortNumber: string;
    memberName: string;
    memberEmail: string | null | undefined;
    approved: boolean;
    reasonOrNotes?: string | null;
    quotedCharge?: number | null;
  },
  deps?: OosNotificationDeps
) {
  const html = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Home Escort Request ${data.approved ? "Approved" : "Update"}</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Dear ${data.memberName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">
      Your Home Escort request (<strong>${data.escortNumber}</strong>) has been <strong>${data.approved ? "Approved" : "Rejected"}</strong>.
    </p>
    ${detailsTableHtml([
      ["Escort ID", data.escortNumber],
      ["Status", data.approved ? "Approved" : "Rejected"],
      ...(data.quotedCharge !== undefined && data.quotedCharge !== null
        ? [["Applicable Service Charge", `₹${data.quotedCharge.toLocaleString("en-IN")}`] as [string, string]]
        : []),
      ...(data.reasonOrNotes ? [[data.approved ? "Coordinator Notes" : "Reason", data.reasonOrNotes] as [string, string]] : []),
    ])}
  `);

  await dispatchDeduplicatedEmail({
    eventType: data.approved ? "ESCORT_APPROVED" : "ESCORT_REJECTED",
    entityType: "EscortRequest",
    entityId: data.escortId,
    recipientEmail: data.memberEmail,
    subject: `Sunshine Eldercare — Home Escort ${data.escortNumber} ${data.approved ? "Approved" : "Update"}`,
    html,
    text: `Home Escort ${data.escortNumber} was ${data.approved ? "approved" : "rejected"}.`,
    deps,
  });
}

export async function notifyEscortAssigned(
  data: {
    escortId: string;
    escortNumber: string;
    memberName: string;
    memberId: string | null;
    memberEmail: string | null | undefined;
    employeeName: string;
    employeeEmail: string | null | undefined;
    arrivalDate: Date | string;
    pickupTime: string;
    pickupLocation: string;
    destinationAddress: string;
    assignmentKey: string;
  },
  deps?: OosNotificationDeps
) {
  const arrDisp = formatDisplayDate(data.arrivalDate);

  const memberHtml = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Home Escort Coordinator Assigned</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Dear ${data.memberName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">A Sunshine Eldercare representative has been assigned for your Home Escort (<strong>${data.escortNumber}</strong>).</p>
    ${detailsTableHtml([
      ["Escort ID", data.escortNumber],
      ["Assigned Staff", data.employeeName],
      ["Pickup Date & Time", `${arrDisp} at ${data.pickupTime}`],
      ["Pickup Location", data.pickupLocation],
      ["Destination", data.destinationAddress],
    ])}
  `);

  const empHtml = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">New Home Escort Assignment: ${data.escortNumber}</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Dear ${data.employeeName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">You have been assigned a Home Escort pickup task. Please review details in the Sunshine Employee App.</p>
    ${detailsTableHtml([
      ["Escort ID", data.escortNumber],
      ["Member", `${data.memberName} (${data.memberId || "—"})`],
      ["Arrival Date & Time", `${arrDisp} at ${data.pickupTime}`],
      ["Pickup Location", data.pickupLocation],
      ["Destination", data.destinationAddress],
    ])}
  `);

  await Promise.allSettled([
    dispatchDeduplicatedEmail({
      eventType: "ESCORT_ASSIGNED_MEMBER",
      entityType: "EscortRequest",
      entityId: data.escortId,
      idempotencySuffix: data.assignmentKey,
      recipientEmail: data.memberEmail,
      subject: `Sunshine Eldercare — Staff Assigned for Home Escort ${data.escortNumber}`,
      html: memberHtml,
      text: `${data.employeeName} assigned for Home Escort ${data.escortNumber} (${arrDisp} at ${data.pickupTime}).`,
      deps,
    }),
    dispatchDeduplicatedEmail({
      eventType: "ESCORT_ASSIGNED_EMPLOYEE",
      entityType: "EscortRequest",
      entityId: data.escortId,
      idempotencySuffix: `${data.assignmentKey}:${data.employeeName}`,
      recipientEmail: data.employeeEmail,
      subject: `[Assignment] Home Escort ${data.escortNumber} — ${data.memberName}`,
      html: empHtml,
      text: `You are assigned Home Escort ${data.escortNumber} for ${data.memberName} on ${arrDisp} at ${data.pickupTime}.`,
      deps,
    }),
  ]);
}

export async function notifyEscortCompleted(
  data: {
    escortId: string;
    escortNumber: string;
    memberName: string;
    memberEmail: string | null | undefined;
    employeeName: string;
    completionRemarks?: string | null;
  },
  deps?: OosNotificationDeps
) {
  const config = getEmailConfig();
  const memberHtml = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Home Escort Completed Safely</h2>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Dear ${data.memberName},</p>
    <p style="margin:0 0 12px;color:#334155;font-size:14px;">Your Home Escort assistance (<strong>${data.escortNumber}</strong>) with <strong>${data.employeeName}</strong> has been marked Completed. Welcome home!</p>
  `);
  const adminHtml = baseLayout(`
    <h2 style="margin:0 0 14px;color:#091329;font-size:20px;">Home Escort Completed: ${data.escortNumber}</h2>
    ${detailsTableHtml([
      ["Escort ID", data.escortNumber],
      ["Member", data.memberName],
      ["Employee", data.employeeName],
      ["Completion Remarks", data.completionRemarks || "—"],
    ])}
  `);

  await Promise.allSettled([
    dispatchDeduplicatedEmail({
      eventType: "ESCORT_COMPLETED_MEMBER",
      entityType: "EscortRequest",
      entityId: data.escortId,
      recipientEmail: data.memberEmail,
      subject: `Sunshine Eldercare — Home Escort ${data.escortNumber} Completed`,
      html: memberHtml,
      text: `Home Escort ${data.escortNumber} has been marked completed by ${data.employeeName}.`,
      deps,
    }),
    dispatchDeduplicatedEmail({
      eventType: "ESCORT_COMPLETED_ADMIN",
      entityType: "EscortRequest",
      entityId: data.escortId,
      recipientEmail: config.adminNotificationAddress,
      subject: `[Admin] Home Escort ${data.escortNumber} Completed — ${data.memberName}`,
      html: adminHtml,
      text: `Home Escort ${data.escortNumber} for ${data.memberName} completed by ${data.employeeName}.`,
      deps,
    }),
  ]);
}
