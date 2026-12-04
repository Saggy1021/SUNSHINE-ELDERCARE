import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  calculateCalendarDaysRemaining,
  evaluateMemberRenewalState,
  filterRenewalRows,
  getISTTodayDateKey,
  getRenewalManagementDashboardData,
  runDailyRenewalReminderJob,
  sendRenewalReminderForSubscription,
  type EmailSenderFn,
  type RenewalDashboardRow,
} from "../../lib/services/renewal-management";
import { verifyCronAuthorization } from "../../app/api/cron/renewal-reminders/route";
import { membershipExpiryReminderEmail } from "../../lib/services/email/templates";

// Simple load .env.local so live DB read-only assertions work under `npx tsx`
for (const envFile of [".env.local", ".env"]) {
  const full = path.join(process.cwd(), envFile);
  if (fs.existsSync(full)) {
    const raw = fs.readFileSync(full, "utf8");
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx > 0) {
        const k = trimmed.slice(0, idx).trim();
        const v = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
        if (!process.env[k]) process.env[k] = v;
      }
    }
  }
}

console.log("================================================================");
console.log("Running Sunshine Eldercare — Renewal Management Test Suite");
console.log("================================================================");

function createMockDb(seed: {
  subscriptions: any[];
  renewalRequests?: any[];
}) {
  const logs: any[] = [];
  const subs = seed.subscriptions.map((s) => ({
    ...s,
    renewalReminderLogs: logs.filter((l) => l.subscriptionId === s.id),
  }));

  const refreshSubLogs = (subId: string) =>
    logs.filter((l) => l.subscriptionId === subId);

  const mockDb: any = {
    subscription: {
      findMany: async () =>
        subs
          .filter((s) => ["ACTIVE", "EXPIRING"].includes(s.status))
          .map((s) => ({
            ...s,
            renewalReminderLogs: refreshSubLogs(s.id),
          })),
      findUnique: async ({ where }: any) => {
        const found = subs.find((s) => s.id === where.id);
        if (!found) return null;
        return {
          ...found,
          renewalReminderLogs: refreshSubLogs(found.id),
        };
      },
    },
    renewalRequest: {
      findMany: async () => seed.renewalRequests || [],
    },
    renewalReminderLog: {
      findUnique: async ({ where }: any) => {
        if (where.autoCycleKey) {
          return logs.find((l) => l.autoCycleKey === where.autoCycleKey) || null;
        }
        return logs.find((l) => l.id === where.id) || null;
      },
      create: async ({ data }: any) => {
        if (data.autoCycleKey) {
          const dup = logs.find((l) => l.autoCycleKey === data.autoCycleKey);
          if (dup) {
            const err: any = new Error("Unique constraint failed on autoCycleKey");
            err.code = "P2002";
            throw err;
          }
        }
        const row = {
          id: `log_${logs.length + 1}`,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        logs.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const idx = logs.findIndex((l) => l.id === where.id);
        if (idx === -1) throw new Error("Log not found");
        logs[idx] = { ...logs[idx], ...data, updatedAt: new Date() };
        return logs[idx];
      },
    },
    _logs: logs,
  };

  return mockDb;
}

async function runTests() {
  // Reference business date in Asia/Kolkata: 2026-12-03T10:00:00+05:30 (2026-12-03)
  const fixedNow = new Date("2026-12-03T04:30:00.000Z");
  const todayKey = getISTTodayDateKey(fixedNow);
  assert.strictEqual(todayKey, "2026-12-03");

  // 1-4. Calendar-day window checks (30d, 15d, 7d, 31d)
  console.log("\n--- 1. Testing 30 / 15 / 7 / 31 Day Expiry Windows ---");
  assert.strictEqual(calculateCalendarDaysRemaining(new Date("2027-01-02T00:00:00.000Z"), todayKey), 30);
  assert.strictEqual(calculateCalendarDaysRemaining(new Date("2026-12-18T00:00:00.000Z"), todayKey), 15);
  assert.strictEqual(calculateCalendarDaysRemaining(new Date("2026-12-10T00:00:00.000Z"), todayKey), 7);
  assert.strictEqual(calculateCalendarDaysRemaining(new Date("2027-01-03T00:00:00.000Z"), todayKey), 31);

  const sampleRows: RenewalDashboardRow[] = [
    {
      subscriptionId: "sub_30",
      userId: "u1",
      memberId: "SECS1001",
      memberName: "Mrs. Ananya Sen",
      spouseName: "N/A",
      memberEmail: "ananya@example.com",
      sponsorName: null,
      sponsorEmail: null,
      serviceStartDate: "2026-10-02",
      serviceStartDateDisplay: "02 Oct 2026",
      membershipEndDate: "2027-01-02",
      membershipEndDateDisplay: "02 Jan 2027",
      planName: "Shield Shine",
      membershipDisplay: "Shield Shine — Single (3 Months)",
      membershipType: "Single",
      variantType: "SINGLE",
      durationMonths: 3,
      subscriptionStatus: "ACTIVE",
      daysRemaining: 30,
      renewalStatus: "EXPIRING_SOON",
      renewalStatusLabel: "Expiring Soon",
      reminderStatus: "NOT_SENT",
      reminderStatusLabel: "Not Sent",
      lastReminderSentAt: null,
      reminderSentCount: 0,
      reminderHistory: [],
      activeRenewalRequest: null,
    },
    {
      subscriptionId: "sub_15",
      userId: "u2",
      memberId: "SECS1002",
      memberName: "Mr. Subrata Bose",
      spouseName: "N/A",
      memberEmail: "subrata@example.com",
      sponsorName: null,
      sponsorEmail: null,
      serviceStartDate: "2026-09-18",
      serviceStartDateDisplay: "18 Sep 2026",
      membershipEndDate: "2026-12-18",
      membershipEndDateDisplay: "18 Dec 2026",
      planName: "Shield Shine",
      membershipDisplay: "Shield Shine — Single (3 Months)",
      membershipType: "Single",
      variantType: "SINGLE",
      durationMonths: 3,
      subscriptionStatus: "ACTIVE",
      daysRemaining: 15,
      renewalStatus: "EXPIRING_SOON",
      renewalStatusLabel: "Expiring Soon",
      reminderStatus: "NOT_SENT",
      reminderStatusLabel: "Not Sent",
      lastReminderSentAt: null,
      reminderSentCount: 0,
      reminderHistory: [],
      activeRenewalRequest: null,
    },
    {
      subscriptionId: "sub_7",
      userId: "u3",
      memberId: "SECD1003",
      memberName: "Mrs. Ketaki Mukherjee",
      spouseName: "Mr. Goutam Mukherji",
      memberEmail: "ketaki@example.com",
      sponsorName: "Mr. Tathagata",
      sponsorEmail: "sponsor@example.com",
      serviceStartDate: "2026-09-10",
      serviceStartDateDisplay: "10 Sep 2026",
      membershipEndDate: "2026-12-10",
      membershipEndDateDisplay: "10 Dec 2026",
      planName: "Shield Shine",
      membershipDisplay: "Shield Shine — Couple (3 Months)",
      membershipType: "Couple",
      variantType: "COUPLE",
      durationMonths: 3,
      subscriptionStatus: "ACTIVE",
      daysRemaining: 7,
      renewalStatus: "REMINDER_SENT",
      renewalStatusLabel: "Reminder Sent",
      reminderStatus: "AUTO_SENT",
      reminderStatusLabel: "Auto Reminder Sent",
      lastReminderSentAt: "2026-12-03T03:30:00.000Z",
      reminderSentCount: 2,
      reminderHistory: [],
      activeRenewalRequest: null,
    },
    {
      subscriptionId: "sub_31",
      userId: "u4",
      memberId: "SECS1004",
      memberName: "Dr. Ashim Roy",
      spouseName: "N/A",
      memberEmail: "ashim@example.com",
      sponsorName: null,
      sponsorEmail: null,
      serviceStartDate: "2026-10-03",
      serviceStartDateDisplay: "03 Oct 2026",
      membershipEndDate: "2027-01-03",
      membershipEndDateDisplay: "03 Jan 2027",
      planName: "Life Line Care",
      membershipDisplay: "Life Line Care — Single (3 Months)",
      membershipType: "Single",
      variantType: "SINGLE",
      durationMonths: 3,
      subscriptionStatus: "ACTIVE",
      daysRemaining: 31,
      renewalStatus: "ACTIVE",
      renewalStatusLabel: "Active",
      reminderStatus: "NOT_SENT",
      reminderStatusLabel: "Not Sent",
      lastReminderSentAt: null,
      reminderSentCount: 0,
      reminderHistory: [],
      activeRenewalRequest: null,
    },
  ];

  const upcoming30 = filterRenewalRows(sampleRows, "UPCOMING");
  assert.deepStrictEqual(
    upcoming30.map((r) => r.subscriptionId),
    ["sub_30", "sub_15", "sub_7"],
    "30d, 15d, and 7d memberships appear in upcoming 30-day list; 31d must be excluded"
  );
  assert.deepStrictEqual(
    filterRenewalRows(sampleRows, "EXPIRING_15").map((r) => r.subscriptionId),
    ["sub_15", "sub_7"]
  );
  assert.deepStrictEqual(
    filterRenewalRows(sampleRows, "EXPIRING_7").map((r) => r.subscriptionId),
    ["sub_7"]
  );
  assert.deepStrictEqual(
    filterRenewalRows(sampleRows, "UPCOMING", "ketaki").map((r) => r.subscriptionId),
    ["sub_7"]
  );
  console.log("  ✓ PASS: 30d, 15d, 7d appear cleanly; 31d excluded; filters & search verified.");

  // 5-12. Automatic 7-day job, Member & Sponsor emails, Missing emails, Partial failure, Idempotency, Manual repeat
  console.log("\n--- 2. Testing 7-Day Automated Job, Member/Sponsor Delivery, Idempotency & Manual Reminders ---");
  const sentEmails: Array<{ to: string; subject: string; text: string }> = [];

  const mockEmailSender: EmailSenderFn = async (req) => {
    const to = Array.isArray(req.to) ? req.to[0] : req.to;
    if (to === "broken-sponsor@example.com") {
      return { success: false, providerConfigured: true, error: "550 Mailbox unavailable" };
    }
    sentEmails.push({ to, subject: req.subject, text: req.text || "" });
    return { success: true, providerConfigured: true, messageId: `msg_${sentEmails.length}` };
  };

  const dbMock = createMockDb({
    subscriptions: [
      {
        // Eligible exact 7-day member with distinct member + sponsor emails
        id: "sub_exact_7",
        userId: "user_7",
        status: "ACTIVE",
        variantType: "COUPLE",
        durationMonths: 3,
        startDate: new Date("2026-09-10T00:00:00.000Z"),
        endDate: new Date("2026-12-10T00:00:00.000Z"),
        carePlan: { name: "Shield Shine" },
        user: {
          id: "user_7",
          name: "Ketaki Mukherjee",
          email: "ketaki.member@example.com",
          memberProfile: {
            memberId: "SECD1005KEEE",
            salutation: "Mrs",
            firstName: "KETAKI",
            lastName: "MUKHERJEE",
            spouseSalutation: "Mr",
            spouseFirstName: "GOUTAM",
            spouseLastName: "MUKHERJI",
            email: "ketaki.member@example.com",
            sponsor: {
              salutation: "Mr",
              firstName: "Tathagata",
              lastName: "Mukherjee",
              fullName: "Tathagata Mukherjee",
              email: "tathagata.sponsor@example.com",
            },
          },
          subscriptions: [],
          renewalRequests: [],
        },
      },
      {
        // Eligible exact 7-day member with missing sponsor email & missing member email on one side / partial fail test
        id: "sub_partial_fail_7",
        userId: "user_pf",
        status: "ACTIVE",
        variantType: "SINGLE",
        durationMonths: 3,
        startDate: new Date("2026-09-10T00:00:00.000Z"),
        endDate: new Date("2026-12-10T00:00:00.000Z"),
        carePlan: { name: "Life Line Care" },
        user: {
          id: "user_pf",
          name: "Bela Misra",
          email: "bela.member@example.com",
          memberProfile: {
            memberId: "SECS1013BERA",
            salutation: "Mrs",
            firstName: "BELA",
            lastName: "MISRA",
            email: "bela.member@example.com",
            sponsor: {
              salutation: "Mr",
              fullName: "Saswata Misra",
              email: "broken-sponsor@example.com",
            },
          },
          subscriptions: [],
          renewalRequests: [],
        },
      },
      {
        // Eligible exact 7-day member with NO member email and NO sponsor email
        id: "sub_missing_email_7",
        userId: "user_me",
        status: "ACTIVE",
        variantType: "SINGLE",
        durationMonths: 3,
        startDate: new Date("2026-09-10T00:00:00.000Z"),
        endDate: new Date("2026-12-10T00:00:00.000Z"),
        carePlan: { name: "Life Line Care" },
        user: {
          id: "user_me",
          name: "Chabi Mukherjee",
          email: null,
          memberProfile: {
            memberId: "SECS1007CHEE",
            salutation: "Mrs",
            firstName: "CHABI",
            lastName: "MUKHERJEE",
            email: null,
            sponsor: null,
          },
          subscriptions: [],
          renewalRequests: [],
        },
      },
      {
        // Already renewed (has subsequent SCHEDULED subscription) -> must be skipped!
        id: "sub_renewed_7",
        userId: "user_ren",
        status: "ACTIVE",
        variantType: "SINGLE",
        durationMonths: 3,
        startDate: new Date("2026-09-10T00:00:00.000Z"),
        endDate: new Date("2026-12-10T00:00:00.000Z"),
        carePlan: { name: "Shield Shine" },
        user: {
          id: "user_ren",
          name: "Renewed Member",
          email: "renewed@example.com",
          memberProfile: {
            memberId: "SECS1099RENE",
            salutation: "Mr",
            firstName: "RENEWED",
            lastName: "MEMBER",
            email: "renewed@example.com",
          },
          subscriptions: [
            { id: "sub_renewed_7", status: "ACTIVE", endDate: new Date("2026-12-10T00:00:00.000Z") },
            { id: "sub_renewed_next", status: "SCHEDULED", startDate: new Date("2026-12-11T00:00:00.000Z"), endDate: new Date("2027-03-11T00:00:00.000Z") },
          ],
          renewalRequests: [],
        },
      },
      {
        // Cancelled membership -> ineligible!
        id: "sub_cancelled_7",
        userId: "user_can",
        status: "CANCELLED",
        variantType: "SINGLE",
        durationMonths: 3,
        startDate: new Date("2026-09-10T00:00:00.000Z"),
        endDate: new Date("2026-12-10T00:00:00.000Z"),
        carePlan: { name: "Shield Shine" },
        user: {
          id: "user_can",
          name: "Cancelled Member",
          email: "cancelled@example.com",
          memberProfile: { salutation: "Mr", firstName: "CANCELLED", lastName: "USER" },
          subscriptions: [],
          renewalRequests: [],
        },
      },
      {
        // 8 days remaining -> NOT triggered today
        id: "sub_8days",
        userId: "user_8",
        status: "ACTIVE",
        variantType: "SINGLE",
        durationMonths: 3,
        startDate: new Date("2026-09-11T00:00:00.000Z"),
        endDate: new Date("2026-12-11T00:00:00.000Z"),
        carePlan: { name: "Shield Shine" },
        user: {
          id: "user_8",
          name: "Eight Days",
          email: "eight@example.com",
          memberProfile: { salutation: "Mr", firstName: "EIGHT", lastName: "DAYS" },
          subscriptions: [],
          renewalRequests: [],
        },
      },
    ],
  });

  // First daily cron run
  const run1 = await runDailyRenewalReminderJob({
    now: fixedNow,
    dbClient: dbMock,
    emailSender: mockEmailSender,
  });

  assert.strictEqual(run1.matchedSevenDayCount, 3, "Only non-renewed active 7-day subs should match (sub_exact_7, sub_partial_fail_7, sub_missing_email_7)");
  assert.strictEqual(run1.sentCount, 3, "2 emails for sub_exact_7 (member+sponsor) + 1 email for sub_partial_fail_7 (member only)");
  assert.strictEqual(run1.failedCount, 1, "Broken sponsor email must be isolated as FAILED");
  assert.strictEqual(run1.missingEmailCount, 2, "Missing member + missing sponsor emails logged as SKIPPED_MISSING_EMAIL");

  // Verify email content + exact subject
  assert.strictEqual(
    sentEmails[0].subject,
    "Sunshine Eldercare — Your Membership Expires in 7 Days"
  );
  assert.ok(sentEmails.some((e) => e.to === "ketaki.member@example.com"));
  assert.ok(sentEmails.some((e) => e.to === "tathagata.sponsor@example.com"));
  assert.ok(sentEmails[0].text.includes("Only 7 days remain"));
  assert.ok(sentEmails[0].text.includes("10 Dec 2026"));

  // Second daily cron run -> strict idempotency! Zero new emails!
  const beforeCount = sentEmails.length;
  const run2 = await runDailyRenewalReminderJob({
    now: fixedNow,
    dbClient: dbMock,
    emailSender: mockEmailSender,
  });
  assert.strictEqual(sentEmails.length, beforeCount, "Repeated cron run must NOT send duplicate automatic emails");
  assert.strictEqual(run2.duplicateSkippedCount, 3);

  // Manual reminder AFTER automatic reminder was already sent -> MUST succeed!
  const manualRes = await sendRenewalReminderForSubscription({
    subscriptionId: "sub_exact_7",
    triggerType: "MANUAL",
    triggeredById: "admin_1",
    now: fixedNow,
    dbClient: dbMock,
    emailSender: mockEmailSender,
  });
  assert.strictEqual(manualRes.skippedDuplicate, false);
  assert.strictEqual(manualRes.memberResult.status, "SENT");
  assert.strictEqual(manualRes.sponsorResult.status, "SENT");
  assert.strictEqual(sentEmails.length, beforeCount + 2, "Manual reminder sends fresh emails to member and sponsor even after auto reminder");
  console.log("  ✓ PASS: Automated 7-day emails, missing-email handling, partial failure isolation, idempotency, & repeatable manual reminders verified.");

  // 13. Pending RenewalRequest must NEVER classify membership as Renewed!
  console.log("\n--- 3. Testing Submitted RenewalRequest vs Completed Renewal Status Classification ---");
  const submittedState = evaluateMemberRenewalState({
    primarySub: { id: "s1", status: "ACTIVE", startDate: new Date("2026-09-10T00:00:00Z"), endDate: new Date("2026-12-10T00:00:00Z") },
    allSubs: [{ id: "s1", status: "ACTIVE", endDate: new Date("2026-12-10T00:00:00Z") }],
    renewalRequests: [{ id: "req1", currentSubscriptionId: "s1", status: "SUBMITTED", createdAt: new Date("2026-12-01T00:00:00Z") }],
    reminderLogs: [],
    todayKey,
  });
  assert.strictEqual(submittedState.renewalStatus, "RENEWAL_REQUESTED", "SUBMITTED request must classify as RENEWAL_REQUESTED, never RENEWED");

  const approvedUnpaidState = evaluateMemberRenewalState({
    primarySub: { id: "s1", status: "ACTIVE", startDate: new Date("2026-09-10T00:00:00Z"), endDate: new Date("2026-12-10T00:00:00Z") },
    allSubs: [{ id: "s1", status: "ACTIVE", endDate: new Date("2026-12-10T00:00:00Z") }],
    renewalRequests: [{ id: "req1", currentSubscriptionId: "s1", status: "APPROVED", createdAt: new Date("2026-12-01T00:00:00Z") }],
    reminderLogs: [],
    todayKey,
  });
  assert.strictEqual(approvedUnpaidState.renewalStatus, "RENEWAL_REQUESTED", "APPROVED (unpaid) request must NOT classify as RENEWED");

  const completedState = evaluateMemberRenewalState({
    primarySub: { id: "s1", status: "ACTIVE", startDate: new Date("2026-09-10T00:00:00Z"), endDate: new Date("2026-12-10T00:00:00Z") },
    allSubs: [{ id: "s1", status: "ACTIVE", endDate: new Date("2026-12-10T00:00:00Z") }],
    renewalRequests: [{ id: "req1", currentSubscriptionId: "s1", status: "COMPLETED", createdAt: new Date("2026-12-01T00:00:00Z") }],
    reminderLogs: [],
    todayKey,
  });
  assert.strictEqual(completedState.renewalStatus, "RENEWED");
  console.log("  ✓ PASS: SUBMITTED/APPROVED renewal requests stay RENEWAL_REQUESTED; only COMPLETED/successor sub is RENEWED.");

  // 14. Cron Authentication Security Verification
  console.log("\n--- 4. Testing Scheduled Cron Endpoint Authentication ---");
  assert.strictEqual(verifyCronAuthorization(null, "super-secret-token-1234"), false);
  assert.strictEqual(verifyCronAuthorization("Bearer wrong-token-12345", "super-secret-token-1234"), false);
  assert.strictEqual(verifyCronAuthorization("Bearer short", "short"), false, "Short secret <16 chars must be rejected");
  assert.strictEqual(verifyCronAuthorization("Bearer super-secret-token-1234", "super-secret-token-1234"), true);

  const template7 = membershipExpiryReminderEmail({
    recipientName: "Mrs. Ketaki Mukherjee",
    memberName: "Mrs. Ketaki Mukherjee",
    planName: "Shield Shine (Couple)",
    membershipType: "Couple",
    expiryDate: "10 Dec 2026",
    daysRemaining: 7,
    renewUrl: "https://www.sunshineeldercare.in/dashboard/renew",
  });
  assert.strictEqual(template7.subject, "Sunshine Eldercare — Your Membership Expires in 7 Days");
  console.log("  ✓ PASS: Cron secret timing-safe check & reminder email subject verified.");

  // 15. Cross-Channel Enrollment Sync, 31->30 Day Boundary & No-Duplication Verification
  console.log("\n--- 5. Testing Enrollment Channel Sync, 31->30 Day Transition & Deduplication ---");
  const channelMockDb: any = {
    user: {
      findMany: async () => [
        // 1. Direct website-enrolled membership (only ACTIVE sub, no RenewalRequest)
        {
          id: "u_web",
          name: "Website Single Member",
          email: "web@example.com",
          status: "ACTIVE",
          memberProfile: {
            memberId: "SECS2001WEBX",
            salutation: "Dr",
            firstName: "Arundhati",
            lastName: "Sen",
            email: "web@example.com",
            sponsor: null,
          },
          subscriptions: [
            {
              id: "sub_web",
              status: "ACTIVE",
              variantType: "SINGLE",
              durationMonths: 3,
              startDate: new Date("2026-10-04T00:00:00.000Z"),
              endDate: new Date("2027-01-04T00:00:00.000Z"),
              createdAt: new Date("2026-10-04T00:00:00.000Z"),
              carePlan: { name: "Shield Shine" },
              renewalReminderLogs: [],
            },
          ],
          renewalRequests: [],
        },
        // 2. Admin-created member registration (initial PENDING + activated ACTIVE sub -> must NOT duplicate!)
        {
          id: "u_admin_reg",
          name: "Basudeb Kundu",
          email: "basudeb@example.com",
          status: "ACTIVE",
          memberProfile: {
            memberId: "SECD1002BADU",
            salutation: "Mr",
            firstName: "BASUDEB",
            lastName: "KUNDU",
            spouseSalutation: "Mrs",
            spouseFirstName: "ARCHANA",
            spouseLastName: "KUNDU",
            email: "basudeb@example.com",
            sponsor: { fullName: "Prantik", email: "basudeb@example.com" },
          },
          subscriptions: [
            {
              id: "sub_admin_active",
              status: "ACTIVE",
              variantType: "COUPLE",
              durationMonths: 3,
              startDate: new Date("2026-10-04T00:00:00.000Z"),
              endDate: new Date("2027-01-04T00:00:00.000Z"),
              createdAt: new Date("2026-11-17T04:45:21.909Z"),
              carePlan: { name: "Shield Shine" },
              renewalReminderLogs: [],
            },
            {
              id: "sub_admin_draft",
              status: "PENDING",
              variantType: "COUPLE",
              durationMonths: 3,
              startDate: new Date("2026-10-04T00:00:00.000Z"),
              endDate: new Date("2027-01-04T00:00:00.000Z"),
              createdAt: new Date("2026-11-17T04:43:33.922Z"),
              carePlan: null,
              renewalReminderLogs: [],
            },
          ],
          renewalRequests: [],
        },
        // 3. Admin-created / approved pending enrollment (PENDING with valid start/end dates & no ACTIVE row yet)
        {
          id: "u_admin_pending",
          name: "Approved Applicant",
          email: "approved-pending@example.com",
          status: "ACTIVE",
          memberProfile: {
            memberId: "SECS2003APPR",
            salutation: "Mrs",
            firstName: "Sukla",
            lastName: "Das",
            email: "approved-pending@example.com",
            sponsor: null,
          },
          subscriptions: [
            {
              id: "sub_pending_only",
              status: "PENDING",
              variantType: "SINGLE",
              durationMonths: 3,
              startDate: new Date("2026-09-05T00:00:00.000Z"),
              endDate: new Date("2026-12-05T00:00:00.000Z"),
              createdAt: new Date("2026-11-25T00:00:00.000Z"),
              carePlan: { name: "Life Line Care" },
              renewalReminderLogs: [],
            },
          ],
          renewalRequests: [],
        },
      ],
    },
    renewalRequest: {
      findMany: async () => [],
    },
  };

  // On Dec 4, 2026: 2027-01-04 is 31 days away; 2026-12-05 is 1 day away!
  const dec4 = new Date("2026-12-04T07:00:00.000Z"); // 12:30 IST
  const dashDec4 = await getRenewalManagementDashboardData({ now: dec4, dbClient: channelMockDb });
  assert.strictEqual(dashDec4.rows.length, 3, "All 3 channels must appear cleanly without duplicating multi-sub member");
  const basudebDec4 = dashDec4.rows.find((r) => r.memberId === "SECD1002BADU")!;
  assert.strictEqual(basudebDec4.daysRemaining, 31);
  assert.strictEqual(basudebDec4.spouseName, "Mrs. ARCHANA KUNDU");
  assert.strictEqual(basudebDec4.membershipType, "Couple");
  assert.strictEqual(
    filterRenewalRows(dashDec4.rows, "EXPIRING_30").some((r) => r.memberId === "SECD1002BADU"),
    false,
    "On Dec 4 (31 days remaining), Jan 4 membership must NOT appear in 30-day filter"
  );
  assert.strictEqual(
    filterRenewalRows(dashDec4.rows, "ALL").some((r) => r.memberId === "SECD1002BADU"),
    true,
    "On Dec 4, Jan 4 membership MUST appear in All Memberships view"
  );
  assert.strictEqual(
    filterRenewalRows(dashDec4.rows, "EXPIRING_7").some((r) => r.memberId === "SECS2003APPR"),
    true,
    "Admin-approved/created enrollment expiring Dec 5 (1 day remaining) must appear in 7-day filter"
  );

  // On Dec 5, 2026: 2027-01-04 is 30 days remaining; 2026-12-05 is 0 days remaining!
  const dec5 = new Date("2026-12-05T07:00:00.000Z");
  const dashDec5 = await getRenewalManagementDashboardData({ now: dec5, dbClient: channelMockDb });
  const basudebDec5 = dashDec5.rows.find((r) => r.memberId === "SECD1002BADU")!;
  assert.strictEqual(basudebDec5.daysRemaining, 30);
  assert.strictEqual(
    filterRenewalRows(dashDec5.rows, "EXPIRING_30").some((r) => r.memberId === "SECD1002BADU"),
    true,
    "On Dec 5 (30 days remaining), Jan 4 membership MUST appear in 30-day filter"
  );
  assert.strictEqual(
    dashDec5.rows.find((r) => r.memberId === "SECS2003APPR")?.daysRemaining,
    0,
    "Membership ending on today's IST date reports 0 daysRemaining (expires today)"
  );
  console.log("  ✓ PASS: Public/Admin/Approved channels synced without duplicates; Dec 4 (31d) -> Dec 5 (30d) exact transition verified.");

  // 16. Live DB read-only query smoke check & Members consistency check (when DATABASE_URL is available)
  if (process.env.DATABASE_URL) {
    console.log("\n--- 6. Live PostgreSQL Dashboard Data & Members Consistency Check (Read-Only) ---");
    const liveData = await getRenewalManagementDashboardData();
    assert.ok(Array.isArray(liveData.rows) && liveData.rows.length > 0, "Should return existing members from production DB");
    assert.strictEqual(
      liveData.summary.totalMembershipsCount,
      liveData.rows.filter((r) => !["CANCELLED", "SUSPENDED"].includes(r.subscriptionStatus)).length
    );
    assert.ok(liveData.rows.every((r) => r.memberName && (r.membershipType === "Single" || r.membershipType === "Couple")));

    // Verify Basudeb Kundu exact live record dates (04 Oct 2026 -> 04 Jan 2027)
    const basudebLive = liveData.rows.find((r) => r.memberId === "SECD1002BADU");
    assert.ok(basudebLive, "SECD1002BADU must be loaded in live Renewal dashboard");
    assert.strictEqual(basudebLive!.serviceStartDate, "2026-10-04");
    assert.strictEqual(basudebLive!.membershipEndDate, "2027-01-04");
    assert.strictEqual(basudebLive!.spouseName, "Mrs. ARCHANA KUNDU");
    assert.strictEqual(basudebLive!.membershipType, "Couple");
    console.log(
      `  ✓ PASS: Loaded ${liveData.rows.length} member renewals & ${liveData.submittedRequests.length} applications; SECD1002BADU dates verified (${basudebLive!.serviceStartDate} -> ${basudebLive!.membershipEndDate}, daysRemaining=${basudebLive!.daysRemaining}).`
    );
  }

  console.log("\n================================================================");
  console.log("ALL RENEWAL MANAGEMENT & REMINDER TESTS PASSED!");
  console.log("================================================================");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
