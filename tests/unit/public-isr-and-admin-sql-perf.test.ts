import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

console.log("================================================================");
console.log("Sunshine Eldercare — Public Edge ISR, Admin SQL & Brand Tests");
console.log("================================================================\n");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");
}

// 1. Public Routes Must Remain Edge-Cacheable (No RootLayout auth() or force-dynamic)
{
  const rootLayout = readRepoFile("app/layout.tsx");
  assert.ok(
    !rootLayout.includes("await auth(") && !rootLayout.includes('from "@/auth"'),
    "RootLayout must not call auth() so public pages and _rsc prefetches can cache at Vercel CDN edge"
  );

  for (const pubRoute of [
    "app/page.tsx",
    "app/about-us/page.tsx",
    "app/services/page.tsx",
    "app/services/[slug]/page.tsx",
    "app/moments-of-care/page.tsx",
    "app/faqs/page.tsx",
    "app/contact-us/page.tsx",
    "app/membership/page.tsx",
    "app/membership/[slug]/page.tsx",
    "app/apps/page.tsx",
  ]) {
    const src = readRepoFile(pubRoute);
    assert.ok(
      !src.includes("force-dynamic"),
      `${pubRoute} must not export force-dynamic`
    );
    assert.ok(
      src.includes("export const revalidate ="),
      `${pubRoute} must configure ISR revalidate interval`
    );
  }

  const planDetail = readRepoFile("app/membership/[slug]/page.tsx");
  assert.ok(
    planDetail.includes("generateStaticParams") &&
      !planDetail.includes("searchParams") &&
      !planDetail.includes("await auth("),
    "Membership detail page must export generateStaticParams and avoid server searchParams/auth() reads"
  );

  const configurator = readRepoFile("components/yoga/membership-detail-configurator.tsx");
  assert.ok(
    configurator.includes("useSearchParams"),
    "MembershipDetailConfigurator must read query params client-side inside Suspense"
  );

  const navbar = readRepoFile("components/yoga/navbar.tsx");
  const calc = readRepoFile("components/yoga/price-calculator.tsx");
  assert.ok(
    navbar.includes("useClientAuthStatus") && calc.includes("useClientAuthStatus"),
    "Navbar and PriceCalculator must use non-blocking client session check"
  );
  console.log("PASS: 1. Public pages decoupled from SSR auth() & configured for Edge ISR");
}

// 2. Loading Skeletons Present for High-Traffic Public & Admin Routes
{
  for (const loader of [
    "app/membership/loading.tsx",
    "app/membership/[slug]/loading.tsx",
    "app/faqs/loading.tsx",
    "app/services/loading.tsx",
    "app/admin/loading.tsx",
    "app/admin/orders/loading.tsx",
    "app/admin/members/loading.tsx",
    "app/admin/employees/loading.tsx",
    "app/admin/renewals/loading.tsx",
    "app/admin/add-ons/loading.tsx",
    "app/admin/out-of-station/loading.tsx",
    "app/admin/inquiries/loading.tsx",
    "app/admin/feedback/loading.tsx",
    "app/admin/payroll/loading.tsx",
  ]) {
    assert.ok(fs.existsSync(path.join(process.cwd(), loader)), `Missing route skeleton ${loader}`);
  }
  console.log("PASS: 2. Instant navigation loading.tsx skeletons verified");
}

// 3. RBAC Read Security & Permission Cache Invalidation Preserved
{
  const adminActions = readRepoFile("app/actions/admin.ts");
  assert.ok(
    adminActions.includes("async function requireReadPermission") &&
      adminActions.includes("const session = await auth()") &&
      adminActions.includes("AuthorizationService.require(session.user.id, permission"),
    "requireReadPermission must continue enforcing strict session + AuthorizationService permission checks"
  );

  const authz = readRepoFile("lib/services/authorization.ts");
  const rolesSvc = readRepoFile("lib/services/roles.ts");
  const adminUsersSvc = readRepoFile("lib/services/admin-users.ts");
  assert.ok(
    authz.includes("admin-permissions") &&
      rolesSvc.includes("admin-permissions") &&
      adminUsersSvc.includes("admin-permissions"),
    "Permission cache must use tag invalidation across RoleService and AdminUserService mutations"
  );
  assert.ok(
    adminUsersSvc.includes("SELECT") && !adminUsersSvc.includes("passwordHash: true"),
    "getEmployeeUsers must never serialize passwordHash"
  );
  console.log("PASS: 3. Strict RBAC enforcement & permission tag invalidation verified");
}

// 4. Consolidated Single-Roundtrip Admin Queries Verified
{
  const approvalSvc = readRepoFile("lib/services/orders/approval.ts");
  const renewalSvc = readRepoFile("lib/services/renewal-management.ts");
  assert.ok(
    approvalSvc.includes("database.$queryRaw(Prisma.sql`") &&
      renewalSvc.includes("database.$queryRaw(Prisma.sql`"),
    "Orders and Renewals dashboards must expose consolidated SQL paths alongside mock-compatible fallbacks"
  );
  console.log("PASS: 4. Consolidated Admin SQL query paths verified");
}

// 5. Codebase Brand Consistency ("Sunshine Eldercare" / "Eldercare")
{
  const appDir = [
    "app/admin/apps/page.tsx",
    "components/admin/reports/MonthlyExcessHoursClient.tsx",
    "app/api/member/complaints/route.ts",
    "app/api/member/dashboard/route.ts",
    "app/api/member/documents/route.ts",
    "app/apps/page.tsx",
  ];
  for (const f of appDir) {
    const content = readRepoFile(f);
    assert.ok(
      !/Elder\s+Care|elder-care|Sunshine\s+Care\b/i.test(content),
      `${f} still contains non-standard Elder Care / Sunshine Care spelling`
    );
  }
  console.log("PASS: 5. Brand spelling consistency verified across public, admin, and member API files");
}

console.log("\nALL PUBLIC ISR, ADMIN SQL & BRAND CONSISTENCY TESTS PASSED!");
