import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

console.log("================================================================");
console.log("Sunshine Eldercare — Admin Portal Performance & Sidebar UI Tests");
console.log("================================================================\n");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");
}

// 1. Database Pooling Concurrency
{
  const dbSrc = readRepoFile("lib/db.ts");
  assert.ok(
    dbSrc.includes("'pgbouncer', 'true'") && dbSrc.includes("'connection_limit', '10'"),
    "Supabase Transaction Pooler URL must allow concurrent queries (connection_limit=10) and override connection_limit=1"
  );
  assert.ok(
    !dbSrc.includes("'&connection_limit=1'"),
    "Single-connection serial bottleneck (connection_limit=1) must not remain"
  );
  console.log("PASS: 1. PgBouncer concurrency limit updated cleanly (connection_limit=10 override)");
}

// 2. Proxy & Login First-Attempt Reliability
{
  const proxySrc = readRepoFile("proxy.ts");
  assert.ok(
    proxySrc.includes("matcher: ['/dashboard/:path*']"),
    "proxy.ts must scope matcher strictly to /dashboard/:path* so /admin and /login avoid redundant Proxy JWT DB lookups"
  );

  const authSrc = readRepoFile("auth.ts");
  assert.ok(
    /if\s*\(user\)\s*\{[\s\S]*return token/.test(authSrc),
    "auth.ts jwt() callback must return token immediately on initial sign-in without a redundant DB lookup"
  );

  const rateLimitSrc = readRepoFile("lib/services/rate-limit.ts");
  assert.ok(
    rateLimitSrc.includes("UNAUTHENTICATED_CATEGORIES") && rateLimitSrc.includes("if (!skipAuth)"),
    "RateLimitService.getIdentifier must skip calling auth() for unauthenticated AUTHENTICATION/OTP/public flows"
  );

  const authRouteSrc = readRepoFile("app/api/auth/[...nextauth]/route.ts");
  assert.ok(
    authRouteSrc.includes("export const maxDuration = 60"),
    "NextAuth route handler must export maxDuration = 60 for cold-start resilience"
  );

  const loginFormSrc = readRepoFile("app/login/login-form.tsx");
  assert.ok(
    loginFormSrc.includes("executeCredentialsSignIn") &&
      loginFormSrc.includes("MissingCSRF") &&
      loginFormSrc.includes("window.location.assign(callbackUrl)"),
    "LoginForm must auto-recover MissingCSRF once and perform clean full navigation without router.push + router.refresh race"
  );
  assert.ok(
    !loginFormSrc.includes("router.refresh()"),
    "LoginForm must not call router.refresh() alongside navigation"
  );
  console.log("PASS: 2. Proxy scope, initial JWT skip, CSRF recovery, & login navigation race resolved");
}

// 3. No 21x Sidebar Prefetch Stampede & Consistent Admin Yellow Sidebar Styling
{
  const navLinkSrc = readRepoFile("components/workspace/workspace-nav-link.tsx");
  assert.ok(
    navLinkSrc.includes("prefetch={false}"),
    "WorkspaceNavLink must disable automatic prefetch={true} so dynamic Admin routes do not stampede DB on mount"
  );
  assert.ok(
    !navLinkSrc.includes("onMouseEnter={handlePrefetch}"),
    "WorkspaceNavLink must not trigger speculative RSC prefetches on hover"
  );
  assert.ok(
    navLinkSrc.includes("tone = 'default'") &&
      navLinkSrc.includes("text-[#E5BC5B]") &&
      navLinkSrc.includes("text-[#FCE08B]") &&
      navLinkSrc.includes("bg-[#162850]"),
    "WorkspaceNavLink must support consistent yellow styling (text-[#E5BC5B] / text-[#FCE08B]) with preserved active #162850 highlight"
  );

  const adminLayoutSrc = readRepoFile("app/admin/layout.tsx");
  assert.ok(
    adminLayoutSrc.includes('tone="admin"'),
    "AdminLayout must pass tone=\"admin\" to all sidebar links"
  );
  assert.ok(
    !adminLayoutSrc.includes("text-[#B08A4A]") && !adminLayoutSrc.includes("text-red-500"),
    "AdminLayout must not hardcode mixed per-icon white/gold/red color overrides across sidebar items"
  );
  assert.ok(
    adminLayoutSrc.includes("AuthorizationService.getUserPermissions(session.user.id)"),
    "AdminLayout must load user permissions once per request rather than firing 8 sequential/separate AuthorizationService calls"
  );
  console.log("PASS: 3. 21x RSC prefetch storm eliminated & uniform yellow Admin sidebar styling enforced");
}

// 4. Module Query Parallelization, Scheduling Non-Blocking Backfill, & maxDuration
{
  const authzSrc = readRepoFile("lib/services/authorization.ts");
  assert.ok(
    authzSrc.includes("select: {") && !authzSrc.includes("include: {\n            permissions"),
    "AuthorizationService.getUserPermissions must use minimal select instead of 4-level full include"
  );

  const scheduleActionsSrc = readRepoFile("app/actions/care-schedule.ts");
  assert.ok(
    scheduleActionsSrc.includes("after(async () =>") &&
      scheduleActionsSrc.includes("reconcileAllEligibleMembers"),
    "getScheduleVisits must run RecurringSchedulerService reconciliation via non-blocking after()"
  );

  const excessHoursSrc = readRepoFile("lib/services/monthly-excess-hours.ts");
  assert.ok(
    excessHoursSrc.includes("const [completedVisits, members] = await Promise.all(["),
    "MonthlyExcessHoursService.calculateLiveMonthlyStatement must fetch completedVisits and members in parallel"
  );

  const rolesPageSrc = readRepoFile("app/admin/roles/page.tsx");
  assert.ok(
    rolesPageSrc.includes("Promise.all(["),
    "RolesPage must fetch roles and permissions in parallel"
  );

  const emergencyPageSrc = readRepoFile("app/admin/emergencyos/page.tsx");
  assert.ok(
    emergencyPageSrc.includes("Promise.all(["),
    "AdminEmergencyMonitoringPage must fetch feed and resolved count in parallel"
  );

  for (const pagePath of [
    "app/admin/layout.tsx",
    "app/admin/page.tsx",
    "app/admin/members/page.tsx",
    "app/admin/members/[id]/page.tsx",
    "app/admin/care/page.tsx",
    "app/admin/care/excess-hours/page.tsx",
    "app/admin/schedule/page.tsx",
    "app/admin/payments/page.tsx",
    "app/admin/renewals/page.tsx",
    "app/admin/audit-log/page.tsx",
    "app/admin/employees/page.tsx",
    "app/admin/payroll/page.tsx",
    "app/admin/roles/page.tsx",
    "app/admin/emergencyos/page.tsx",
  ]) {
    const src = readRepoFile(pagePath);
    assert.ok(src.includes("maxDuration = 60"), `${pagePath} must set maxDuration = 60`);
  }
  console.log("PASS: 4. Module queries parallelized, non-blocking schedule reconcile, & maxDuration = 60 across admin routes");
}

console.log("\nALL ADMIN PORTAL PERFORMANCE & SIDEBAR CONSISTENCY TESTS PASSED!");
