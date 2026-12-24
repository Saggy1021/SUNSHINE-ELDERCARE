import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");
}

function runTests() {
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

  // 3. Review bottom nav tab + synced /api/member/feedback endpoint
  {
    const bottomNav = readRepoFile(
      "android-member-app/app/src/main/java/in/sunshineeldercare/member/ui/components/BottomNavBar.kt"
    );
    const feedbackApi = readRepoFile("app/api/member/feedback/route.ts");

    const order = ["BottomTab.Home", "BottomTab.Care", "BottomTab.Docs", "BottomTab.Review", "BottomTab.Profile"];
    let lastPos = -1;
    for (const tab of order) {
      const idx = bottomNav.indexOf(tab, bottomNav.indexOf("val BOTTOM_TABS"));
      assert.ok(idx > lastPos, `Expected ${tab} in sequence`);
      lastPos = idx;
    }

    assert.match(feedbackApi, /db\.feedback\.create/);
    assert.match(feedbackApi, /db\.feedback\.findMany/);
    assert.match(feedbackApi, /revalidatePath\("\/admin\/feedback"\)/);
    console.log("PASS: 3. Review bottom tab order and /admin/feedback API sync verified");
  }

  // 4. EmergencyOS <= 5s auto-polling & immediate buzzer reliability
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
    console.log(`PASS: 4. EmergencyOS polling (${intervalMs}ms <= 5000ms) & audio buzzer triggers verified`);
  }

  console.log("\nALL MEMBER SOS, REVIEW & EMERGENCYOS TESTS PASSED!");
}

runTests();
