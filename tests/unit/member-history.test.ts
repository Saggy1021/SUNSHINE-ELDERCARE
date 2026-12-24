import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  getMemberHistoryLedgerCore,
  searchMemberHistoryDirectoryCore,
} from "@/lib/services/member-history";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");
}

async function runTests() {
  console.log("================================================================");
  console.log("Sunshine Eldercare — Admin Member History Ledger Tests");
  console.log("================================================================\n");

  // 1. Search by Name & MID with includeInactive toggle
  {
    const users = [
      {
        id: "u_active",
        name: "Mrs. Ranjana Sinha",
        email: "ranjana@example.com",
        status: "ACTIVE",
        deletedAt: null,
        memberProfile: {
          memberId: "SECS1051RAHA",
          serialNumber: 51,
          salutation: "Mrs.",
          firstName: "Ranjana",
          lastName: "Sinha",
          enrollmentDate: new Date("2026-12-01T00:00:00Z"),
        },
        subscriptions: [{ id: "s1", status: "ACTIVE" }],
        addOnPurchases: [],
      },
      {
        id: "u_archived",
        name: "Mr. Former Member",
        email: "former@example.com",
        status: "ARCHIVED",
        deletedAt: null,
        memberProfile: {
          memberId: "SECS1009FOME",
          serialNumber: 9,
          salutation: "Mr.",
          firstName: "Former",
          lastName: "Member",
          enrollmentDate: new Date("2024-01-01T00:00:00Z"),
        },
        subscriptions: [{ id: "s2", status: "EXPIRED" }],
        addOnPurchases: [],
      },
    ];

    const mockSearchDb = {
      user: {
        findMany: async ({ where }: any) => {
          const serialized = JSON.stringify(where);
          const excludeArchived = serialized.includes("ARCHIVED");
          return users.filter((u) => !(excludeArchived && u.status === "ARCHIVED"));
        },
      },
    };

    const activeOnly = await searchMemberHistoryDirectoryCore(
      { q: "", includeInactive: false, limit: 20 },
      mockSearchDb
    );
    assert.equal(activeOnly.length, 1);
    assert.equal(activeOnly[0].memberId, "SECS1051RAHA");

    const withInactive = await searchMemberHistoryDirectoryCore(
      { q: "", includeInactive: true, limit: 20 },
      mockSearchDb
    );
    assert.equal(withInactive.length, 2);
    assert.equal(withInactive.some((u) => u.memberId === "SECS1009FOME" && u.isInactive), true);
    console.log("PASS: 1. Member History search by Name/MID & includeInactive toggle verified");
  }

  // 2. Chronological Aggregation + Exact Historical Amount Paid (Never Live Catalogue)
  {
    const historicalSubAmount = 62870; // Older price paid in 2026 vs 61171 today
    const mockUser = {
      id: "u_ranjana",
      name: "Mrs. RANJANA SINHA",
      email: "ranjana@example.com",
      status: "ACTIVE",
      deletedAt: null,
      createdAt: new Date("2026-12-01T00:00:00Z"),
      memberProfile: {
        memberId: "SECS1051RAHA",
        serialNumber: 51,
        salutation: "Mrs.",
        firstName: "Ranjana",
        lastName: "Sinha",
        mobileNumber: "9830000000",
        enrollmentDate: new Date("2026-12-01T00:00:00Z"),
        preferredVisitDay: "Monday",
        preferredVisitTime: "10:00 AM",
        preferredVisitFrequency: "WEEKLY",
      },
    };

    const mockDb = {
      user: {
        findUnique: async ({ where }: any) => (where.id === "u_ranjana" ? mockUser : null),
      },
      memberProfile: {
        findFirst: async ({ where }: any) =>
          String(where.memberId?.equals || "").toUpperCase() === "SECS1051RAHA"
            ? { user: mockUser }
            : null,
      },
      subscription: {
        findMany: async () => [
          {
            id: "sub_stub_pending",
            userId: "u_ranjana",
            carePlanId: null,
            planId: null,
            customPlanId: null,
            variantType: "SINGLE",
            durationMonths: 12,
            startDate: new Date("2026-12-01T00:00:00Z"),
            endDate: new Date("2027-12-01T00:00:00Z"),
            status: "PENDING",
            createdAt: new Date("2026-12-01T07:35:19Z"),
            carePlan: null,
            plan: null,
            customPlan: null,
            application: null,
            careCases: [],
          },
          {
            id: "sub_initial",
            userId: "u_ranjana",
            carePlanId: "plan_shield",
            variantType: "SINGLE",
            durationMonths: 12,
            startDate: new Date("2026-12-01T00:00:00Z"),
            endDate: new Date("2027-12-01T00:00:00Z"),
            status: "MIGRATED",
            migratedAt: new Date("2026-12-20T00:00:00Z"),
            migrationReasonCategory: "PLAN_UPGRADE",
            migrationReasonDetails: "Upgraded to Semi Shield Shine",
            migrationMetadata: {
              newPlanName: "Semi Shield Shine",
              newTier: "SINGLE",
              newDurationMonths: 6,
            },
            createdAt: new Date("2026-12-01T07:35:31Z"),
            carePlan: { id: "plan_shield", slug: "shield-shine", name: "Shield Shine" },
            plan: null,
            customPlan: null,
            application: null,
            careCases: [
              {
                assignments: [
                  { status: "ACTIVE", employee: { firstName: "Sanju", lastName: "Gayen" } },
                ],
              },
            ],
          },
          {
            id: "sub_migrated",
            userId: "u_ranjana",
            carePlanId: "plan_semi",
            variantType: "SINGLE",
            durationMonths: 6,
            startDate: new Date("2026-12-20T00:00:00Z"),
            endDate: new Date("2027-06-20T00:00:00Z"),
            status: "ACTIVE",
            migratedFromSubscriptionId: "sub_initial",
            migrationReasonCategory: "PLAN_UPGRADE",
            migrationReasonDetails: "Upgraded to Semi Shield Shine",
            migrationMetadata: {
              previousPlanName: "Shield Shine",
              previousTier: "SINGLE",
              previousDurationMonths: 12,
            },
            createdAt: new Date("2026-12-20T09:00:00Z"),
            carePlan: { id: "plan_semi", slug: "semi-shield-shine", name: "Semi Shield Shine" },
            plan: null,
            customPlan: null,
            application: null,
            careCases: [],
          },
        ],
      },
      invoice: {
        findMany: async () => [
          {
            id: "inv_hist",
            invoiceNumber: "SEC/1070/2026-27",
            referenceNumber: "INV-1797579319743-9893",
            total: historicalSubAmount,
            paymentStatus: "PAID",
            source: "STANDARD",
            carePlanSlug: null,
            applicationId: null,
            lineItems: [
              {
                description: "Shield Shine - SINGLE (12 Months)",
                planName: "Shield Shine",
                variantType: "SINGLE",
                durationMonths: 12,
                lineTotal: historicalSubAmount,
              },
            ],
            payments: [{ status: "VERIFIED", amount: historicalSubAmount }],
          },
        ],
      },
      renewalRequest: { findMany: async () => [] },
      addOnPurchase: {
        findMany: async () => [
          {
            id: "aon_1",
            purchaseNumber: "AON-1005",
            addOnNameSnapshot: "OHA Lite",
            durationMonths: 3,
            totalHoursPurchased: 15,
            totalAmount: 8850,
            status: "ACTIVE",
            paymentStatus: "PAID",
            serviceStartDate: new Date("2026-12-22T00:00:00Z"),
            expiresAt: new Date("2027-03-21T00:00:00Z"),
            purchasedAt: new Date("2026-12-22T00:00:00Z"),
            createdAt: new Date("2026-12-22T00:00:00Z"),
            addOn: { name: "OHA Lite", billingModel: "RECURRING_DURATION" },
            invoice: { id: "inv_aon", invoiceNumber: "INV-AON-1005", referenceNumber: "INV-AON-1005" },
            payments: [{ status: "VERIFIED", amount: 8850 }],
            refunds: [],
            visitSchedules: [
              {
                weekday: "Wednesday",
                visitTime: "04:00 PM",
                frequency: "WEEKLY",
                assignedEmp: { firstName: "Arjun", lastName: "Das" },
              },
            ],
          },
        ],
      },
    };

    const ledger = await getMemberHistoryLedgerCore(
      { memberIdOrMid: "SECS1051RAHA", sortOrder: "asc" },
      mockDb
    );

    assert.ok(ledger, "Must resolve member ledger by MID");
    assert.equal(ledger.rows.length, 4);

    // Exact historical sum: 62870 + 8850 = 71720 (no double-counting of orphan stub or migration credit)
    assert.equal(ledger.summary.lifetimeAmountPaid, 71720);
    assert.equal(ledger.summary.activeServicesCount, 2); // sub_migrated + aon_1

    const initialRow = ledger.rows.find((r) => r.id === "sub:sub_initial");
    assert.ok(initialRow);
    assert.equal(initialRow.amountPaid, historicalSubAmount);
    assert.equal(initialRow.status, "Migrated");
    assert.equal(initialRow.assignedTo, "Sanju Gayen");

    const migratedRow = ledger.rows.find((r) => r.id === "sub:sub_migrated");
    assert.ok(migratedRow);
    assert.equal(migratedRow.serviceType, "Plan Migration");
    assert.ok(migratedRow.notes.includes("Upgraded to Semi Shield Shine"));

    const addonRow = ledger.rows.find((r) => r.id === "aon:aon_1");
    assert.ok(addonRow);
    assert.equal(addonRow.serviceType, "Add-On / OHA");
    assert.equal(addonRow.amountPaid, 8850);
    assert.equal(addonRow.assignedTo, "Arjun Das");
    assert.equal(addonRow.scheduleTime, "04:00 PM IST");
    console.log("PASS: 2. Chronological ledger, historical pricing (₹62,870), and OHA scheduling verified");
  }

  // 3. RBAC Enforcement & Zero Public / Member Portal Exposure
  {
    const searchRoute = readRepoFile("app/api/admin/member-history/search/route.ts");
    const ledgerRoute = readRepoFile("app/api/admin/member-history/route.ts");
    const pageSrc = readRepoFile("app/admin/member-history/page.tsx");
    const layoutSrc = readRepoFile("app/admin/layout.tsx");

    for (const src of [searchRoute, ledgerRoute]) {
      assert.ok(
        src.includes("AuthorizationService.requireAny") &&
          src.includes('"MEMBER_VIEW"') &&
          src.includes("401"),
        "Member History API routes must enforce Admin RBAC"
      );
    }
    assert.ok(
      pageSrc.includes('redirect("/login?callbackUrl=/admin/member-history")') &&
        layoutSrc.includes("/admin/member-history"),
      "Admin Member History page & sidebar link must be registered and auth-gated"
    );

    for (const publicFile of [
      "app/page.tsx",
      "app/membership/page.tsx",
      "app/dashboard/page.tsx",
      "app/dashboard/membership/page.tsx",
    ]) {
      const content = readRepoFile(publicFile);
      assert.ok(
        !content.includes("member-history") && !content.includes("MemberHistoryClient"),
        `${publicFile} must not expose Admin Member History`
      );
    }
    console.log("PASS: 3. Strict Admin RBAC & zero public/member-portal leakage verified");
  }

  console.log("\nALL ADMIN MEMBER HISTORY LEDGER TESTS PASSED!");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
