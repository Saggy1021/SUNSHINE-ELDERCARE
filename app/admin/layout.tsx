import { ReactNode } from "react"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { Shield, Users, Wallet, RefreshCw, MessageSquare, ClipboardList, Package, Activity, Receipt, CalendarDays, Siren, Smartphone, Clock, FileText } from "lucide-react"
import { AuthorizationService } from "@/lib/services/authorization"
import { WorkspaceShell } from "@/components/workspace/workspace-shell"
import { WorkspaceNavLink } from "@/components/workspace/workspace-nav-link"

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await auth()
  
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin")
  }
  
  const isOwner = session.user.email === 'info.sunshineeldercare@gmail.com';
  const [
    hasAdminAccess,
    hasContentView,
    hasCommunicationView,
    hasDocumentView,
    hasAdminUserManage,
    hasPayrollView,
    hasRoleManage,
  ] = isOwner
    ? [true, true, true, true, true, true, true]
    : await Promise.all([
        AuthorizationService.hasAdminPortalAccess(session.user.id, session.user.email),
        AuthorizationService.can(session.user.id, 'CONTENT_VIEW', session.user.email),
        AuthorizationService.can(session.user.id, 'COMMUNICATION_VIEW', session.user.email),
        AuthorizationService.can(session.user.id, 'DOCUMENT_VIEW', session.user.email),
        AuthorizationService.can(session.user.id, 'ADMIN_USER_MANAGE', session.user.email),
        AuthorizationService.can(session.user.id, 'PAYROLL_VIEW', session.user.email),
        AuthorizationService.can(session.user.id, 'ROLE_MANAGE', session.user.email),
      ]);

  if (!hasAdminAccess) {
    const hasEmergency = await AuthorizationService.hasEmergencyAccess(session.user.id, session.user.email);
    if (hasEmergency) {
      redirect("/emergencyos");
    }
    // If they don't have admin access, check if they are an employee (for the operational portal)
    if (
      session.user.role === 'EMPLOYEE' ||
      session.user.role === 'STAFF' || 
      session.user.role === 'CAREGIVER'
    ) {
      redirect("/employee");
    }
    // Otherwise, standard member
    redirect("/dashboard");
  }

  const navItems = [
    { name: "Dashboard", href: "/admin", icon: <Activity className="h-4 w-4" /> },
    { name: "Members", href: "/admin/members", icon: <Users className="h-4 w-4" /> },
    { name: "Events", href: "/admin/events", icon: <CalendarDays className="h-4 w-4 text-[#B08A4A]" /> },
    { name: "Renewals", href: "/admin/renewals", icon: <RefreshCw className="h-4 w-4" /> },
    { name: "Payments", href: "/admin/payments", icon: <Receipt className="h-4 w-4" /> },
    { name: "Inquiries", href: "/admin/inquiries", icon: <ClipboardList className="h-4 w-4" /> },
    { name: "Feedback", href: "/admin/feedback", icon: <MessageSquare className="h-4 w-4" /> },
    { name: "Add-ons", href: "/admin/add-ons", icon: <Package className="h-4 w-4" /> },
    { name: "Care Operations", href: "/admin/care", icon: <Activity className="h-4 w-4" /> },
    { name: "Attendance", href: "/admin/attendance", icon: <Clock className="h-4 w-4 text-[#B08A4A]" /> },
    { name: "Visit Schedule", href: "/admin/schedule", icon: <CalendarDays className="h-4 w-4" /> },
    { name: "Excess Care Hours", href: "/admin/care/excess-hours", icon: <FileText className="h-4 w-4 text-[#B08A4A]" /> },
    { name: "Apps", href: "/admin/apps", icon: <Smartphone className="h-4 w-4 text-[#B08A4A]" /> },
    { name: "Audit Log", href: "/admin/audit-log", icon: <Shield className="h-4 w-4" /> },
  ]

  if (hasContentView) {
    navItems.push({ name: "Content (CMS)", href: "/admin/content", icon: <ClipboardList className="h-4 w-4" /> });
  }

  if (hasCommunicationView) {
    navItems.push({ name: "Communications", href: "/admin/communications", icon: <MessageSquare className="h-4 w-4" /> });
  }

  if (hasDocumentView) {
    navItems.push({ name: "Documents", href: "/admin/documents", icon: <ClipboardList className="h-4 w-4" /> });
  }

  if (hasAdminUserManage) {
    navItems.push({ name: "Employees", href: "/admin/employees", icon: <Users className="h-4 w-4" /> });
  }

  if (hasPayrollView) {
    navItems.push({ name: "Payroll & Payslips", href: "/admin/payroll", icon: <Wallet className="h-4 w-4" /> });
  }

  if (hasRoleManage) {
    navItems.push({ name: "Roles", href: "/admin/roles", icon: <Shield className="h-4 w-4" /> });
  }

  const hasEmergency = isOwner || await AuthorizationService.hasEmergencyAccess(session.user.id, session.user.email);
  if (hasEmergency) {
    navItems.push({ name: "EmergencyOS", href: "/admin/emergencyos", icon: <Siren className="h-4 w-4 text-red-500" /> });
  }

  return (
    <WorkspaceShell
      portalName="Admin Portal"
      userDisplay={session.user.email || 'Admin User'}
      sidebarNav={
        <>
          {navItems.map((item) => (
            <WorkspaceNavLink key={item.href} href={item.href} icon={item.icon}>
              {item.name}
            </WorkspaceNavLink>
          ))}
        </>
      }
    >
      <div className="space-y-8 pb-12">
        {children}
      </div>
    </WorkspaceShell>
  )
}
