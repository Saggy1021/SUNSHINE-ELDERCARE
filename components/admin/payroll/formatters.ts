export function formatINR(amount: number | string | null | undefined): string {
  const num = typeof amount === "number" ? amount : Number(amount || 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `₹${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe)}`;
}

export function formatShortDate(input: string | Date | null | undefined): string {
  if (!input) return "-";
  const d = new Date(input);
  if (isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function getPeriodStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "PAYMENT_COMPLETED":
      return { label: "Payment Completed", className: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "PAYMENT_PARTIALLY_COMPLETED":
      return { label: "Partially Paid", className: "bg-blue-50 text-blue-700 border-blue-200" };
    case "PAYSLIPS_GENERATED":
      return { label: "Payslips Generated", className: "bg-indigo-50 text-indigo-700 border-indigo-200" };
    case "APPROVED":
      return { label: "Approved & Locked", className: "bg-teal-50 text-teal-700 border-teal-200" };
    case "PENDING_APPROVAL":
      return { label: "Pending Approval", className: "bg-amber-50 text-amber-700 border-amber-200" };
    case "CALCULATED":
      return { label: "Draft Calculated", className: "bg-slate-100 text-slate-700 border-slate-200" };
    default:
      return { label: status || "Draft", className: "bg-slate-100 text-slate-700 border-slate-200" };
  }
}

export function getPaymentBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "PAID":
      return { label: "Paid", className: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "PARTIALLY_PAID":
      return { label: "Partially Paid", className: "bg-amber-50 text-amber-700 border-amber-200" };
    default:
      return { label: "Unpaid", className: "bg-rose-50 text-rose-700 border-rose-200" };
  }
}

export function getEmailStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case "SENT":
      return { label: "Sent", className: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "FAILED":
      return { label: "Failed", className: "bg-rose-50 text-rose-700 border-rose-200" };
    case "NO_EMAIL":
      return { label: "No Email", className: "bg-amber-50 text-amber-700 border-amber-200" };
    case "NOT_SENT":
      return { label: "Not Sent", className: "bg-slate-100 text-slate-600 border-slate-200" };
    default:
      return { label: "Not Generated", className: "bg-slate-50 text-slate-500 border-slate-200" };
  }
}
