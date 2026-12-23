import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  getPublicFeaturedReviewsCore,
  sanitizePublicReviewRecord,
  toggleFeedbackWebsitePublishCore,
  updateFeedbackDisplayOrderCore,
  PUBLIC_FEATURED_REVIEWS_TAG,
} from "@/lib/services/reviews";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");
}

async function runTests() {
  console.log("================================================================");
  console.log("Sunshine Eldercare — Admin-Curated Public Member Reviews Tests");
  console.log("================================================================\n");

  // 1. Prisma Schema Non-Destructive Fields & Index
  {
    const schema = readRepoFile("prisma/schema.prisma");
    assert.ok(
      schema.includes("isPublishedOnWebsite Boolean") &&
        schema.includes("displayOrder         Int?") &&
        schema.includes("publishedAt          DateTime?") &&
        schema.includes("@@index([isPublishedOnWebsite, displayOrder, createdAt])"),
      "Feedback model must declare isPublishedOnWebsite, displayOrder, publishedAt, and composite index"
    );
    console.log("PASS: 1. Prisma Feedback schema fields & index verified");
  }

  // 2. Private Field Stripping (email, phone, userId must NEVER leak publicly)
  {
    const sanitized = sanitizePublicReviewRecord({
      id: "fb_1",
      userId: "user_secret_123",
      category: "Emergency Care",
      rating: 5,
      message: "Prompt assistance when our father needed hospitalization.",
      status: "RESOLVED",
      isPublishedOnWebsite: true,
      publishedAt: new Date("2026-12-20T10:00:00Z"),
      createdAt: new Date("2026-12-19T10:00:00Z"),
      user: {
        name: "Sovona Bhattacharya",
        email: "sovona.private@example.com",
        phone: "+919999999999",
        memberProfile: {
          salutation: "Mrs.",
          firstName: "Sovona",
          lastName: "Bhattacharya",
          mobileNumber: "9999999999",
        },
      },
    });

    const json = JSON.stringify(sanitized);
    assert.ok(!json.includes("sovona.private@example.com"), "Email must never appear in public review DTO");
    assert.ok(!json.includes("9999999999"), "Phone number must never appear in public review DTO");
    assert.ok(!json.includes("user_secret_123"), "userId must never appear in public review DTO");
    assert.equal(sanitized.memberName, "Mrs. Sovona Bhattacharya");
    assert.equal(sanitized.rating, 5);
    assert.equal(sanitized.category, "Emergency Care");

    // Ensure email stored in user.name fallback is masked as Verified Member
    const maskedEmailFallback = sanitizePublicReviewRecord({
      id: "fb_2",
      category: "Care",
      rating: 5,
      message: "Very caring team.",
      createdAt: new Date(),
      user: { name: "hidden@example.com" },
    });
    assert.equal(maskedEmailFallback.memberName, "Verified Member");
    console.log("PASS: 2. Strict privacy stripping verified (zero email/phone/userId leakage)");
  }

  // 3. Unrestricted Count & Query Select Guard
  {
    let capturedArgs: any = null;
    const mockDb = {
      feedback: {
        findMany: async (args: any) => {
          capturedArgs = args;
          return Array.from({ length: 12 }).map((_, idx) => ({
            id: `fb_${idx + 1}`,
            category: "Home Healthcare",
            rating: 5,
            message: `Wonderful care experience #${idx + 1}.`,
            publishedAt: new Date("2026-12-22T00:00:00Z"),
            createdAt: new Date("2026-12-21T00:00:00Z"),
            user: {
              name: `Member ${idx + 1}`,
              memberProfile: null,
            },
          }));
        },
      },
    };

    const reviews = await getPublicFeaturedReviewsCore(mockDb);
    assert.equal(reviews.length, 12, "Must support any number of published reviews with zero hard cap");
    assert.equal(capturedArgs.take, undefined, "Public query must not enforce an artificial take limit");
    assert.deepEqual(capturedArgs.where, { isPublishedOnWebsite: true });
    assert.equal(capturedArgs.select.user.select.email, undefined, "Query must never select email");
    console.log("PASS: 3. Unrestricted published count & safe Prisma select verified (12 reviews returned)");
  }

  // 4. Toggle Publish & Ordering Mutations Write Audit Logs without Limits
  {
    const auditLogs: any[] = [];
    let stored = {
      id: "fb_toggle_1",
      isPublishedOnWebsite: false,
      publishedAt: null as Date | null,
      displayOrder: null as number | null,
    };

    const mockDb = {
      feedback: {
        findUnique: async () => stored,
        update: async ({ data }: any) => {
          stored = { ...stored, ...data };
          return stored;
        },
      },
      auditLog: {
        create: async ({ data }: any) => {
          auditLogs.push(data);
          return data;
        },
      },
    };

    const published = await toggleFeedbackWebsitePublishCore(
      {
        feedbackId: "fb_toggle_1",
        isPublishedOnWebsite: true,
        actorUserId: "admin_1",
      },
      mockDb
    );
    assert.equal(published.isPublishedOnWebsite, true);
    assert.ok(published.publishedAt instanceof Date);
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, "FEEDBACK_WEBSITE_PUBLISH_CHANGED");

    const ordered = await updateFeedbackDisplayOrderCore(
      {
        feedbackId: "fb_toggle_1",
        displayOrder: 2,
        actorUserId: "admin_1",
      },
      mockDb
    );
    assert.equal(ordered.displayOrder, 2);
    assert.equal(auditLogs[1].action, "FEEDBACK_WEBSITE_ORDER_CHANGED");

    const unpublished = await toggleFeedbackWebsitePublishCore(
      {
        feedbackId: "fb_toggle_1",
        isPublishedOnWebsite: false,
        actorUserId: "admin_1",
      },
      mockDb
    );
    assert.equal(unpublished.isPublishedOnWebsite, false);
    assert.equal(unpublished.publishedAt, null);
    console.log("PASS: 4. Toggle & displayOrder mutations + audit logging verified");
  }

  // 5. Admin RBAC, Cache Revalidation & Public UI Contracts
  {
    const adminActionsSrc = readRepoFile("app/actions/admin.ts");
    assert.ok(
      adminActionsSrc.includes("export async function toggleFeedbackWebsitePublish") &&
        adminActionsSrc.includes('requirePermission("FEEDBACK_MANAGE")') &&
        adminActionsSrc.includes("PUBLIC_FEATURED_REVIEWS_TAG") &&
        adminActionsSrc.includes('revalidatePath("/")'),
      "toggleFeedbackWebsitePublish must enforce FEEDBACK_MANAGE RBAC and revalidate public cache"
    );

    const storiesSrc = readRepoFile("components/yoga/verified-member-stories.tsx");
    assert.ok(
      storiesSrc.includes("if (!reviews || reviews.length === 0)") &&
        storiesSrc.includes("count >= 4") &&
        storiesSrc.includes("View All") &&
        storiesSrc.includes("Verified Member"),
      "VerifiedMemberStories must hide at 0 reviews, adapt grid at 1-3, and switch to carousel + View All at 4+"
    );

    const feedbackAdminSrc = readRepoFile("components/admin/feedback/AdminFeedbackClient.tsx");
    assert.ok(
      feedbackAdminSrc.includes("Live on Website:") &&
        feedbackAdminSrc.includes("Published on Website") &&
        feedbackAdminSrc.includes('role="switch"'),
      "AdminFeedbackClient must render Live on Website counter, filter tabs, and toggle switch"
    );

    assert.equal(PUBLIC_FEATURED_REVIEWS_TAG, "public-featured-reviews");
    console.log("PASS: 5. RBAC, cache revalidation, Admin controls & adaptive homepage UI verified");
  }

  console.log("\nALL ADMIN-CURATED PUBLIC MEMBER REVIEWS TESTS PASSED!");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
