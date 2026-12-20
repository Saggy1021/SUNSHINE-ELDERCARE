import { getMemberDocuments } from "@/app/actions/membership"
import { auth } from "@/auth"
import { FileText, Download } from "lucide-react"
import { AppsService } from "@/lib/services/apps"
import { OfficialMemberAppSection } from "@/components/documents/official-member-app-section"

export default async function FinancialDocumentsPage() {
  const [docs, memberApp] = await Promise.all([
    getMemberDocuments(),
    AppsService.getPublishedAppBySlug("member-app").catch(() => null),
  ]);

  const latestRelease = memberApp?.latestRelease;
  const authoritativeDownloadUrl = latestRelease
    ? AppsService.resolveAuthoritativeDownloadUrl(latestRelease, memberApp)
    : "/api/apps/member-app/download/Sunshine-Member-Release.apk";

  const appData = latestRelease ? {
    versionName: latestRelease.versionName,
    versionCode: latestRelease.versionCode,
    fileSize: latestRelease.fileSize,
    sha256: latestRelease.sha256,
    apkUrl: authoritativeDownloadUrl,
    apkFileName: latestRelease.apkFileName || "Sunshine-Member-Release.apk",
    releasedAt: latestRelease.releasedAt,
  } : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-primary/10">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-foreground/55 mb-1">
            <span>Member</span>
            <span>/</span>
            <span className="text-primary font-bold">Documents</span>
          </nav>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary">Financial &amp; Legal Documents</h1>
          <p className="text-sm font-serif text-foreground/70 mt-0.5">Securely view and download your invoices, payment receipts, and member contracts.</p>
        </div>
      </div>

      {/* Official Sunshine Member App Installation Package */}
      <OfficialMemberAppSection app={appData} />

      <div className="grid md:grid-cols-2 gap-6">
        {/* Private Documents */}
        <div className="md:col-span-2">
          <h2 className="text-xs font-serif font-bold text-primary mb-3 flex items-center gap-2 uppercase tracking-wider">
            <FileText className="h-4 w-4 text-gold" />
            Private Documents &amp; Contracts
          </h2>
          <div className="grid sm:grid-cols-2 gap-3.5">
            {docs.documents.length === 0 ? (
              <p className="text-xs text-foreground/60 bg-card p-6 rounded-sm border-2 border-primary/20 shadow-[3px_3px_0_#162850] col-span-2 text-center">No private documents available at this time.</p>
            ) : (
              docs.documents.map(doc => (
                <div key={doc.id} className="bg-card p-4 rounded-sm border-2 border-primary/20 flex justify-between items-center shadow-[3px_3px_0_#162850] hover:-translate-y-0.5 transition-all">
                  <div className="min-w-0 pr-3">
                    <p className="font-semibold text-primary text-sm truncate">{doc.displayName}</p>
                    <p className="text-xs text-foreground/65 mt-0.5">{doc.createdAt.toLocaleDateString('en-GB')} • <span className="uppercase text-[10px] font-bold">{doc.documentType}</span></p>
                  </div>
                  <a href={`/api/documents/download?docId=${doc.id}`} target="_blank" rel="noopener noreferrer" className="p-2 text-primary hover:text-white hover:bg-primary rounded-sm transition-colors border-2 border-primary/25 shrink-0" title="Download Document">
                    <Download className="h-4 w-4" />
                  </a>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Invoices */}
        <div>
          <h2 className="text-xs font-serif font-bold text-primary mb-3 flex items-center gap-2 uppercase tracking-wider">
            <FileText className="h-4 w-4 text-gold" />
            Invoices
          </h2>
          <div className="space-y-3">
            {docs.invoices.length === 0 ? (
              <p className="text-xs text-foreground/60 bg-card p-6 rounded-sm border-2 border-primary/20 shadow-[3px_3px_0_#162850] text-center">No invoices issued yet.</p>
            ) : (
              docs.invoices.map(invoice => (
                <div key={invoice.id} className="bg-card p-4 rounded-sm border-2 border-primary/20 flex justify-between items-center shadow-[3px_3px_0_#162850] hover:-translate-y-0.5 transition-all">
                  <div className="min-w-0 pr-3">
                    <p className="font-bold text-primary text-sm font-mono">{invoice.invoiceNumber}</p>
                    <p className="text-xs text-foreground/65 mt-0.5 font-mono">{invoice.issueDate.toLocaleDateString('en-GB')} • ₹{invoice.total.toString()}</p>
                  </div>
                  <a href={`/api/invoices/${invoice.id}/download`} target="_blank" rel="noopener noreferrer" className="p-2 text-primary hover:text-white hover:bg-primary rounded-sm transition-colors border-2 border-primary/25 shrink-0" title="Download Invoice">
                    <Download className="h-4 w-4" />
                  </a>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Receipts */}
        <div>
          <h2 className="text-xs font-serif font-bold text-primary mb-3 flex items-center gap-2 uppercase tracking-wider">
            <FileText className="h-4 w-4 text-gold" />
            Receipts
          </h2>
          <div className="space-y-3">
            {docs.receipts.length === 0 ? (
              <p className="text-xs text-foreground/60 bg-card p-6 rounded-sm border-2 border-primary/20 shadow-[3px_3px_0_#162850] text-center">No payment receipts available.</p>
            ) : (
              docs.receipts.map(receipt => (
                <div key={receipt.id} className="bg-card p-4 rounded-sm border-2 border-primary/20 flex justify-between items-center shadow-[3px_3px_0_#162850] hover:-translate-y-0.5 transition-all">
                  <div className="min-w-0 pr-3">
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-primary text-sm font-mono">{receipt.receiptNumber}</p>
                      <span className="text-[10px] uppercase font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-600/30">Verified</span>
                    </div>
                    <p className="text-xs text-foreground/65 mt-0.5 font-mono">{receipt.paymentDate.toLocaleDateString('en-GB')} • ₹{receipt.amount.toString()}{receipt.relatedPlanName ? ` • ${receipt.relatedPlanName}` : ''}</p>
                  </div>
                  <a
                    href={`/api/receipts/${receipt.id}/download`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 text-primary hover:text-white hover:bg-primary rounded-sm transition-colors border-2 border-primary/25 shrink-0"
                    title="Download Money Receipt"
                  >
                    <Download className="h-4 w-4" />
                  </a>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
