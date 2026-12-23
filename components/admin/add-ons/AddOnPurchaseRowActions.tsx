"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarClock,
  CalendarPlus,
  Download,
  Edit3,
  FileText,
  MoreHorizontal,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";

interface AddOnPurchaseRowActionsProps {
  purchase: {
    id: string;
    purchaseNumber: string;
    billingModel: string;
    status: string;
    paymentStatus: string;
    totalHoursPurchased: number | null;
    invoice: { id: string } | null;
  };
  permissions: {
    canManagePlan: boolean;
    canVerifyPayment: boolean;
    canScheduleVisit: boolean;
    canEditPurchase: boolean;
  };
  onManageVisits: () => void;
  onScheduleSingleVisit: () => void;
  onVerifyPayment: () => void;
  onEdit: () => void;
  onAdjustHours: () => void;
  onInspectLogs: () => void;
  onRefund: () => void;
}

export function AddOnPurchaseRowActions({
  purchase,
  permissions,
  onManageVisits,
  onScheduleSingleVisit,
  onVerifyPayment,
  onEdit,
  onAdjustHours,
  onInspectLogs,
  onRefund,
}: AddOnPurchaseRowActionsProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; openUp: boolean } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isPaid = purchase.paymentStatus === "PAID";
  const isActive = purchase.status === "ACTIVE";
  const isRefunded = purchase.status === "REFUNDED" || purchase.paymentStatus === "REFUNDED";
  const isCancelled = purchase.status === "CANCELLED";
  const isRecurringOha = purchase.billingModel === "RECURRING_DURATION";

  const showVerifyPayment =
    permissions.canVerifyPayment && !isPaid && !isRefunded && !isCancelled;
  const showManageVisits = permissions.canScheduleVisit && isActive && isPaid && isRecurringOha;
  const showScheduleSingle = permissions.canScheduleVisit && isActive && isPaid && !isRecurringOha;
  const showEdit = permissions.canEditPurchase && !isRefunded;
  const showAdjustHours =
    permissions.canManagePlan && purchase.totalHoursPurchased !== null && isPaid;
  const showRefund =
    permissions.canVerifyPayment && isPaid && purchase.status !== "REFUNDED";

  const updateMenuPosition = () => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const estimatedMenuHeight = 260;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedMenuHeight && rect.top > estimatedMenuHeight;
    const menuWidth = 192;
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
    const top = openUp ? Math.max(8, rect.top - 6) : Math.min(window.innerHeight - 8, rect.bottom + 6);
    setCoords({ top, left, openUp });
  };

  useEffect(() => {
    if (!open) return;
    updateMenuPosition();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onScrollOrResize = () => setOpen(false);

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open]);

  const handleAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
      {showVerifyPayment ? (
        <button
          type="button"
          onClick={onVerifyPayment}
          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer"
        >
          <ShieldCheck className="h-3 w-3" />
          Verify Payment
        </button>
      ) : showManageVisits ? (
        <button
          type="button"
          onClick={onManageVisits}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-[#091329] hover:border-[#091329] hover:bg-[#091329] hover:text-white transition-colors cursor-pointer"
        >
          <CalendarClock className="h-3 w-3" />
          Manage Visits
        </button>
      ) : showScheduleSingle ? (
        <button
          type="button"
          onClick={onScheduleSingleVisit}
          className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 transition-colors cursor-pointer"
        >
          <CalendarPlus className="h-3 w-3" />
          Schedule
        </button>
      ) : showEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <Edit3 className="h-3 w-3" />
          Edit
        </button>
      ) : (
        <button
          type="button"
          onClick={onInspectLogs}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <FileText className="h-3 w-3" />
          View Logs
        </button>
      )}

      <button
        ref={buttonRef}
        type="button"
        aria-label={`More actions for ${purchase.purchaseNumber}`}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => {
          if (!open) updateMenuPosition();
          setOpen((v) => !v);
        }}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
        title="More Actions"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: "fixed",
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              transform: coords.openUp ? "translateY(-100%)" : undefined,
            }}
            className="z-[90] w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-xl text-xs text-slate-700"
          >
            {showManageVisits && (
              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(onManageVisits)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 font-medium text-slate-900 cursor-pointer"
              >
                <CalendarClock className="h-3.5 w-3.5 text-[#091329]" />
                Manage Visits
              </button>
            )}
            {showScheduleSingle && (
              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(onScheduleSingleVisit)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 font-medium text-slate-900 cursor-pointer"
              >
                <CalendarPlus className="h-3.5 w-3.5 text-blue-600" />
                Schedule Visit
              </button>
            )}
            {showVerifyPayment && (
              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(onVerifyPayment)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-amber-50 font-medium text-amber-900 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-amber-700" />
                Verify Payment
              </button>
            )}
            {showEdit && (
              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(onEdit)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5 text-indigo-600" />
                Edit
              </button>
            )}
            {showAdjustHours && (
              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(onAdjustHours)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
                Hours
              </button>
            )}
            {purchase.invoice && (
              <a
                role="menuitem"
                href={`/api/invoices/${purchase.invoice.id}/download`}
                target="_blank"
                rel="noreferrer"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                Download PDF
              </a>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => handleAction(onInspectLogs)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-slate-500" />
              View Logs
            </button>
            {showRefund && (
              <>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAction(onRefund)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-rose-600 hover:bg-rose-50 font-medium cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Refund
                </button>
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
