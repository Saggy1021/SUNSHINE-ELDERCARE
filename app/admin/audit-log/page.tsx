import { getAuditLogs } from "@/app/actions/admin"
import { Shield, ChevronLeft, ChevronRight, Activity } from "lucide-react"
import Link from "next/link"
import { AuditLogSearch } from "./AuditLogSearch"
import { auth } from "@/auth"
import { AuthorizationService } from "@/lib/services/authorization"
import { redirect } from "next/navigation"

export const metadata = { title: "Audit Log — Sunshine Eldercare Admin" };

export default async function AdminAuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; action?: string; entityType?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login?callbackUrl=/admin/audit-log");

  const canView = await AuthorizationService.can(session.user.id, "AUDIT_VIEW");
  if (!canView) redirect("/admin");

  const params = await searchParams;
  const page = parseInt(params.page || "1", 10);
  const action = params.action || undefined;
  const entityType = params.entityType || undefined;
  const pageSize = 50;

  const { logs, total, pages } = await getAuditLogs({ page, pageSize, action, entityType });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 pb-2 border-b border-primary/10">
        <Link
          href="/admin"
          className="p-2 hover:bg-primary/10 rounded-lg transition-colors text-primary/70 hover:text-primary"
          aria-label="Back to Admin Dashboard"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold tracking-tight text-primary flex items-center gap-2">
            <Shield className="h-6 w-6 text-gold" /> Audit Log
          </h1>
          <p className="text-sm text-foreground/60 mt-1">Immutable record of administrative operations and access events.</p>
        </div>
      </div>

      <div className="bg-card rounded-sm border-2 border-primary/20 shadow-[4px_4px_0_#162850] overflow-hidden">
        <div className="p-4 border-b-2 border-primary/10 bg-muted/40">
          <AuditLogSearch initialAction={action} initialEntityType={entityType} />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-primary/5 border-b border-primary/10 text-xs font-bold text-primary uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Timestamp</th>
                <th className="px-5 py-3.5">Actor</th>
                <th className="px-5 py-3.5">Action</th>
                <th className="px-5 py-3.5">Entity</th>
                <th className="px-5 py-3.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-primary/10">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-foreground/60">
                    <Activity className="h-10 w-10 mx-auto mb-2 opacity-30 text-gold" />
                    No audit logs match your search.
                  </td>
                </tr>
              ) : (
                logs.map((log: any) => (
                  <tr key={log.id} className="hover:bg-primary/[0.03] transition-colors">
                    <td className="px-5 py-3.5 text-foreground/60 text-xs whitespace-nowrap font-mono">
                      {new Date(log.createdAt).toLocaleString("en-IN")}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-primary text-sm">{log.actor?.name || "System"}</div>
                      <div className="text-xs text-foreground/50">{log.actor?.email}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-primary/10 text-primary border border-primary/20">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="text-sm font-semibold text-foreground/80">{log.entityType}</div>
                      <div className="text-xs font-mono text-foreground/45 truncate max-w-[150px]">
                        {log.entityId}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="text-xs font-mono text-foreground/75 break-all max-w-xs bg-card/60 backdrop-blur-xs p-2 rounded-lg border border-primary/10">
                        {log.metadata ? JSON.stringify(log.metadata) : "—"}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pages > 1 && (
          <div className="p-4 border-t border-primary/10 flex items-center justify-between bg-primary/[0.02]">
            <span className="text-xs sm:text-sm text-foreground/70">
              Showing page <span className="font-bold text-primary font-mono">{page}</span> of <span className="font-bold text-primary font-mono">{pages}</span> ({total} records)
            </span>
            <div className="flex gap-2">
              <Link
                href={`/admin/audit-log?page=${Math.max(1, page - 1)}${action ? `&action=${action}` : ""}${entityType ? `&entityType=${entityType}` : ""}`}
                className={`px-3 py-1.5 border border-primary/20 bg-card/80 rounded-lg text-xs font-bold text-primary ${
                  page <= 1 ? "opacity-50 pointer-events-none" : "hover:bg-primary/10 shadow-xs"
                }`}
              >
                Previous
              </Link>
              <Link
                href={`/admin/audit-log?page=${Math.min(pages, page + 1)}${action ? `&action=${action}` : ""}${entityType ? `&entityType=${entityType}` : ""}`}
                className={`px-3 py-1.5 border border-primary/20 bg-card/80 rounded-lg text-xs font-bold text-primary ${
                  page >= pages ? "opacity-50 pointer-events-none" : "hover:bg-primary/10 shadow-xs"
                }`}
              >
                Next
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
