import { getPendingPayments } from "@/app/actions/payment"
import PaymentVerificationActions from "@/components/yoga/admin/payment-verification-actions"
import { ShieldCheck, Receipt } from "lucide-react"

export default async function AdminPaymentsPage() {
  const payments = await getPendingPayments()

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end pb-2 border-b border-primary/10">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-gold" /> Payment Verification
          </h1>
          <p className="text-sm text-foreground/60 mt-1">Review and verify offline payment submissions and bank transfers.</p>
        </div>
      </div>

      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-primary/5 border-b border-primary/10 text-primary text-xs font-bold uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Member</th>
                <th className="px-5 py-3.5">Commercial Reference</th>
                <th className="px-5 py-3.5">Amount</th>
                <th className="px-5 py-3.5">Payment Method / Ref</th>
                <th className="px-5 py-3.5">Submitted</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-primary/10">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-foreground/60">
                    No pending payments found.
                  </td>
                </tr>
              ) : payments.map((payment) => (
                <tr key={payment.id} className="hover:bg-primary/[0.03] transition-colors">
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-primary">{payment.user.name || "Unknown"}</p>
                    <p className="text-xs text-foreground/60 mt-0.5">{payment.user.email}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-1.5 font-medium text-foreground/80 text-xs">
                      <Receipt className="h-3.5 w-3.5 text-gold" />
                      {payment.invoice?.invoiceNumber || payment.invoice?.referenceNumber || "N/A"}
                    </div>
                    {payment.renewalRequest && (
                      <p className="text-xs text-foreground/50 mt-1">
                        {payment.renewalRequest.planName} · {payment.renewalRequest.durationMonths}m
                      </p>
                    )}
                  </td>
                  <td className="px-5 py-3.5 font-bold font-mono tabular-nums text-primary">
                    ₹{payment.amount.toString()}
                  </td>
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-primary text-xs">{payment.paymentMethod}</p>
                    {payment.reference && (
                      <p className="text-xs text-foreground/60 font-mono mt-0.5">Ref: {payment.reference}</p>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-foreground/60 text-xs font-mono">
                    {payment.createdAt.toLocaleDateString('en-GB')}
                  </td>
                  <td className="px-5 py-3.5 flex justify-end gap-2 items-center">
                    <a
                      href={`/admin/payments/${payment.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-primary bg-card/80 hover:bg-primary/10 border border-primary/20 rounded-lg shadow-xs transition-colors"
                    >
                      View Details
                    </a>
                    <PaymentVerificationActions paymentId={payment.id} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
