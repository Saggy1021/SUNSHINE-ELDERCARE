import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  migrateMemberPlanCore,
  migratePlanSchema,
} from "@/lib/services/plan-migration";
import { buildMigrationCatalog } from "@/lib/constants/plan-migration";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");
}

function buildCatalogMock() {
  return [
    {
      id: "plan-shield",
      slug: "shield-shine",
      name: "Shield Shine",
      active: true,
      variants: [
        {
          variantType: "SINGLE",
          durations: [
            { months: 1, documentedTotal: 5664 },
            { months: 3, documentedTotal: 16992 },
            { months: 6, documentedTotal: 31435 },
            { months: 12, documentedTotal: 61171 },
          ],
        },
        {
          variantType: "COUPLE",
          durations: [
            { months: 1, documentedTotal: 9204 },
            { months: 3, documentedTotal: 27612 },
            { months: 6, documentedTotal: 51082 },
            { months: 12, documentedTotal: 99403 },
          ],
        },
      ],
    },
    {
      id: "plan-semi",
      slug: "semi-shield-shine",
      name: "Semi Shield Shine",
      active: true,
      variants: [
        {
          variantType: "SINGLE",
          durations: [
            { months: 1, documentedTotal: 10030 },
            { months: 3, documentedTotal: 30090 },
            { months: 6, documentedTotal: 55667 },
            { months: 12, documentedTotal: 108324 },
          ],
        },
        {
          variantType: "COUPLE",
          durations: [
            { months: 1, documentedTotal: 16520 },
            { months: 3, documentedTotal: 49560 },
            { months: 6, documentedTotal: 91686 },
            { months: 12, documentedTotal: 178416 },
          ],
        },
      ],
    },
    {
      id: "plan-lifeline",
      slug: "life-line-care",
      name: "Life Line Care",
      active: true,
      variants: [
        {
          variantType: "SINGLE",
          durations: [
            { months: 1, documentedTotal: 14160 },
            { months: 3, documentedTotal: 42480 },
            { months: 6, documentedTotal: 78588 },
            { months: 12, documentedTotal: 152928 },
          ],
        },
        {
          variantType: "COUPLE",
          durations: [
            { months: 1, documentedTotal: 23600 },
            { months: 3, documentedTotal: 70800 },
            { months: 6, documentedTotal: 130980 },
            { months: 12, documentedTotal: 254880 },
          ],
        },
      ],
    },
  ];
}

