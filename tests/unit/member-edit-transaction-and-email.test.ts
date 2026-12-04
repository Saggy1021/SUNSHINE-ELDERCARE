import assert from 'node:assert';
import { adminUpdateMemberCore } from '../../app/actions/admin';
import { setSchedulerDb } from '../../lib/services/recurring-scheduler';
import {
  evaluateMemberRenewalState,
  sendRenewalReminderForSubscription,
} from '../../lib/services/renewal-management';
import { parseCalendarDateKey } from '../../lib/utils/calendar-date';

async function runTests() {
  console.log('================================================================');
  console.log('Sunshine Eldercare — Member Edit Tx, Email & Integrity Tests');
  console.log('================================================================\n');

  // Stateful mock DB supporting rollback snapshots & concurrency tracking
  let state = {
    user: {
      id: 'usr_test_edit_01',
      name: 'Mr Subrata Sen',
      email: 'old.subrata@example.com',
      emailVerified: new Date('2026-01-10T00:00:00.000Z'),
      role: 'MEMBER',
      status: 'ACTIVE',
      sessionVersion: 2,
      createdAt: new Date('2026-01-10T00:00:00.000Z'),
    },
    otherUser: {
      id: 'usr_other_02',
      email: 'taken.account@example.com',
    },
    profile: {
      id: 'prof_test_edit_01',
      userId: 'usr_test_edit_01',
      memberId: 'SECD1099SUSE',
      salutation: 'Mr',
      firstName: 'Subrata',
      lastName: 'Sen',
      email: 'old.subrata@example.com',
      mobileNumber: '9830011223',
      alternateNumber: '9830044556',
      serviceAddress: '12 Ballygunge Circular Road, Kolkata 700019',
      nearestLandmark: 'Ballygunge Phari',
      dateOfBirth: new Date('1949-05-12T00:00:00.000Z'),
      gender: 'Male',
      bloodGroup: 'O+',
      idProofType: 'Aadhaar',
      idProofNumber: '112233445566',
      medicalConditions: 'Type 2 Diabetes',
      enrollmentDate: new Date('2026-01-15T00:00:00.000Z'),
      dateOfEnrollment: new Date('2026-01-15T00:00:00.000Z'),
      spouseSalutation: 'Mrs',
      spouseFirstName: 'Ananya',
      spouseLastName: 'Sen',
      spouseMobileNumber: '9830077889',
      spouseDateOfBirth: new Date('1953-09-20T00:00:00.000Z'),
      spouseGender: 'Female',
      spouseIdProofType: 'Voter ID',
      spouseIdProofNumber: 'WBV998877',
      preferredVisitDay: 'Monday',
      preferredVisitTime: '10:00 AM',
      preferredVisitFrequency: 'WEEKLY',
      preferredVisitFortnightlyPattern: null as string | null,
    },
    subscription: {
      id: 'sub_test_01',
      userId: 'usr_test_edit_01',
      carePlanId: 'shield-shine',
      durationMonths: 6,
      variantType: 'COUPLE',
      status: 'ACTIVE',
      startDate: new Date('2026-06-01T00:00:00.000Z'),
      endDate: new Date('2026-12-12T00:00:00.000Z'),
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
      carePlan: { id: 'shield-shine', name: 'Shield & Shine', slug: 'shield-shine' },
    },
    emergencyContact: {
      id: 'emg_test_01',
      userId: 'usr_test_edit_01',
      fullName: 'Rohan Sen',
      relationship: 'Son',
      phone: '9831122334',
      alternatePhone: '9831199887',
      email: 'rohan.emergency@example.com',
    },
    sponsor: {
      id: 'spn_test_01',
      memberProfileId: 'prof_test_edit_01',
      salutation: 'Mr',
      firstName: 'Rohan',
      lastName: 'Sen',
      fullName: 'Mr Rohan Sen',
      relationship: 'Son',
      mobileNumber: '9831122334',
      alternateNumber: null as string | null,
      email: 'rohan.sponsor@example.com',
    },
    insuranceDetails: {
      id: 'ins_test_01',
      memberProfileId: 'prof_test_edit_01',
      providerName: 'Star Health',
      policyNumber: 'POL-556677',
      coverageAmount: '500000',
    },
    medicalAuth: {
      id: 'med_test_01',
      memberProfileId: 'prof_test_edit_01',
      hospitalForSos: 'AMRI Salt Lake',
      shiftAuthorization: true,
    },
    verificationTokens: [
      { id: 'vt_1', identifier: 'verify_old.subrata@example.com', token: 'hash1' },
      { id: 'vt_2', identifier: 'login_old.subrata@example.com', token: 'hash2' },
      { id: 'vt_3', identifier: 'reset_old.subrata@example.com', token: 'hash3' },
      { id: 'vt_4', identifier: 'verify_taken.account@example.com', token: 'hash_other' },
    ],
    sessions: [
      { id: 'sess_1', userId: 'usr_test_edit_01' },
      { id: 'sess_other', userId: 'usr_other_02' },
    ],
    auditLogs: [] as any[],
    historicalInvoices: [{ id: 'inv_hist_1', customerEmail: 'old.subrata@example.com', invoiceNumber: 'INV/2026/099' }],
    historicalReceipts: [{ id: 'rec_hist_1', customerEmail: 'old.subrata@example.com', receiptNumber: 'REC/2026/099' }],
    reminderLogs: [] as any[],
  };

  let insideOuterTx = false;
  let schedulerCalledWhileInsideTx = false;
  let schedulerCalledCount = 0;
  let simulateEmgError = false;
  let simulateSchedulerThrow = false;
  let sponsorUpsertCount = 0;
  let emgUpsertCount = 0;

  const createTransactionalMockDb = () => {
    const dbMock: any = {
      $transaction: async (callback: any, _opts?: any) => {
        const snapshot = structuredClone(state);
        insideOuterTx = true;
        try {
          const tx = {
            user: {
              findUnique: async ({ where }: any) => {
                if (where.id === state.user.id) {
                  return {
                    ...state.user,
                    memberProfile: state.profile
                      ? {
                          ...state.profile,
                          sponsor: state.sponsor ? { ...state.sponsor } : null,
                          insuranceDetails: state.insuranceDetails ? { ...state.insuranceDetails } : null,
                          medicalAuth: state.medicalAuth ? { ...state.medicalAuth } : null,
                        }
                      : null,
                    subscriptions: state.subscription ? [{ ...state.subscription }] : [],
                    emergencyContact: state.emergencyContact ? { ...state.emergencyContact } : null,
                  };
                }
                if (where.email) {
                  if (where.email === state.user.email) return { id: state.user.id };
                  if (where.email === state.otherUser.email) return { id: state.otherUser.id };
                }
                return null;
              },
              update: async ({ where, data }: any) => {
                assert.strictEqual(where.id, state.user.id);
                state.user = { ...state.user, ...data };
                return state.user;
              },
            },
            memberProfile: {
              update: async ({ where, data }: any) => {
                assert.strictEqual(where.id, state.profile.id);
                assert.strictEqual(data.memberId, undefined, 'memberId must never be mutated');
                state.profile = { ...state.profile, ...data };
                return state.profile;
              },
              create: async ({ data }: any) => {
                state.profile = { id: 'prof_created', ...data };
                return state.profile;
              },
            },
            subscription: {
              update: async ({ where, data }: any) => {
                assert.strictEqual(where.id, state.subscription.id);
                state.subscription = { ...state.subscription, ...data };
                return state.subscription;
              },
            },
            emergencyContact: {
              upsert: async ({ update }: any) => {
                emgUpsertCount += 1;
                if (simulateEmgError) {
                  throw new Error('Simulated emergencyContact write failure');
                }
                state.emergencyContact = { ...state.emergencyContact, ...update };
                return state.emergencyContact;
              },
            },
            sponsor: {
              upsert: async ({ update }: any) => {
                sponsorUpsertCount += 1;
                state.sponsor = { ...state.sponsor, ...update };
                return state.sponsor;
              },
            },
            insuranceDetails: {
              upsert: async ({ update }: any) => {
                state.insuranceDetails = { ...state.insuranceDetails, ...update };
                return state.insuranceDetails;
              },
            },
            medicalAuthorization: {
              upsert: async ({ update }: any) => {
                state.medicalAuth = { ...state.medicalAuth, ...update };
                return state.medicalAuth;
              },
            },
            verificationToken: {
              deleteMany: async ({ where }: any) => {
                const ids = where?.identifier?.in || [];
                state.verificationTokens = state.verificationTokens.filter((t) => !ids.includes(t.identifier));
                return { count: ids.length };
              },
            },
            session: {
              deleteMany: async ({ where }: any) => {
                state.sessions = state.sessions.filter((s) => s.userId !== where.userId);
                return { count: 1 };
              },
            },
            auditLog: {
              create: async ({ data }: any) => {
                state.auditLogs.push({ id: `audit_${state.auditLogs.length + 1}`, ...data });
                return state.auditLogs[state.auditLogs.length - 1];
              },
            },
          };
          return await callback(tx);
        } catch (err) {
          state = snapshot; // Full atomic rollback
          throw err;
        } finally {
          insideOuterTx = false;
        }
      },
    };
    return dbMock;
  };

  // Scheduler mock DB proving syncRecurringVisitsOnPreferenceChange executes OUTSIDE outer $transaction
  const schedulerMockDb: any = {
    memberProfile: {
      findUnique: async () => {
        schedulerCalledCount += 1;
        if (insideOuterTx) {
          schedulerCalledWhileInsideTx = true;
        }
        if (simulateSchedulerThrow) {
          throw new Error('Transient scheduler failure');
        }
        return null; // Returns gracefully without writing careVisits
      },
    },
  };

  setSchedulerDb(schedulerMockDb);

  try {
    // TEST 1: Complete member update + email replacement + recurring schedule params
    // Verifies scheduler runs AFTER $transaction closes, no 5000ms timeout/nesting
    console.log('Test 1: Atomic primary email replacement & non-nested transaction execution...');
    const db1 = createTransactionalMockDb();
    const res1 = await adminUpdateMemberCore(
      {
        userId: state.user.id,
        salutation: 'Dr',
        firstName: 'Subrata',
        lastName: 'Sen',
        email: '  New.Subrata@Gmail.COM ',
        mobileNumber: '9830011223',
        dateOfBirth: '1949-05-12',
        dateOfEnrollment: '2026-11-01',
        preferredVisitDay: 'Wednesday',
        preferredVisitTime: '11:30 AM',
        emergencyContactName: 'Rohan Sen',
        emergencyContactPhone: '9831122334',
        emergencyContactEmail: 'rohan.emergency@example.com',
      },
      'admin_001',
      db1,
      true
    );

    assert.strictEqual(res1.success, true, `Update must succeed, got: ${res1.error}`);
    assert.strictEqual(schedulerCalledCount, 1, 'Recurring scheduler sync must run once');
    assert.strictEqual(
      schedulerCalledWhileInsideTx,
      false,
      'CRITICAL: RecurringSchedulerService MUST NOT run inside outer database.$transaction!'
    );
    assert.strictEqual(state.user.email, 'new.subrata@gmail.com', 'User.email normalized & updated');
    assert.strictEqual(state.profile.email, 'new.subrata@gmail.com', 'MemberProfile.email updated identically');
    assert.strictEqual(state.user.emailVerified, null, 'emailVerified must be reset when primary email changes');
    assert.strictEqual(state.user.sessionVersion, 3, 'sessionVersion incremented on email replacement');
    assert.strictEqual(state.sessions.some((s) => s.userId === state.user.id), false, 'Old user sessions revoked');
    assert.strictEqual(state.sessions.some((s) => s.userId === state.otherUser.id), true, 'Other users sessions untouched');
    assert.strictEqual(
      state.verificationTokens.filter((t) => t.identifier.includes('old.subrata@example.com')).length,
      0,
      'Old email verify/login/reset tokens purged'
    );
    assert.strictEqual(
      state.verificationTokens.some((t) => t.identifier === 'verify_taken.account@example.com'),
      true,
      'Other users verification tokens untouched'
    );
    assert.strictEqual(state.sponsor.email, 'rohan.sponsor@example.com', 'Sponsor email preserved & isolated');
    assert.strictEqual(parseCalendarDateKey(state.profile.dateOfEnrollment), '2026-11-01', 'DOE calendar date preserved without shift');
    assert.strictEqual(state.profile.memberId, 'SECD1099SUSE', 'Member ID preserved');
    assert.strictEqual(state.profile.serviceAddress, '12 Ballygunge Circular Road, Kolkata 700019', 'Unspecified address preserved');
    assert.strictEqual(state.profile.bloodGroup, 'O+', 'Unspecified blood group preserved');
    const log1 = state.auditLogs[state.auditLogs.length - 1];
    assert.strictEqual(log1.metadata.emailChanged, true);
    assert.strictEqual(log1.metadata.previousEmail, 'old.subrata@example.com');
    assert.strictEqual(log1.metadata.newEmail, 'new.subrata@gmail.com');
    console.log('  ✓ Passed: Atomic update + email replacement + external scheduler + token/session invalidation');

    // TEST 2: Duplicate email & invalid email rejection
    console.log('Test 2: Duplicate email & invalid email format rejected cleanly...');
    const resDup = await adminUpdateMemberCore(
      {
        userId: state.user.id,
        firstName: 'Subrata',
        lastName: 'Sen',
        email: 'taken.account@example.com',
        mobileNumber: '9830011223',
      },
      'admin_001',
      db1,
      true
    );
    assert.strictEqual(resDup.success, false);
    assert.ok(resDup.error?.toLowerCase().includes('already in use'));
    assert.strictEqual(state.user.email, 'new.subrata@gmail.com', 'Email remains unchanged after duplicate rejection');

    const resInvalid = await adminUpdateMemberCore(
      {
        userId: state.user.id,
        firstName: 'Subrata',
        lastName: 'Sen',
        email: 'not-an-email',
        mobileNumber: '9830011223',
      },
      'admin_001',
      db1,
      true
    );
    assert.strictEqual(resInvalid.success, false);
    assert.ok(resInvalid.error?.toLowerCase().includes('valid'));
    console.log('  ✓ Passed: Invalid and duplicate emails cleanly rejected');

    // TEST 3: Rollback on emergencyContact failure
    console.log('Test 3: Transaction rollback preserves pre-failure user & profile state...');
    simulateEmgError = true;
    const resFail = await adminUpdateMemberCore(
      {
        userId: state.user.id,
        firstName: 'ShouldRollback',
        lastName: 'Sen',
        email: 'rollback.test@gmail.com',
        mobileNumber: '9830011223',
        emergencyContactName: 'Rohan Sen',
        emergencyContactPhone: '9999999999',
      },
      'admin_001',
      db1,
      true
    );
    simulateEmgError = false;
    assert.strictEqual(resFail.success, false);
    assert.strictEqual(state.user.email, 'new.subrata@gmail.com', 'User email rolled back on failure');
    assert.strictEqual(state.profile.firstName, 'Subrata', 'Profile rolled back on failure');
    console.log('  ✓ Passed: Atomic rollback verified');

    // TEST 4: Non-fatal scheduler failure does not fail member update
    console.log('Test 4: Transient scheduler failure does not abort committed member edit...');
    simulateSchedulerThrow = true;
    const resSchedWarn = await adminUpdateMemberCore(
      {
        userId: state.user.id,
        firstName: 'Subrata',
        lastName: 'Sen',
        email: 'new.subrata@gmail.com',
        mobileNumber: '9830011223',
        preferredVisitDay: 'Thursday',
        preferredVisitTime: '4:00 PM',
      },
      'admin_001',
      db1,
      true
    );
    simulateSchedulerThrow = false;
    assert.strictEqual(resSchedWarn.success, true);
    assert.ok(resSchedWarn.scheduleSyncWarning, 'Non-fatal scheduler warning returned');
    assert.strictEqual(state.profile.preferredVisitDay, 'Thursday');
    console.log('  ✓ Passed: Committed edit preserved when background schedule sync errors');

    // TEST 5: Sensitive permission guard protects HIDDEN fields from overwriting DB
    console.log('Test 5: Masked HIDDEN values cannot overwrite DB when lacking sensitive view...');
    const resLimited = await adminUpdateMemberCore(
      {
        userId: state.user.id,
        firstName: 'Subrata',
        lastName: 'Sen',
        email: 'new.subrata@gmail.com',
        mobileNumber: '9830011223',
        emergencyContactPhone: 'HIDDEN',
        hospitalForSos: 'HIDDEN',
        policyNumber: 'HIDDEN',
      },
      'limited_operator',
      db1,
      false // hasSensitiveView = false
    );
    assert.strictEqual(resLimited.success, true);
    assert.strictEqual(state.emergencyContact.phone, '9831122334', 'Emergency phone not overwritten with HIDDEN');
    assert.strictEqual(state.medicalAuth.hospitalForSos, 'AMRI Salt Lake', 'Hospital not overwritten with HIDDEN');
    assert.strictEqual(state.insuranceDetails.policyNumber, 'POL-556677', 'Policy number protected');
    console.log('  ✓ Passed: Sensitive field masking guard verified');

    // TEST 6: Canonical User.email resolves across Renewal Management even if stale profile email differs
    console.log('Test 6: Renewal & notification email resolution uses canonical User.email...');
    const sentEmails: string[] = [];
    const mockRenewalDb: any = {
      subscription: {
        findUnique: async () => ({
          ...state.subscription,
          carePlan: { name: 'Shield & Shine', slug: 'shield-shine' },
          user: {
            ...state.user, // new.subrata@gmail.com
            memberProfile: {
              ...state.profile,
              email: 'stale.profile@example.com', // Simulate legacy drift
              sponsor: { ...state.sponsor },
            },
            subscriptions: [state.subscription],
            renewalRequests: [],
          },
          renewalReminderLogs: [],
        }),
      },
      renewalReminderLog: {
        findUnique: async () => null,
        create: async ({ data }: any) => {
          state.reminderLogs.push(data);
          return { id: `log_${state.reminderLogs.length}`, ...data };
        },
        update: async ({ where, data }: any) => ({ id: where.id, ...data }),
      },
    };
    const reminderRes = await sendRenewalReminderForSubscription({
      subscriptionId: state.subscription.id,
      triggerType: 'MANUAL',
      triggeredById: 'admin_001',
      dbClient: mockRenewalDb,
      emailSender: async (msg: any) => {
        const recipients = Array.isArray(msg.to) ? msg.to : [msg.to];
        sentEmails.push(...recipients);
        return { success: true, providerConfigured: true, messageId: `msg_${sentEmails.length}` };
      },
    });
    assert.strictEqual(reminderRes.memberResult.status, 'SENT');
    assert.strictEqual(reminderRes.memberResult.email, 'new.subrata@gmail.com');
    assert.strictEqual(reminderRes.sponsorResult.status, 'SENT');
    assert.strictEqual(reminderRes.sponsorResult.email, 'rohan.sponsor@example.com');
    assert.ok(sentEmails.includes('new.subrata@gmail.com'), 'Member reminder sent to canonical User.email');
    assert.ok(!sentEmails.includes('old.subrata@example.com'), 'Old email never contacted');
    assert.ok(!sentEmails.includes('stale.profile@example.com'), 'Stale profile fallback never overrides User.email');
    assert.ok(sentEmails.includes('rohan.sponsor@example.com'), 'Sponsor email remains independent');
    assert.strictEqual(state.historicalInvoices[0].customerEmail, 'old.subrata@example.com', 'Historical invoices untouched');
    assert.strictEqual(state.historicalReceipts[0].customerEmail, 'old.subrata@example.com', 'Historical receipts untouched');
    console.log('  ✓ Passed: Downstream workflows resolve updated canonical email; historical & sponsor records intact');

    // TEST 7: Invalid date range rejected before transaction
    console.log('Test 7: Invalid subscription date ordering rejected cleanly...');
    const resBadDates = await adminUpdateMemberCore(
      {
        userId: state.user.id,
        firstName: 'Subrata',
        lastName: 'Sen',
        email: 'new.subrata@gmail.com',
        mobileNumber: '9830011223',
        startDate: '2026-12-10',
        endDate: '2026-12-01',
      },
      'admin_001',
      db1,
      true
    );
    assert.strictEqual(resBadDates.success, false);
    assert.ok(resBadDates.error?.toLowerCase().includes('later than start date'));
    console.log('  ✓ Passed: Invalid subscription endDate rejected cleanly');

    // Quick sanity check on helper imports & counters
    assert.ok(emgUpsertCount > 0);
    assert.ok(sponsorUpsertCount === 0, 'Sponsor was not touched when sponsor inputs were omitted');
    void evaluateMemberRenewalState;

    console.log('\n================================================================');
    console.log('ALL 7 MEMBER EDIT TX & EMAIL REPLACEMENT TESTS PASSED (100%)');
    console.log('================================================================\n');
  } finally {
    setSchedulerDb();
  }
}

runTests().catch((err) => {
  console.error('\nMember edit transaction & email test suite failed:', err);
  process.exit(1);
});
