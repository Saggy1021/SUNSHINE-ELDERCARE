import { getMemberDocuments } from "@/app/actions/membership"
import { auth } from "@/auth"
import { FileText, Download } from "lucide-react"

export default async function FinancialDocumentsPage() {
  const docs = await getMemberDocuments()

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/50 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">Documents</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">Financial & Legal Documents</h1>
          <p className="text-sm text-foreground/70 mt-0.5">Securely view and download your invoices, payment receipts, and member contracts.</p>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {/* Private Documents */}
        <div className="md:col-span-2">
          <h2 className="text-xs font-bold text-primary mb-3.5 flex items-center gap-2 uppercase tracking-wider">
            <FileText className="h-4 w-4 text-gold" />
            Private Documents & Contracts
          </h2>
          <div className="grid sm:grid-cols-2 gap-3.5">
            {docs.documents.length === 0 ? (
              <p className="text-xs text-foreground/60 bg-card p-6 rounded-sm border-2 border-primary/20 col-span-2 text-center shadow-[4px_4px_0_#162850]">No private documents available at this time.</p>
            ) : (
              docs.documents.map(doc => (
                <div key={doc.id} className="bg-card p-4 rounded-sm border-2 border-primary/20 flex justify-between items-center shadow-[4px_4px_0_#162850] hover:border-gold/40 transition-transform hover:-translate-y-0.5">
                  <div className="min-w-0 pr-3">
                    <p className="font-semibold text-primary text-sm truncate">{doc.displayName}</p>
                    <p className="text-xs text-foreground/60 mt-0.5 font-mono">{doc.createdAt.toLocaleDateString('en-GB')} • <span className="uppercase text-[10px] font-semibold">{doc.documentType}</span></p>
                  </div>
                  <a href={`/api/documents/download?docId=${doc.id}`} target="_blank" rel="noopener noreferrer" className="p-2 text-primary hover:text-white hover:bg-primary rounded-sm transition-colors border-2 border-primary/20 shrink-0" title="Download Document">
                    <Download className="h-4 w-4" />
                  </a>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Invoices */}
        <div>
          <h2 className="text-xs font-bold text-primary mb-3.5 flex items-center gap-2 uppercase tracking-wider">
            <FileText className="h-4 w-4 text-gold" />
            Invoices
          </h2>
          <div className="space-y-3">
            {docs.invoices.length === 0 ? (
              <p className="text-xs text-foreground/60 bg-card p-6 rounded-sm border-2 border-primary/20 text-center shadow-[4px_4px_0_#162850]">No invoices issued yet.</p>
            ) : (
              docs.invoices.map(invoice => (
                <div key={invoice.id} className="bg-card p-4 rounded-sm border-2 border-primary/20 flex justify-between items-center shadow-[4px_4px_0_#162850] hover:border-gold/40 transition-transform hover:-translate-y-0.5">
                  <div className="min-w-0 pr-3">
                    <p className="font-semibold text-primary text-sm font-mono">{invoice.invoiceNumber}</p>
                    <p className="text-xs text-foreground/60 mt-0.5 font-mono">{invoice.issueDate.toLocaleDateString('en-GB')} • ₹{invoice.total.toString()}</p>
                  </div>
                  <a href={`/api/invoices/${invoice.id}/download`} target="_blank" rel="noopener noreferrer" className="p-2 text-primary hover:text-white hover:bg-primary rounded-lg transition-colors border border-primary/20 shrink-0 shadow-2xs" title="Download Invoice">
                    <Download className="h-4 w-4" />
                  </a>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Receipts */}
        <div>
          <h2 className="text-xs font-bold text-primary mb-3.5 flex items-center gap-2 uppercase tracking-wider">
            <FileText className="h-4 w-4 text-gold" />
            Receipts
          </h2>
          <div className="space-y-3">
            {docs.receipts.length === 0 ? (
              <p className="text-xs text-foreground/60 bg-card p-6 rounded-sm border-2 border-primary/20 text-center shadow-[4px_4px_0_#162850]">No payment receipts available.</p>
            ) : (
              docs.receipts.map(receipt => (
                <div key={receipt.id} className="bg-card p-4 rounded-sm border-2 border-primary/20 flex justify-between items-center shadow-[4px_4px_0_#162850]">
                  <div>
                    <p className="font-semibold text-primary text-sm font-mono">{receipt.receiptNumber}</p>
                    <p className="text-xs text-foreground/60 mt-0.5 font-mono">{receipt.paymentDate.toLocaleDateString('en-GB')} • ₹{receipt.amount.toString()}</p>
                  </div>
                  <span className="text-[10px] uppercase font-bold text-emerald-800 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/30">Verified</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
