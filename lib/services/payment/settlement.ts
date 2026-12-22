import { db } from '@/lib/db';
import { DocumentSequenceService } from '@/lib/services/document-sequence';
import { MemberIdentityService } from '@/lib/services/member-identity';
import { notificationService } from '@/lib/services/notification';
import { calculateEndDate } from '@/lib/services/dates';
import { calculateAddOnValidityEndDate, activateAddOnPurchasesForInvoiceInTx } from '@/lib/services/add-ons/purchases';
import { parseCalendarDateToUTC } from '@/lib/utils/calendar-date';
import { getBusinessTodayKey } from '@/lib/services/out-of-station/date-utils';

export interface SettleSuccessfulPaymentInput {
  orderId?: string;
  paymentId?: string;
  invoiceId?: string;
  providerPaymentId: string; // Razorpay payment ID (e.g. pay_xxx)
  provider?: string; // e.g. "RAZORPAY"
  amountInPaise?: number;
  currency?: string;
  verifiedById?: string | null; // null for automated settlements, or admin user ID
  metadata?: Record<string, any>;
}

export interface SettlePaymentResult {
  success: boolean;
  alreadyVerified: boolean;
  paymentId?: string;
  invoiceId?: string;
  subscriptionId?: string;
  isOverpayment?: boolean;
  error?: string;
}

/**
 * Shared transactional settlement function.
 * Ensures exactly-once payment verification, invoice issuance, receipt minting,
 * subscription lifecycle transition, and audit logging.
 *
 * Safe against concurrent calls between Webhooks and Checkout Return.
 */
