import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { submitOutOfStationRequestCore } from "@/lib/services/out-of-station";
import {
  fetchMemberDashboardVisitsCore,
  submitVisitAccountabilityCore,
} from "@/lib/services/staff-reviews";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");
}

async function runTests() {
  console.log("================================================================");
  console.log("Sunshine Eldercare — Member App SOS, UI, Review & EmergencyOS Tests");
  console.log("================================================================\n");

  // 1. SOS fast dispatch, zero GPS blocking, 4s timeout & fail-safe fallback
  {
    const sosMgr = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/data/repository/SosOutboxManager.kt"
    );
    const apiClient = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/data/api/ApiClient.kt"
    );
    const sosButton = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/components/CircularSosButton.kt"
    );
    const sosRoute = readRepoFile("app/api/emergency/sos/route.ts");
    const emergencyService = readRepoFile("lib/services/emergency/index.ts");

    assert.match(sosMgr, /SOS_HTTP_TIMEOUT_MS\s*=\s*4000L/);
    assert.match(sosMgr, /SOS_MAX_FAST_RETRIES\s*=\s*2/);
    assert.match(sosMgr, /getInstantCachedLocation/);
    assert.match(sosMgr, /finally\s*\{/);
    assert.match(sosMgr, /reconcileWithServerIncident[\s\S]*_currentSos\.value\s*=\s*null/);
    assert.match(apiClient, /connectTimeout\(4,\s*TimeUnit\.SECONDS\)/);
    assert.match(apiClient, /callTimeout\(4,\s*TimeUnit\.SECONDS\)/);
    assert.match(sosButton, /delay\(9500L\)/);
    assert.match(sosButton, /abortStalledSendingIfNeeded/);
    assert.match(sosButton, /Call Helpline/);
    assert.match(sosRoute, /includeSubscription:\s*false/);
    const afterP2002Catch = emergencyService.slice(emergencyService.indexOf("P2002"));
    assert.equal(
      afterP2002Catch.includes("tx.emergencyIncident.findUnique"),
      false,
      "Must never query aborted tx client on P2002 retry"
    );
    assert.match(emergencyService, /catch\s*\(err:\s*any\)\s*\{[\s\S]*?db\.emergencyIncident\.findUnique/);
    console.log("PASS: 1. SOS 4s timeout, zero GPS blocking, try/finally resolution & fast idempotent API verified");
  }

  // 2. Member ID privacy fix, non-clipped buttons & Dashboard SOS/Operator order
  {
    const loginScreen = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/screens/login/LoginScreen.kt"
    );
    const activationScreen = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/screens/activation/MemberActivationScreen.kt"
    );
    const activeCard = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/components/ActiveEmergencyStatusCard.kt"
    );
    const dashboardScreen = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/screens/dashboard/DashboardScreen.kt"
    );

    assert.equal(loginScreen.includes("SECD1001PRTY"), false);
    assert.equal(activationScreen.includes("SECD1001PRTY"), false);
    assert.match(loginScreen, /SECD1000TAAM/);
    assert.match(loginScreen, /heightIn\(min = 50\.dp\)/);
    assert.match(activeCard, /heightIn\(min = 54\.dp\)/);
    assert.match(activeCard, /DISPLAY_HELPLINE/);

    const sosIdx = dashboardScreen.indexOf("CircularSosButton()");
    const activeCardIdx = dashboardScreen.indexOf("ActiveEmergencyStatusCard()");
    assert.ok(sosIdx !== -1 && activeCardIdx !== -1 && sosIdx < activeCardIdx, "CircularSosButton must appear BEFORE ActiveEmergencyStatusCard");
    console.log("PASS: 2. Privacy placeholder, unclipped buttons & Home SOS/Operator ordering verified");
  }

  // 3. Streamlined 4-tab BottomNavBar + synced /api/member/feedback endpoint
  {
    const bottomNav = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/components/BottomNavBar.kt"
    );
    const feedbackApi = readRepoFile("app/api/member/feedback/route.ts");

    const order = ["BottomTab.Home", "BottomTab.Care", "BottomTab.Docs", "BottomTab.Profile"];
    let lastPos = -1;
    for (const tab of order) {
      const idx = bottomNav.indexOf(tab, bottomNav.indexOf("val BOTTOM_TABS"));
      assert.ok(idx > lastPos, `Expected ${tab} in sequence`);
      lastPos = idx;
    }
    assert.equal(bottomNav.includes("BottomTab.Review"), false, "Review removed from bottom nav in v1.0.8");

    assert.match(feedbackApi, /db\.feedback\.create/);
    assert.match(feedbackApi, /db\.feedback\.findMany/);
    assert.match(feedbackApi, /revalidatePath\("\/admin\/feedback"\)/);

    const reviewScreen = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/screens/review/ReviewScreen.kt"
    );
    const reviewVm = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/screens/review/ReviewViewModel.kt"
    );
    assert.equal(reviewScreen.includes("Review Category"), false);
    assert.equal(reviewScreen.includes("REVIEW_CATEGORIES"), false);
    assert.match(reviewVm, /DEFAULT_REVIEW_CATEGORY\s*=\s*"GENERAL"/);
    console.log("PASS: 3. Streamlined 4-tab bottom nav, Review screen & /admin/feedback sync verified");
  }

  // 4. Out of Station optional note, return >= departure validation & Member App Care link
  {
    const oosApi = readRepoFile("app/api/member/out-of-station/route.ts");
    const careScreen = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/screens/care/CareScreen.kt"
    );
    const oosScreen = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/screens/outofstation/OutOfStationScreen.kt"
    );

    assert.match(oosApi, /getAuthenticatedMember/);
    assert.match(oosApi, /revalidatePath\("\/admin\/out-of-station"\)/);
    assert.match(careScreen, /Apply for Out of Station/);
    assert.match(oosScreen, /Additional Note \(Optional\)/);
    assert.equal(oosScreen.includes("Reason *"), false);

    // Mock DB verification for optional blank/omitted note + returnDate < departureDate rejection
    const createdRecords: any[] = [];
    const mockDb = {
      $transaction: async (cb: any) =>
        cb({
          user: {
            findUnique: async () => ({
              id: "user_1",
              status: "ACTIVE",
              name: "Test Member",
              memberProfile: { id: "mp_1", memberId: "SECD1000TAAM" },
              subscriptions: [{ id: "sub_1", status: "ACTIVE", startDate: new Date("2026-01-01"), endDate: new Date("2027-01-01") }],
            }),
          },
          outOfStationRequest: {
            findMany: async () => [],
            create: async ({ data }: any) => {
              const row = { id: "oos_mock_1", ...data };
              createdRecords.push(row);
              return row;
            },
          },
          outOfStationHistory: { create: async () => ({}) },
          auditLog: { create: async () => ({}) },
        }),
    };

    const invalidDateRes = await submitOutOfStationRequestCore(
      { userId: "user_1", departureDate: "2027-02-15", returnDate: "2027-02-10", memberRemarks: null },
      "user_1",
      { dbClient: mockDb, skipNotifications: true }
    );
    assert.equal(invalidDateRes.success, false, "Return date earlier than departure must be rejected");

    const omittedNoteRes = await submitOutOfStationRequestCore(
      { userId: "user_1", departureDate: "2027-02-10", returnDate: "2027-02-14", pickupOrDestination: null, memberRemarks: "   " },
      "user_1",
      { dbClient: mockDb, skipNotifications: true }
    );
    assert.equal(omittedNoteRes.success, true, `Expected blank/omitted note to succeed, got ${omittedNoteRes.error}`);
    assert.equal(createdRecords[0].memberRemarks, null);
    assert.equal(createdRecords[0].pickupOrDestination, null);
    assert.equal(createdRecords[0].status, "PENDING_APPROVAL");
    console.log("PASS: 4. Out of Station API optional note, date guard & Admin approval sync verified");
  }

  // 5. EmergencyOS <= 5s auto-polling & immediate buzzer reliability
  {
    const emergencyClient = readRepoFile("components/emergency/EmergencyDashboardClient.tsx");
    const emergencyAudio = readRepoFile("components/emergency/EmergencyAudioAlert.tsx");

    const pollMatch = emergencyClient.match(/EMERGENCYOS_POLL_INTERVAL_MS\s*=\s*(\d+)/);
    assert.ok(pollMatch, "Must define EMERGENCYOS_POLL_INTERVAL_MS");
    const intervalMs = Number(pollMatch[1]);
    assert.ok(intervalMs > 0 && intervalMs <= 5000, `Polling interval ${intervalMs}ms must be <= 5000ms`);
    assert.match(emergencyClient, /finally\s*\{[\s\S]*setTimeout\(poll,\s*EMERGENCYOS_POLL_INTERVAL_MS\)/);
    assert.match(emergencyAudio, /playAmbulanceCycle/);
    assert.match(emergencyAudio, /onstatechange/);
    console.log(`PASS: 5. EmergencyOS polling (${intervalMs}ms <= 5000ms) & audio buzzer triggers verified`);
  }

  // 6. v1.0.8 Home declutter, exact 8-item Drawer, Active Add-Ons & Staff Reviews / Visit Cashflow
  {
    const dashboardScreen = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/screens/dashboard/DashboardScreen.kt"
    );
    assert.equal(dashboardScreen.includes("ActiveMembershipCard"), false, "ActiveMembershipCard moved off Home");
    assert.equal(dashboardScreen.includes("RaiseIssueSection"), false, "RaiseIssueSection moved off Home");

    const drawerFile = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/components/MemberDrawer.kt"
    );
    const expectedDrawerLabels = [
      'label = "Home & Events"',
      'label = "Care & Services"',
      'label = "Membership & Renewal"',
      'label = "Apply for Out of Station"',
      'label = "Receipt Download"',
      'label = "Raise Issue or Complaint"',
      'label = "Review"',
      'label = "Member Profile"',
    ];
    let drawerPos = -1;
    for (const label of expectedDrawerLabels) {
      const idx = drawerFile.indexOf(label);
      assert.ok(idx > drawerPos, `Expected drawer label ${label} in exact order`);
      drawerPos = idx;
    }

    const dashboardRoute = readRepoFile("app/api/member/dashboard/route.ts");
    assert.match(dashboardRoute, /durationMonths:\s*a\.durationMonths\s*\?\?\s*null/);
    assert.match(dashboardRoute, /serviceStartDate:\s*a\.serviceStartDate/);

    // Verify fetchMemberDashboardVisitsCore keeps future visits even with 10+ completed visits
    let findManyCalls = 0;
    const mockDbForVisits: any = {
      careVisit: {
        findMany: async (args: any) => {
          findManyCalls += 1;
          if (args.where.status.in.includes("SCHEDULED")) {
            return [{ id: "visit_future_1", status: "SCHEDULED", scheduledStart: new Date("2027-01-05T10:00:00Z") }];
          }
          return Array.from({ length: 10 }, (_, idx) => ({
            id: `visit_past_${idx}`,
            status: "COMPLETED",
            scheduledStart: new Date(`2026-12-${10 + idx}T10:00:00Z`),
          }));
        },
      },
    };
    const combinedVisits = await fetchMemberDashboardVisitsCore("user_test_1", mockDbForVisits);
    assert.equal(findManyCalls, 2);
    assert.equal(combinedVisits[0].id, "visit_future_1");
    assert.equal(combinedVisits.length, 11);

    // Verify submitVisitAccountabilityCore rejects negative cash & updates CareVisit WITHOUT touching db.feedback
    const badCashRes = await submitVisitAccountabilityCore(
      {
        visitId: "visit_past_1",
        memberUserId: "user_test_1",
        memberWorkSummary: "Delivered medicines",
        cashGivenToStaff: -10,
        cashReturnedByStaff: 0,
        staffRating: 5,
      },
      {}
    );
    assert.equal(badCashRes.success, false);
    assert.equal(badCashRes.statusCode, 400);

    let careVisitUpdated = false;
    let auditCreated = false;
    let feedbackTouched = false;
    const mockDbAccountability: any = {
      careVisit: {
        findFirst: async () => ({
          id: "visit_past_1",
          status: "COMPLETED",
          scheduledStart: new Date("2026-12-20T05:30:00Z"),
          scheduledEnd: new Date("2026-12-20T07:30:00Z"),
          workDescription: "Routine Visit",
          operationalNotes: null,
          assignedEmp: {
            id: "emp_1",
            employeeId: "SE-101",
            firstName: "Asha",
            lastName: "Devi",
            designation: "Care Aide",
            contactNumber: "9876543210",
          },
          assignments: [],
          addOnScheduleSlot: null,
        }),
        update: async (args: any) => {
          careVisitUpdated = true;
          return {
            id: "visit_past_1",
            status: "COMPLETED",
            scheduledStart: new Date("2026-12-20T05:30:00Z"),
            scheduledEnd: new Date("2026-12-20T07:30:00Z"),
            workDescription: "Routine Visit",
            operationalNotes: null,
            assignedEmp: null,
            assignments: [],
            addOnScheduleSlot: null,
            ...args.data,
          };
        },
      },
      auditLog: {
        create: async () => {
          auditCreated = true;
          return { id: "audit_1" };
        },
      },
      feedback: {
        create: async () => {
          feedbackTouched = true;
          throw new Error("feedback table must NEVER be touched by staff review submission");
        },
      },
    };

    const acctRes = await submitVisitAccountabilityCore(
      {
        visitId: "visit_past_1",
        memberUserId: "user_test_1",
        memberWorkSummary: "Purchased medicines & escorted for blood test",
        cashGivenToStaff: 1200,
        cashReturnedByStaff: 250,
        memberCashNote: "Paid ₹950 pharmacy receipt",
        staffRating: 5,
        staffReviewText: "Very attentive",
      },
      mockDbAccountability
    );
    assert.equal(acctRes.success, true);
    assert.equal(careVisitUpdated, true);
    assert.equal(auditCreated, true);
    assert.equal(feedbackTouched, false);
    assert.equal(acctRes.visit.cashGivenToStaff, 1200);
    assert.equal(acctRes.visit.cashReturnedByStaff, 250);
    assert.equal(acctRes.visit.staffRating, 5);
    console.log("PASS: 6. v1.0.8 UX, 8-item drawer, Active Add-Ons & Staff Reviews separation verified");
  }

  console.log("\nALL MEMBER SOS, REVIEW, OUT-OF-STATION & EMERGENCYOS TESTS PASSED!");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
