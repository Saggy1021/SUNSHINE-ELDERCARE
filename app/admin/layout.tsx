import { ReactNode } from "react"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { Shield, Users, Wallet, RefreshCw, MessageSquare, ClipboardList, Package, Activity, Receipt, CalendarDays, Siren, Smartphone, Clock, FileText, Plane, History, Star } from "lucide-react"
import { AuthorizationService } from "@/lib/services/authorization"
import { WorkspaceShell } from "@/components/workspace/workspace-shell"
import { WorkspaceNavLink } from "@/components/workspace/workspace-nav-link"

export const maxDuration = 60

const ADMIN_PORTAL_ACCESS_PERMS = [
  'MEMBER_VIEW', 'EMPLOYEE_VIEW', 'ADMIN_USER_MANAGE', 'ROLE_MANAGE',
  'CONTENT_VIEW', 'PAYMENT_VIEW', 'INVOICE_VIEW', 'DOCUMENT_VIEW',
  'INQUIRY_VIEW', 'FEEDBACK_VIEW', 'CARE_CASE_VIEW', 'PLAN_VIEW',
  'PAYROLL_VIEW',
]

const EMERGENCY_ACCESS_PERMS = [
  'EMERGENCY_INCIDENT_VIEW',
  'EMERGENCY_INCIDENT_OPERATE',
  'EMERGENCY_INCIDENT_SUPERVISE',
]

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await auth()
  
  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/admin")
  }
  
  const isOwner = session.user.email === 'info.sunshineeldercare@gmail.com';
  const userPerms = isOwner ? null : await AuthorizationService.getUserPermissions(session.user.id);

  const hasAdminAccess = isOwner || ADMIN_PORTAL_ACCESS_PERMS.some((p) => userPerms?.has(p));
  const hasContentView = isOwner || Boolean(userPerms?.has('CONTENT_VIEW'));
  const hasCommunicationView = isOwner || Boolean(userPerms?.has('COMMUNICATION_VIEW'));
  const hasDocumentView = isOwner || Boolean(userPerms?.has('DOCUMENT_VIEW'));
  const hasAdminUserManage = isOwner || Boolean(userPerms?.has('ADMIN_USER_MANAGE'));
  const hasPayrollView = isOwner || Boolean(userPerms?.has('PAYROLL_VIEW'));
  const hasRoleManage = isOwner || Boolean(userPerms?.has('ROLE_MANAGE'));
  const hasEmergency = isOwner || EMERGENCY_ACCESS_PERMS.some((p) => userPerms?.has(p));
  const hasOutOfStationView = isOwner || Boolean(
    userPerms?.has('MEMBER_VIEW') ||
    userPerms?.has('MEMBER_EDIT') ||
    userPerms?.has('CARE_CASE_VIEW') ||
    userPerms?.has('CARE_CASE_MANAGE') ||
    userPerms?.has('CARE_VISIT_VIEW') ||
    userPerms?.has('CARE_VISIT_MANAGE') ||
    userPerms?.has('RENEWAL_VIEW')
  );

  if (!hasAdminAccess) {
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
    { name: "Applications & Orders", href: "/admin/orders", icon: <Package className="h-4 w-4" /> },
    { name: "Members", href: "/admin/members", icon: <Users className="h-4 w-4" /> },
    { name: "Member History", href: "/admin/member-history", icon: <History className="h-4 w-4" /> },
    { name: "Events", href: "/admin/events", icon: <CalendarDays className="h-4 w-4" /> },
    { name: "Renewals", href: "/admin/renewals", icon: <RefreshCw className="h-4 w-4" /> },
    { name: "Payments", href: "/admin/payments", icon: <Receipt className="h-4 w-4" /> },
    { name: "Inquiries", href: "/admin/inquiries", icon: <ClipboardList className="h-4 w-4" /> },
    { name: "Feedback", href: "/admin/feedback", icon: <MessageSquare className="h-4 w-4" /> },
    { name: "Staff Reviews & Cashflow", href: "/admin/staff-reviews", icon: <Star className="h-4 w-4" /> },
    { name: "Add-ons", href: "/admin/add-ons", icon: <Package className="h-4 w-4" /> },
    { name: "Care Operations", href: "/admin/care", icon: <Activity className="h-4 w-4" /> },
    { name: "Attendance", href: "/admin/attendance", icon: <Clock className="h-4 w-4" /> },
    { name: "Visit Schedule", href: "/admin/schedule", icon: <CalendarDays className="h-4 w-4" /> },
    ...(hasOutOfStationView
      ? [{ name: "Out of Station Management", href: "/admin/out-of-station", icon: <Plane className="h-4 w-4" /> }]
      : []),
    { name: "Excess Care Hours", href: "/admin/care/excess-hours", icon: <FileText className="h-4 w-4" /> },
    { name: "Apps", href: "/admin/apps", icon: <Smartphone className="h-4 w-4" /> },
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

  if (hasEmergency) {
    navItems.push({ name: "EmergencyOS", href: "/admin/emergencyos", icon: <Siren className="h-4 w-4" /> });
  }

  return (
    <WorkspaceShell
      portalName="Admin Portal"
      userDisplay={session.user.email || 'Admin User'}
      defaultCollapsed={true}
      autoCollapseOnNavigate={true}
      sidebarNav={
        <>
          {navItems.map((item) => (
            <WorkspaceNavLink key={item.href} href={item.href} icon={item.icon} tone="admin">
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