export async function settleSuccessfulPayment(
  input: SettleSuccessfulPaymentInput
): Promise<SettlePaymentResult> {
  const {
    orderId,
    paymentId,
    invoiceId,
    providerPaymentId,
    provider = 'RAZORPAY',
    amountInPaise,
    currency,
    verifiedById = null,
    metadata,
  } = input;

  if (!providerPaymentId) {
    throw new Error('providerPaymentId is required for payment settlement');
  }

  // Foreign-key integrity: Automated settlement must set Payment.verifiedById to null
  // because verifiedById references User(id). Automated actor identity is preserved in metadata.
  const isAutomatedSettlement =
    !verifiedById ||
    (typeof verifiedById === 'string' &&
      (verifiedById.startsWith('RAZORPAY') ||
        verifiedById.startsWith('SYSTEM') ||
        verifiedById.includes('WEBHOOK') ||
        verifiedById.includes('CHECKOUT')));

  const resolvedVerifiedById = isAutomatedSettlement ? null : verifiedById;
  const auditActorUserId = isAutomatedSettlement ? null : verifiedById;

  const actorIdentity =
    metadata?.actor ||
    (typeof verifiedById === 'string' &&
    (verifiedById.startsWith('RAZORPAY') || verifiedById.startsWith('SYSTEM'))
      ? verifiedById
      : provider === 'RAZORPAY'
      ? 'RAZORPAY_SYSTEM'
      : 'SYSTEM_AUTOMATED');

  // 1. Locate the internal payment record using strictly prioritised matching
  let payment: any = null;

  const paymentInclude = {
    invoice: {
      include: { lineItems: true },
    },
    renewalRequest: {
      include: { addOns: true, carePlan: true },
    },
    user: {
      include: { memberProfile: true },
    },
  };

  // Priority 1: Exact Razorpay Order ID match using providerRef (or initial reference)
  if (orderId) {
    payment = await db.payment.findFirst({
      where: {
        OR: [
          { providerRef: orderId },
          { reference: orderId },
        ],
      },
      include: paymentInclude,
    });

    // If an Order ID was supplied, do NOT silently select another attempt by invoice ID
    if (!payment) {
      return {
        success: false,
        alreadyVerified: false,
        error: 'PAYMENT_CONTEXT_NOT_FOUND',
      };
    }

    // Reject conflicting identifiers
    if (payment.providerRef && payment.providerRef !== orderId) {
      return {
        success: false,
        alreadyVerified: false,
        error: 'PAYMENT_ORDER_ID_CONFLICT',
      };
    }
  }

  // Priority 2: If no Order ID match exists (or not supplied), resolve by exact Payment ID
  if (!payment && (providerPaymentId || paymentId)) {
    payment = await db.payment.findFirst({
      where: {
        OR: [
          paymentId ? { id: paymentId } : undefined,
          providerPaymentId ? { reference: providerPaymentId } : undefined,
        ].filter(Boolean) as any,
      },
      include: paymentInclude,
    });
  }

  // Priority 3: Invoice fallback ONLY when NO provider identifier was supplied and candidate is unambiguous
  if (!payment && !orderId && invoiceId) {
    const candidates = await db.payment.findMany({
      where: {
        invoiceId,
        status: 'PENDING',
      },
      include: paymentInclude,
    });

    if (candidates.length === 1) {
      payment = candidates[0];
    } else if (candidates.length > 1) {
      return {
        success: false,
        alreadyVerified: false,
        error: 'AMBIGUOUS_PAYMENT_CONTEXT',
      };
    }
  }

  if (!payment) {
    return {
      success: false,
      alreadyVerified: false,
      error: 'PAYMENT_CONTEXT_NOT_FOUND',
    };
  }

  // 2. Idempotency Check: If already verified, exit cleanly
  if (payment.status === 'VERIFIED') {
    return {
      success: true,
      alreadyVerified: true,
      paymentId: payment.id,
      invoiceId: payment.invoiceId || undefined,
    };
  }

  // 3. Amount and currency validation
  const expectedPaise = Math.round(payment.amount.toNumber() * 100);
  if (amountInPaise !== undefined && amountInPaise !== expectedPaise) {
    throw new Error(
      `Payment amount mismatch: Expected ${expectedPaise} paise, but received ${amountInPaise} paise. Settlement halted.`
    );
  }

  if (currency && currency.toUpperCase() !== payment.currency.toUpperCase()) {
    throw new Error(
      `Payment currency mismatch: Expected ${payment.currency}, received ${currency}. Settlement halted.`
    );
  }

  // 4. Atomic Transactional Settlement
  let createdSubscriptionId: string | undefined;
  let wasConcurrentlySettled = false;
  let isSecondaryOverpayment = false;

  const targetInvoiceId = payment.invoiceId || invoiceId;
  if (!targetInvoiceId) {
    throw new Error(`Invoice missing for payment ${payment.id}`);
  }

  await db.$transaction(async (tx) => {
    // A. Shared Invoice Locking via SELECT ... FOR UPDATE
    let lockedInvoice: {
      id: string;
      paymentStatus: string;
      status: string;
      invoiceNumber: string | null;
      customerName: string | null;
      customerEmail: string | null;
      customerAddress: string | null;
      customerPhone: string | null;
      issueDate: Date;
      planId: string | null;
      source?: string | null;
      applicationId?: string | null;
      isGstTaxInvoice?: boolean;
    } | null = null;

    if (typeof (tx as any).$queryRaw === 'function') {
      const lockedInvoices = await (tx as any).$queryRaw`
        SELECT
          id,
          "paymentStatus",
          status,
          "invoiceNumber",
          "customerName",
          "customerEmail",
          "customerAddress",
          "customerPhone",
          "issueDate",
          "planId",
          source,
          "applicationId",
          "isGstTaxInvoice"
        FROM "Invoice"
        WHERE id = ${targetInvoiceId}
        FOR UPDATE
      `;
      if (Array.isArray(lockedInvoices) && lockedInvoices.length > 0) {
        lockedInvoice = lockedInvoices[0];
      }
    }

    if (!lockedInvoice) {
      lockedInvoice = await tx.invoice.findUnique({
        where: { id: targetInvoiceId },
        include: { lineItems: true },
      });
    }

    if (!lockedInvoice) {
      throw new Error(`Invoice ${targetInvoiceId} not found during locked settlement`);
    }

    const isInvoiceAlreadyPaid = lockedInvoice.paymentStatus === 'PAID';

    // B. Secondary Captured Payment on an Already-Paid Invoice
    if (isInvoiceAlreadyPaid) {
      const updateResult = await tx.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: {
          status: 'VERIFIED',
          verifiedAt: new Date(),
          providerRef: payment.providerRef || orderId || undefined,
          reference: providerPaymentId,
          provider,
          verifiedById: resolvedVerifiedById,
          metadata: {
            ...(metadata || {}),
            settlementRole: 'SECONDARY_OVERPAYMENT',
            reconciliationStatus: 'NEEDS_REFUND_OR_CREDIT',
            refundDecisionOutstanding: true,
            secondaryCapturedPaymentId: providerPaymentId,
            secondaryCapturedOrderId: orderId || payment.providerRef || null,
            actor: actorIdentity,
            automatedVerification: !resolvedVerifiedById,
            note: 'Invoice already PAID. Genuine payment captured as secondary overpayment; invoice-level settlement suppressed.',
          },
        },
      });

      if (updateResult.count === 0) {
        wasConcurrentlySettled = true;
        return;
      }

      await tx.auditLog.create({
        data: {
          actorUserId: auditActorUserId,
          action: 'PAYMENT_OVERPAYMENT_RECORDED',
          entityType: 'Payment',
          entityId: payment.id,
          metadata: {
            invoiceId: lockedInvoice.id,
            paymentId: payment.id,
            orderId: orderId || payment.providerRef || null,
            providerPaymentId,
            reconciliationStatus: 'NEEDS_REFUND_OR_CREDIT',
            refundDecisionOutstanding: true,
            actor: actorIdentity,
            note: 'Invoice already PAID. Genuine payment captured as secondary overpayment. Outstanding refund or credit decision required.',
          },
        },
      });

      isSecondaryOverpayment = true;
      return;
    }

    // C. Primary Settlement (Invoice is NOT already PAID)
    const updateResult = await tx.payment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: {
        status: 'VERIFIED',
        verifiedAt: new Date(),
        providerRef: payment.providerRef || orderId || undefined,
        reference: providerPaymentId,
        provider,
        verifiedById: resolvedVerifiedById,
        metadata: {
          ...(metadata || {}),
          settlementRole: 'PRIMARY_SETTLEMENT',
          actor: actorIdentity,
          automatedVerification: !resolvedVerifiedById,
        },
      },
    });

    if (updateResult.count === 0) {
      wasConcurrentlySettled = true;
      return;
    }

    // Finalize Invoice: Generate official invoice number exactly once and mark PAID
    const now = new Date();
    let officialInvoiceNumber = lockedInvoice.invoiceNumber;
    if (!officialInvoiceNumber) {
      officialInvoiceNumber = await DocumentSequenceService.generateInvoiceNumber(now, tx);
    }

    const customerName = lockedInvoice.customerName || payment.user?.name || 'Member';
    const customerEmail = lockedInvoice.customerEmail || payment.user?.email || '';
    const customerAddress = lockedInvoice.customerAddress || payment.user?.memberProfile?.serviceAddress || '';
    const customerPhone = lockedInvoice.customerPhone || payment.user?.memberProfile?.mobileNumber || '';

    await tx.invoice.update({
      where: { id: lockedInvoice.id },
      data: {
        status: 'ISSUED',
        paymentStatus: 'PAID',
        paidDate: now,
        issueDate: lockedInvoice.status === 'DRAFT' ? now : lockedInvoice.issueDate,
        invoiceNumber: officialInvoiceNumber,
        customerName,
        customerEmail,
        customerAddress,
        customerPhone,
      },
    });

    // 1. Generate/Ensure unique Member ID on first verified capture
    const memberVariantType =
      payment.renewalRequest?.variantType ||
      payment.invoice?.lineItems?.[0]?.variantType ||
      (lockedInvoice as any).lineItems?.[0]?.variantType ||
      'SINGLE';

    await MemberIdentityService.ensureMemberIdForUser(
      payment.userId,
      memberVariantType,
      tx
    );

    // If new registration (non-renewal), ensure permanent original enrollmentDate is recorded once
    if (!payment.renewalRequest && tx.memberProfile?.findUnique) {
      const existingProfile = await tx.memberProfile.findUnique({
        where: { userId: payment.userId },
        select: { enrollmentDate: true, dateOfEnrollment: true },
      });
      if (existingProfile && !existingProfile.enrollmentDate && !existingProfile.dateOfEnrollment && tx.memberProfile?.update) {
        await tx.memberProfile.update({
          where: { userId: payment.userId },
          data: { enrollmentDate: now, dateOfEnrollment: now },
        });
      }
    }

    // 2. Generate Single Immutable Receipt Snapshot
    const receiptNumber = await DocumentSequenceService.generateReceiptNumber(now, tx);
    const createdReceipt = await tx.receipt.create({
      data: {
        receiptNumber,
        invoiceId: lockedInvoice.id,
        paymentId: payment.id,
        userId: payment.userId,
        customerName,
        customerEmail,
        customerAddress,
        amount: payment.amount,
        currency: payment.currency,
        paymentMethod: provider === 'RAZORPAY' ? 'ONLINE' : payment.paymentMethod,
        paymentReference: providerPaymentId,
        paymentDate: now,
        relatedPlanName:
          payment.renewalRequest?.planName ||
          payment.renewalRequest?.carePlan?.name ||
          payment.invoice?.lineItems?.[0]?.planName ||
          (lockedInvoice as any).lineItems?.[0]?.planName ||
          'Membership Care Plan',
      },
    });

    // 3. Register Receipt in MemberDocument (if supported by client)
    if (tx.memberDocument && typeof tx.memberDocument.create === 'function') {
      const existingReceiptDoc = typeof tx.memberDocument.findUnique === 'function'
        ? await tx.memberDocument.findUnique({
            where: { receiptId: createdReceipt.id },
          })
        : null;
      if (!existingReceiptDoc) {
        await tx.memberDocument.create({
          data: {
            userId: payment.userId,
            documentType: 'RECEIPT',
            displayName: `Money Receipt - ${receiptNumber}`,
            mimeType: 'application/pdf',
            receiptId: createdReceipt.id,
            status: 'ACTIVE',
            visibility: 'PRIVATE',
          },
        });
      }

      // Also register Invoice in MemberDocument if not already registered
      const existingInvDoc = typeof tx.memberDocument.findUnique === 'function'
        ? await tx.memberDocument.findUnique({
            where: { invoiceId: lockedInvoice.id },
          })
        : null;
      if (!existingInvDoc) {
        await tx.memberDocument.create({
          data: {
            userId: payment.userId,
            documentType: 'INVOICE',
            displayName: `${lockedInvoice.isGstTaxInvoice ? 'Tax Invoice' : 'Service Invoice'} - ${officialInvoiceNumber}`,
            mimeType: 'application/pdf',
            invoiceId: lockedInvoice.id,
            status: 'ACTIVE',
            visibility: 'PRIVATE',
          },
        });
      }
    }

    // 4. Membership / Subscription Lifecycle Transition
    if (payment.renewalRequest) {
      const renewal = payment.renewalRequest;
      const isFuture = renewal.requestedStartDate > now;

      const newSub = await tx.subscription.create({
        data: {
          userId: renewal.userId,
          carePlanId: renewal.carePlanId,
          variantType: renewal.variantType,
          durationMonths: renewal.durationMonths,
          startDate: renewal.requestedStartDate,
          endDate: renewal.calculatedEndDate,
          status: isFuture ? 'SCHEDULED' : 'ACTIVE',
        },
      });
      createdSubscriptionId = newSub.id;

      if (renewal.addOns && renewal.addOns.length > 0) {
        await tx.subscriptionAddOn.createMany({
          data: renewal.addOns.map((addon: any) => ({
            subscriptionId: newSub.id,
            addOnId: addon.addOnId,
          })),
        });
      }

      // Expire prior active subscription to prevent overlapping active memberships
      if (renewal.currentSubscriptionId && !isFuture) {
        await tx.subscription.updateMany({
          where: {
            id: renewal.currentSubscriptionId,
            status: { not: 'EXPIRED' },
          },
          data: {
            status: 'EXPIRED',
            endDate: now,
          },
        });
      }

      // Complete Renewal Request
      await tx.renewalRequest.update({
        where: { id: renewal.id },
        data: { status: 'COMPLETED' },
      });

      // Audit Log for Primary Settlement
      await tx.auditLog.create({
        data: {
          actorUserId: auditActorUserId,
          action: 'PAYMENT_VERIFIED',
          entityType: 'Payment',
          entityId: payment.id,
          metadata: {
            invoiceId: lockedInvoice.id,
            subscriptionId: newSub.id,
            providerPaymentId,
            orderId,
            provider,
            actor: actorIdentity,
            settlementRole: 'PRIMARY_SETTLEMENT',
          },
        },
      });
    } else if (lockedInvoice.planId) {
      // Direct plan subscription purchase (outside renewal workflow)
      const lineItem = payment.invoice?.lineItems?.[0] || (lockedInvoice as any).lineItems?.[0];
      const durationMonths = lineItem?.durationMonths || 1;
      const purchaseVariantType = lineItem?.variantType || 'SINGLE';
      const calculatedEndDate = calculateEndDate(now, durationMonths);

      // Check if planId matches a CarePlan or legacy Plan
      const carePlan = await tx.carePlan.findFirst({
        where: { OR: [{ id: lockedInvoice.planId }, { slug: lockedInvoice.planId }] },
      });

      let legacyPlanId: string | null = null;
      if (!carePlan && lockedInvoice.planId) {
        const legacyPlan = await tx.plan.findUnique({
          where: { id: lockedInvoice.planId },
        });
        legacyPlanId = legacyPlan?.id || null;
      }

      const application = lockedInvoice.applicationId && typeof tx.membershipApplication?.findUnique === 'function'
        ? await tx.membershipApplication.findUnique({
            where: { id: lockedInvoice.applicationId },
            include: { addOns: true },
          })
        : null;

      let activeSubId: string;
      if (application) {
        // Approved MembershipApplication -> Verified Razorpay payment activates membership immediately
        await tx.subscription.updateMany({
          where: {
            userId: payment.userId,
            status: 'ACTIVE',
          },
          data: {
            status: 'EXPIRED',
            endDate: now,
          },
        });

        const appEndDate = calculateEndDate(now, Number(application.durationMonths || durationMonths));
        const newSub = await tx.subscription.create({
          data: {
            userId: payment.userId,
            carePlanId: application.carePlanId || carePlan?.id || null,
            planId: legacyPlanId,
            variantType: application.variantType || purchaseVariantType,
            durationMonths: Number(application.durationMonths || durationMonths),
            startDate: now,
            endDate: appEndDate,
            status: 'ACTIVE',
            approvalStatus: 'APPROVED',
            requiresAdminReview: false,
            approvedById: application.approvedById || null,
            approvedAt: application.approvedAt || now,
            applicationId: application.id,
            checkoutOrderRef: officialInvoiceNumber,
          },
        });
        activeSubId = newSub.id;

        // Materialize approved application add-ons into active AddOnPurchase records strictly upon verified payment
        if (application.addOns && application.addOns.length > 0 && typeof tx.addOnPurchase?.create === 'function') {
          for (const appAddon of application.addOns) {
            const pIdemKey = `app-settled-${application.id}-${appAddon.addOnId}`;
            const existingP = typeof tx.addOnPurchase?.findUnique === 'function'
              ? await tx.addOnPurchase.findUnique({ where: { idempotencyKey: pIdemKey } })
              : null;
            if (existingP) continue;

            let seqNum = `AON-${Date.now()}-${Math.floor(Math.random() * 999)}`;
            if (tx.addOnSequence?.upsert) {
              const seq = await tx.addOnSequence.upsert({
                where: { id: 'AON_SEQ' },
                update: { current: { increment: 1 } },
                create: { id: 'AON_SEQ', current: 1001 },
              });
              seqNum = `AON-${seq.current}`;
            }

            const addonStartDate = parseCalendarDateToUTC(getBusinessTodayKey(now)) || now;
            const addonExpiresAt =
              appAddon.billingModel === 'RECURRING_DURATION' && appAddon.durationMonths
                ? calculateAddOnValidityEndDate(addonStartDate, appAddon.durationMonths)
                : null;

            const createdPurchase = await tx.addOnPurchase.create({
              data: {
                purchaseNumber: seqNum,
                userId: payment.userId,
                memberProfileId: payment.user?.memberProfile?.id || null,
                subscriptionId: activeSubId,
                applicationId: application.id,
                addOnId: appAddon.addOnId,
                durationOptionId: appAddon.durationOptionId || null,
                addOnNameSnapshot: appAddon.addOnNameSnapshot,
                billingModel: appAddon.billingModel,
                durationMonths: appAddon.durationMonths,
                quantity: appAddon.quantity || 1,
                unitHours: appAddon.unitHours,
                totalHoursPurchased: appAddon.totalHoursPurchased,
                hoursUsed: 0,
                hoursRemaining: appAddon.totalHoursPurchased,
                baseAmount: appAddon.baseAmount,
                taxRate: appAddon.taxRate,
                taxAmount: appAddon.taxAmount,
                totalAmount: appAddon.totalAmount,
                gstRegisteredAtPurchase: appAddon.gstRegisteredAtQuote,
                gstinSnapshot: appAddon.gstinSnapshot,
                taxTreatmentSnapshot: appAddon.taxTreatmentSnapshot,
                status: 'ACTIVE',
                paymentStatus: 'PAID',
                approvalStatus: 'APPROVED',
                requiresAdminReview: false,
                approvedById: application.approvedById || null,
                approvedAt: application.approvedAt || now,
                fulfillmentStatus: 'NOT_SCHEDULED',
                source: 'APPLICATION_APPROVED',
                invoiceId: lockedInvoice.id,
                idempotencyKey: pIdemKey,
                activatedAt: now,
                serviceStartDate: addonStartDate,
                expiresAt: addonExpiresAt,
                createdById: payment.userId,
              },
            });

            if (typeof tx.subscriptionAddOn?.findFirst === 'function') {
              const exLink = await tx.subscriptionAddOn.findFirst({
                where: { subscriptionId: activeSubId, addOnId: appAddon.addOnId },
              });
              if (!exLink) {
                await tx.subscriptionAddOn
                  .create({ data: { subscriptionId: activeSubId, addOnId: appAddon.addOnId } })
                  .catch(() => {});
              }
            }

            if (typeof tx.payment?.updateMany === 'function') {
              await tx.payment
                .updateMany({
                  where: { id: payment.id, addOnPurchaseId: null },
                  data: { addOnPurchaseId: createdPurchase.id },
                })
                .catch(() => {});
            }
          }
        }

        // Complete application and invalidate paymentToken (single-use)
        await tx.membershipApplication.update({
          where: { id: application.id },
          data: {
            status: 'PAYMENT_SUCCESSFUL',
            paidAt: now,
            paymentToken: null,
          },
        });
      } else {
        const requiresAdminApproval = lockedInvoice.source === 'PUBLIC_CHECKOUT';
        if (requiresAdminApproval) {
          const newSub = await tx.subscription.create({
            data: {
              userId: payment.userId,
              carePlanId: carePlan?.id || null,
              planId: legacyPlanId,
              variantType: purchaseVariantType,
              durationMonths,
              startDate: null,
              endDate: null,
              status: 'PENDING',
              approvalStatus: 'PENDING_APPROVAL',
              requiresAdminReview: true,
              checkoutOrderRef: officialInvoiceNumber,
            },
          });
          activeSubId = newSub.id;
        } else {
          // Expire prior active subscription to prevent overlapping active memberships
          await tx.subscription.updateMany({
            where: {
              userId: payment.userId,
              status: 'ACTIVE',
            },
            data: {
              status: 'EXPIRED',
              endDate: now,
            },
          });

          // Check if there is an existing PENDING subscription created for this user (e.g. via admin onboarding)
          const pendingSub = typeof tx.subscription?.findFirst === 'function'
            ? await tx.subscription.findFirst({
                where: {
                  userId: payment.userId,
                  status: 'PENDING',
                  OR: [
                    carePlan?.id ? { carePlanId: carePlan.id } : undefined,
                    legacyPlanId ? { planId: legacyPlanId } : undefined,
                  ].filter(Boolean) as any,
                },
                orderBy: { createdAt: 'desc' },
              })
            : null;

          if (pendingSub && pendingSub.status === 'PENDING') {
            const isFuture = Boolean(pendingSub.startDate && pendingSub.startDate > now);
            const updatedSub = await tx.subscription.update({
              where: { id: pendingSub.id },
              data: {
                status: isFuture ? 'SCHEDULED' : 'ACTIVE',
                approvalStatus: 'APPROVED',
              },
            });
            activeSubId = updatedSub.id;
          } else {
            const newSub = await tx.subscription.create({
              data: {
                userId: payment.userId,
                carePlanId: carePlan?.id || null,
                planId: legacyPlanId,
                variantType: purchaseVariantType,
                durationMonths,
                startDate: now,
                endDate: calculatedEndDate,
                status: 'ACTIVE',
              },
            });
            activeSubId = newSub.id;
          }
        }
      }
      createdSubscriptionId = activeSubId;

      await tx.auditLog.create({
        data: {
          actorUserId: auditActorUserId,
          action: 'PAYMENT_VERIFIED',
          entityType: 'Payment',
          entityId: payment.id,
          metadata: {
            invoiceId: lockedInvoice.id,
            subscriptionId: activeSubId,
            providerPaymentId,
            orderId,
            provider,
            actor: actorIdentity,
            settlementRole: 'PRIMARY_SETTLEMENT',
          },
        },
      });
    }

    // 5. Activate (or mark PENDING_APPROVAL for admin review) any standalone/bundled AddOnPurchase linked to this Invoice
    await activateAddOnPurchasesForInvoiceInTx(tx, {
      invoiceId: lockedInvoice.id,
      paymentId: payment.id,
      subscriptionId: createdSubscriptionId || undefined,
      now,
      actorUserId: auditActorUserId,
    });
  });

  if (wasConcurrentlySettled) {
    return {
      success: true,
      alreadyVerified: true,
      paymentId: payment.id,
      invoiceId: targetInvoiceId,
    };
  }

  if (isSecondaryOverpayment) {
    return {
      success: true,
      alreadyVerified: false,
      isOverpayment: true,
      paymentId: payment.id,
      invoiceId: targetInvoiceId,
    };
  }

  // 5. Fire asynchronous notifications outside of $transaction (primary settlement only)
  try {
    const updatedSub = await db.subscription.findFirst({
      where: { userId: payment.userId },
      include: { addOns: { include: { addOn: true } } },
      orderBy: { createdAt: 'desc' },
    });

    if (updatedSub) {
      notificationService
        .onPaymentVerified(payment, {
          status: updatedSub.status,
          startDate: updatedSub.startDate,
          endDate: updatedSub.endDate,
          carePlanId: updatedSub.carePlanId,
          variantType: updatedSub.variantType,
          durationMonths: updatedSub.durationMonths,
          addOns: updatedSub.addOns,
        })
        .catch((e) => console.error('Notification dispatch error:', e));

      // Notify configured administrator when an approved application payment completes
      if ((updatedSub as any).applicationId) {
        import('@/lib/services/email').then(async ({ emailService }) => {
          const { getEmailConfig } = await import('@/lib/services/email/config');
          const cfg = getEmailConfig();
          if (!cfg.adminNotificationAddress) return;
          await emailService.send({
            to: cfg.adminNotificationAddress,
            subject: `Approved Membership Payment Received — Subscription Activated`,
            html: `<p>Approved membership payment verified cleanly (Payment ID: ${payment.id}). Membership subscription ${updatedSub.id} and approved add-ons are now ACTIVE.</p>`,
          });
        }).catch(() => {});
      }
    }
  } catch (notifErr) {
    console.error('Failed to trigger post-payment notification dispatch:', notifErr);
  }

  return {
    success: true,
    alreadyVerified: false,
    paymentId: payment.id,
    invoiceId: targetInvoiceId,
    subscriptionId: createdSubscriptionId,
  };
}