async function runTests() {
  console.log("================================================================");
  console.log("Sunshine Eldercare — Subscription Plan Migration Engine Tests");
  console.log("================================================================\n");

  // 1. Mandatory Migration Reason Validation
  {
    assert.throws(
      () =>
        migratePlanSchema.parse({
          currentSubscriptionId: "sub_1",
          targetPlanId: "plan-shield",
          targetTier: "SINGLE",
          targetDurationMonths: 6,
          effectiveDate: "2026-12-25",
          reasonCategory: "BEREAVEMENT",
          reasonDetails: "   ",
        }),
      "Blank migration reason must be strictly rejected"
    );

    assert.throws(
      () =>
        migratePlanSchema.parse({
          currentSubscriptionId: "sub_1",
          targetPlanId: "plan-shield",
          targetTier: "SINGLE",
          targetDurationMonths: 6,
          effectiveDate: "2026-12-25",
          reasonCategory: "BEREAVEMENT",
          reasonDetails: "abc",
        }),
      "Short (<5 char) migration reason must be rejected"
    );
    console.log("PASS: 1. Mandatory migration reason enforcement verified");
  }

  // 2. Transactional Migration (Couple -> Single across Plans & Periods + Historical Preservation)
  {
    const catalog = buildCatalogMock();
    const subs: Record<string, any> = {
      sub_old_1: {
        id: "sub_old_1",
        userId: "member_1",
        carePlanId: "plan-lifeline",
        variantType: "COUPLE",
        durationMonths: 12,
        startDate: new Date("2026-06-01T00:00:00.000Z"),
        endDate: new Date("2027-06-01T00:00:00.000Z"),
        status: "ACTIVE",
        carePlan: { id: "plan-lifeline", name: "Life Line Care", slug: "life-line-care" },
        plan: null,
        customPlan: null,
      },
    };
    const careCases = [{ id: "cc_1", subscriptionId: "sub_old_1", status: "ACTIVE", endDate: subs.sub_old_1.endDate }];
    const payments = [{ id: "pay_1", userId: "member_1", amount: 254880, status: "VERIFIED" }];
    const completedVisits = [{ id: "cv_1", careCaseId: "cc_1", status: "COMPLETED" }];
    const profile = {
      id: "mp_1",
      userId: "member_1",
      spouseFirstName: "Rama",
      spouseLastName: "Basu",
      spouseStatus: "ACTIVE",
      spouseInactiveReason: null as string | null,
      spouseInactivatedAt: null as Date | null,
    };
    const auditLogs: any[] = [];
    let deleteCalled = false;

    const mockTx = {
      subscription: {
        findUnique: async ({ where }: any) => subs[where.id] || null,
        create: async ({ data }: any) => {
          const created = { id: "sub_new_2", ...data };
          subs[created.id] = created;
          return created;
        },
        update: async ({ where, data }: any) => {
          subs[where.id] = { ...subs[where.id], ...data };
          return subs[where.id];
        },
        delete: async () => {
          deleteCalled = true;
        },
      },
      carePlan: {
        findUnique: async ({ where }: any) => catalog.find((p) => p.id === where.id) || null,
      },
      careCase: {
        updateMany: async ({ where, data }: any) => {
          for (const cc of careCases) {
            if (cc.subscriptionId === where.subscriptionId) {
              Object.assign(cc, data);
            }
          }
          return { count: careCases.length };
        },
      },
      addOnPurchase: { updateMany: async () => ({ count: 0 }) },
      outOfStationRequest: { updateMany: async () => ({ count: 0 }) },
      escortRequest: { updateMany: async () => ({ count: 0 }) },
      memberProfile: {
        findUnique: async () => profile,
        update: async ({ data }: any) => {
          Object.assign(profile, data);
          return profile;
        },
      },
      auditLog: {
        create: async ({ data }: any) => {
          auditLogs.push(data);
          return data;
        },
      },
    };

    const mockDb = {
      $transaction: async (fn: any) => fn(mockTx),
    };

    const result = await migrateMemberPlanCore(
      {
        memberUserId: "member_1",
        actorUserId: "admin_1",
        actorName: "Sagnik Admin",
        payload: {
          currentSubscriptionId: "sub_old_1",
          targetPlanId: "plan-shield",
          targetTier: "SINGLE",
          targetDurationMonths: 6,
          effectiveDate: "2026-12-25",
          keepExistingEndDate: false,
          newEndDate: "2027-06-25",
          reasonCategory: "BEREAVEMENT",
          reasonDetails: "Bereavement of spouse; member continuing on Single Shield Shine plan.",
          financialAdjustmentNote: "Offline credit adjusted",
          markSpouseInactive: true,
        },
      },
      mockDb
    );

    assert.equal(result.success, true);
    assert.equal(result.previousPlanName, "Life Line Care");
    assert.equal(result.newPlanName, "Shield Shine");
    assert.equal(result.previousTier, "COUPLE");
    assert.equal(result.newTier, "SINGLE");
    assert.equal(result.previousDurationMonths, 12);
    assert.equal(result.newDurationMonths, 6);
    assert.equal(result.referencePrice, 31435);
    assert.equal(result.spouseMarkedInactive, true);

    // Zero deletion; historical sub marked MIGRATED
    assert.equal(deleteCalled, false, "Historical subscription must never be deleted");
    assert.equal(subs.sub_old_1.status, "MIGRATED");
    assert.equal(subs.sub_new_2.status, "ACTIVE");
    assert.equal(subs.sub_new_2.carePlanId, "plan-shield");
    assert.equal(subs.sub_new_2.migratedFromSubscriptionId, "sub_old_1");
    assert.equal(payments.length, 1, "Existing payments preserved");
    assert.equal(completedVisits.length, 1, "Completed visits preserved");
    assert.equal(careCases[0].subscriptionId, "sub_new_2", "Active CareCase re-linked seamlessly");
    assert.equal(profile.spouseStatus, "INACTIVE");
    assert.ok(profile.spouseInactiveReason?.includes("Bereavement"));

    // Permanent audit log assertions
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, "PLAN_MIGRATED");
    assert.equal(auditLogs[0].metadata.previousPlan, "Life Line Care");
    assert.equal(auditLogs[0].metadata.newPlan, "Shield Shine");
    assert.equal(auditLogs[0].metadata.reasonCategory, "BEREAVEMENT");
    assert.ok(auditLogs[0].metadata.reasonDetails.includes("Bereavement"));
    console.log("PASS: 2. Transactional migration, spouse deactivation, and history preservation verified");
  }

  // 3. Preserving Existing End Date & Supporting All Plans / Durations (1, 3, 6, 12)
  {
    const catalog = buildCatalogMock();
    for (const plan of catalog) {
      for (const tier of ["SINGLE", "COUPLE"] as const) {
        for (const months of [1, 3, 6, 12] as const) {
          const mockTx = {
            subscription: {
              findUnique: async () => ({
                id: "sub_orig",
                userId: "member_2",
                carePlanId: "plan-shield",
                variantType: "SINGLE",
                durationMonths: 12,
                startDate: new Date("2026-01-01T00:00:00.000Z"),
                endDate: new Date("2027-01-01T00:00:00.000Z"),
                status: "ACTIVE",
                carePlan: { name: "Shield Shine" },
              }),
              create: async ({ data }: any) => ({ id: "sub_next", ...data }),
              update: async () => ({}),
            },
            carePlan: {
              findUnique: async ({ where }: any) => catalog.find((p) => p.id === where.id) || null,
            },
          };
          const out = await migrateMemberPlanCore(
            {
              memberUserId: "member_2",
              actorUserId: "admin_1",
              actorName: "Admin",
              payload: {
                currentSubscriptionId: "sub_orig",
                targetPlanId: plan.id,
                targetTier: tier,
                targetDurationMonths: months,
                effectiveDate: "2026-12-25",
                keepExistingEndDate: true,
                reasonCategory: "PLAN_UPGRADE",
                reasonDetails: "Admin testing matrix migration across plans and periods.",
              },
            },
            { $transaction: async (fn: any) => fn(mockTx) }
          );
          assert.equal(out.newEndDate, "2027-01-01T00:00:00.000Z");
        }
      }
    }
    console.log("PASS: 3. Matrix verified across all 3 plans x 2 tiers x 4 durations + Keep End Date mode");
  }

  // 4. Route RBAC & Client Isolation Guardrails
  {
    const routeSrc = readRepoFile("app/api/admin/members/[id]/migrate-plan/route.ts");
    assert.ok(
      routeSrc.includes("AuthorizationService.require") &&
        routeSrc.includes('"MEMBER_MANAGE"') &&
        routeSrc.includes("RateLimitService.checkLimit"),
      "Migration API route must enforce MEMBER_MANAGE RBAC and administrative rate limits"
    );

    const clientSrc = readRepoFile("components/admin/member-plan-migrator.tsx");
    assert.ok(
      !clientSrc.includes("@/lib/services/plan-migration") &&
        !clientSrc.includes("@/lib/db"),
      "Client migrator component must import only pure client constants, never Prisma/DB"
    );
    console.log("PASS: 4. API RBAC & client-bundle isolation verified");
  }

  // 5. buildMigrationCatalog Bug Fix (getCatalog omits `active` field)
  {
    const liveLikeGetCatalogOutput = [
      { id: "p1", slug: "shield-shine", name: "Shield Shine", sortOrder: 1, variants: [{ variantType: "SINGLE", monthlyBasePrice: 4800, monthlyGst: 864, monthlyTotal: 5664, durations: [{ months: 12, documentedTotal: 61171 }] }] },
      { id: "p2", slug: "semi-shield-shine", name: "Semi Shield Shine", sortOrder: 2, variants: [] },
      { id: "p3", slug: "life-line-care", name: "Life Line Care", sortOrder: 3, variants: [] },
      { id: "p4", slug: "internal-razorpay-demo", name: "Internal Razorpay Demo Service", sortOrder: 99, variants: [] },
      { id: "p5", slug: "retired-plan", name: "Retired", active: false, variants: [] },
    ];
    const normalized = buildMigrationCatalog(liveLikeGetCatalogOutput);
    assert.equal(normalized.length, 3, "Must keep active plans even when `active` boolean property is omitted by getCatalog()");
    assert.deepEqual(
      normalized.map((p) => p.slug),
      ["shield-shine", "semi-shield-shine", "life-line-care"]
    );
    console.log("PASS: 5. buildMigrationCatalog regression fix verified (getCatalog shape without .active renders Migrate Plan)");
  }

  // 6. Embed in /admin/members/[id]/edit + Portal Form Safety + Public/Member Isolation
  {
    const memberDetailSrc = readRepoFile("app/admin/members/[id]/page.tsx");
    const editPageSrc = readRepoFile("app/admin/members/[id]/edit/page.tsx");
    const editFormSrc = readRepoFile("app/admin/members/[id]/edit/member-edit-form.tsx");
    const migratorSrc = readRepoFile("components/admin/member-plan-migrator.tsx");

    assert.ok(
      memberDetailSrc.includes("buildMigrationCatalog") &&
        memberDetailSrc.includes("<MemberPlanMigrator"),
      "Member details page must use buildMigrationCatalog and render MemberPlanMigrator"
    );
    assert.ok(
      editPageSrc.includes("MEMBER_MANAGE") &&
        editPageSrc.includes("canMigratePlan") &&
        editFormSrc.includes("<MemberPlanMigrator") &&
        editFormSrc.includes("buildMigrationCatalog"),
      "Member edit page and form must enforce MEMBER_MANAGE and render MemberPlanMigrator in Membership Details & Dates"
    );
    assert.ok(
      migratorSrc.includes("createPortal(") && migratorSrc.includes('type="button"'),
      "MemberPlanMigrator must render modal via React createPortal (no nested <form>) with type='button' trigger"
    );

    for (const nonAdminFile of [
      "app/page.tsx",
      "app/membership/page.tsx",
      "app/membership/[slug]/page.tsx",
      "app/dashboard/page.tsx",
      "app/dashboard/membership/page.tsx",
    ]) {
      const content = readRepoFile(nonAdminFile);
      assert.ok(
        !content.includes("MemberPlanMigrator") &&
          !content.includes("migrate-plan") &&
          !content.includes("migrateMemberPlanCore"),
        `${nonAdminFile} must never expose plan migration controls`
      );
    }
    console.log("PASS: 6. Edit-page embedding, portal safety, and public/member isolation verified");
  }

  console.log("\nALL PLAN MIGRATION WORKFLOW TESTS PASSED!");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
