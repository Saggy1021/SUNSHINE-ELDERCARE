import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  checkMemberIdentityAvailabilityCore,
  adminReassignMemberIdentityCore,
} from '../../app/actions/admin-member-identity';
import { getMembersCore } from '../../app/actions/admin';
import { MemberIdentityService } from '../../lib/services/member-identity';
import {
  getPinnedBottomMemberRank,
  isSerialExcludedMember,
} from '../../lib/constants/members';

async function runTests() {
  console.log('================================================================');
  console.log('Sunshine Eldercare — MID Edit, Serial Reassignment & Sidebar Tests');
  console.log('================================================================\n');

  // Shared in-memory database state
  const state = {
    seq: 1020,
    users: [
      {
        id: 'usr_prabir',
        name: 'Wg Cdr PRABIR CHAKRAVERTY',
        email: 'p.chakraverty47@gmail.com',
        role: 'MEMBER',
        status: 'ACTIVE',
        passwordHash: '$2a$10$hashedPasswordPrabir',
        createdAt: new Date('2026-11-16T05:34:14Z'),
      },
      {
        id: 'usr_gita',
        name: 'Mrs Gita Basu',
        email: 'gita.basu@example.com',
        role: 'MEMBER',
        status: 'ACTIVE',
        passwordHash: '$2a$10$hashedPasswordGita',
        createdAt: new Date('2026-11-19T10:23:26Z'),
      },
      {
        id: 'usr_xyz',
        name: 'Mr XYZ Member',
        email: 'xyz.member@example.com',
        role: 'MEMBER',
        status: 'ACTIVE',
        passwordHash: '$2a$10$hashedPasswordXYZ',
        createdAt: new Date('2026-12-09T04:23:24Z'),
      },
      {
        id: 'usr_tanish',
        name: 'Mr Tanish Alam',
        email: 'tanishalam1@gmail.com',
        role: 'MEMBER',
        status: 'ACTIVE',
        passwordHash: '$2a$10$hashedPasswordTanish',
        createdAt: new Date('2026-10-12T17:35:53Z'),
      },
      {
        id: 'usr_sagnik',
        name: 'Sagnik Kar',
        email: 'godgoku1021@gmail.com',
        role: 'USER',
        status: 'ACTIVE',
        passwordHash: null,
        createdAt: new Date('2026-10-08T20:20:45Z'),
      },
      {
        id: 'usr_emergency',
        name: 'Emergency Operations Team',
        email: 'docs.sunshineeldercare@gmail.com',
        role: 'STAFF',
        status: 'ACTIVE',
        passwordHash: null,
        createdAt: new Date('2026-11-23T09:10:41Z'),
      },
    ],
    profiles: [
      {
        id: 'prof_prabir',
        userId: 'usr_prabir',
        memberId: 'SECD1001PRTY',
        serialNumber: 1,
        firstName: 'Wg Cdr PRABIR',
        lastName: 'CHAKRAVERTY',
        email: 'p.chakraverty47@gmail.com',
      },
      {
        id: 'prof_gita',
        userId: 'usr_gita',
        memberId: 'SECS1014GIBA',
        serialNumber: 14,
        firstName: 'Gita',
        lastName: 'Basu',
        email: 'gita.basu@example.com',
      },
      {
        id: 'prof_xyz',
        userId: 'usr_xyz',
        memberId: 'SECS1020XYZA',
        serialNumber: 20,
        firstName: 'XYZ',
        lastName: 'Member',
        email: 'xyz.member@example.com',
      },
      {
        id: 'prof_tanish',
        userId: 'usr_tanish',
        memberId: 'SECD1000TAAM',
        serialNumber: null as number | null,
        firstName: 'Tanish',
        lastName: 'Alam',
        email: 'tanishalam1@gmail.com',
      },
      {
        id: 'prof_sagnik',
        userId: 'usr_sagnik',
        memberId: null as string | null,
        serialNumber: null as number | null,
        firstName: 'Sagnik',
        lastName: 'Kar',
        email: 'godgoku1021@gmail.com',
      },
    ],
    emergencyIncidents: [
      { id: 'ei_1', userId: 'usr_gita', memberId: 'SECS1014GIBA' },
    ],
    memberComplaints: [
      { id: 'mc_1', userId: 'usr_gita', memberId: 'SECS1014GIBA' },
    ],
    monthlyCareHoursItems: [
      { id: 'mch_1', reportId: 'rep_nov', userId: 'usr_gita', memberId: 'SECS1014GIBA' },
    ],
    verificationTokens: [
      { id: 'vt_gita_act', identifier: 'member_act_prof_gita' },
    ],
    auditLogs: [] as any[],
  };

  let lockQueue: Promise<void> = Promise.resolve();
  const buildMockDb = () => {
    const ops: any = {
      user: {
        findUnique: async ({ where }: any) => {
          const u = state.users.find((x) => x.id === where.id);
          if (!u) return null;
          const mp = state.profiles.find((p) => p.userId === u.id) || null;
          return { ...u, memberProfile: mp ? { ...mp } : null };
        },
        findMany: async () =>
          state.users.map((u) => {
            const mp = state.profiles.find((p) => p.userId === u.id) || null;
            return {
              ...u,
              memberProfile: mp ? { ...mp, insuranceDetails: null } : null,
              subscriptions: [],
              elders: [],
            };
          }),
        count: async () => state.users.length,
      },
      memberProfile: {
        findMany: async () =>
          state.profiles.map((p) => {
            const u = state.users.find((x) => x.id === p.userId);
            return {
              ...p,
              user: u ? { name: u.name, email: u.email, status: u.status } : null,
            };
          }),
        findUnique: async ({ where }: any) =>
          state.profiles.find((p) => p.userId === where.userId || p.id === where.id) || null,
        update: async ({ where, data }: any) => {
          const idx = state.profiles.findIndex(
            (p) => p.id === where.id || p.userId === where.userId
          );
          assert.ok(idx >= 0, 'Profile must exist');
          state.profiles[idx] = { ...state.profiles[idx], ...data };
          return state.profiles[idx];
        },
        create: async ({ data }: any) => {
          const created = { id: `prof_${state.profiles.length + 1}`, ...data };
          state.profiles.push(created);
          return created;
        },
      },
      memberSequence: {
        findUnique: async () => ({ id: 'MEMBER_SEQ', current: state.seq }),
        upsert: async ({ update }: any) => {
          if (update?.current?.increment) {
            state.seq += update.current.increment;
          } else if (typeof update?.current === 'number') {
            state.seq = update.current;
          }
          return { id: 'MEMBER_SEQ', current: state.seq };
        },
        update: async ({ data }: any) => {
          state.seq = data.current;
          return { id: 'MEMBER_SEQ', current: state.seq };
        },
      },
      emergencyIncident: {
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          const or = where.OR || [];
          for (const item of state.emergencyIncidents) {
            const matches = or.some(
              (cond: any) =>
                (cond.userId && item.userId === cond.userId) ||
                (cond.memberId && item.memberId === cond.memberId)
            );
            if (matches) {
              item.memberId = data.memberId;
              count += 1;
            }
          }
          return { count };
        },
      },
      memberComplaint: {
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          const or = where.OR || [];
          for (const item of state.memberComplaints) {
            const matches = or.some(
              (cond: any) =>
                (cond.userId && item.userId === cond.userId) ||
                (cond.memberId && item.memberId === cond.memberId)
            );
            if (matches) {
              item.memberId = data.memberId;
              count += 1;
            }
          }
          return { count };
        },
      },
      monthlyCareHoursStatementItem: {
        findMany: async ({ where }: any) => {
          const or = where.OR || [];
          return state.monthlyCareHoursItems.filter((item) =>
            or.some(
              (cond: any) =>
                (cond.userId && item.userId === cond.userId) ||
                (cond.memberId && item.memberId === cond.memberId)
            )
          );
        },
        findFirst: async ({ where }: any) =>
          state.monthlyCareHoursItems.find(
            (i) => i.reportId === where.reportId && i.memberId === where.memberId
          ) || null,
        update: async ({ where, data }: any) => {
          const item = state.monthlyCareHoursItems.find((i) => i.id === where.id);
          if (item) item.memberId = data.memberId;
          return item;
        },
      },
      verificationToken: {
        deleteMany: async ({ where }: any) => {
          const ids = where?.identifier?.in || [];
          state.verificationTokens = state.verificationTokens.filter(
            (t) => !ids.includes(t.identifier)
          );
          return { count: ids.length };
        },
      },
      auditLog: {
        create: async ({ data }: any) => {
          state.auditLogs.push(data);
          return data;
        },
      },
      $transaction: async (cb: any) => {
        // Serialize concurrent tx executions like Postgres pg_advisory_xact_lock
        let release!: () => void;
        const nextLock = new Promise<void>((r) => {
          release = r;
        });
        const prev = lockQueue;
        lockQueue = prev.then(() => nextLock);
        await prev;
        try {
          return await cb(ops);
        } finally {
          release();
        }
      },
    };
    return ops;
  };

  const mockDb = buildMockDb();

  // ---------------------------------------------------------------------------
  // TEST 1: Availability Check & Duplicate MID/Serial Rejection
  // ---------------------------------------------------------------------------
  console.log('Test 1: Duplicate MID (exact & slash-variant) & assigned Serial rejection...');
  const dupMidCheck = await checkMemberIdentityAvailabilityCore(
    { targetUserId: 'usr_gita', memberId: 'SECS1020XYZA' },
    mockDb
  );
  assert.strictEqual(dupMidCheck.available, false);
  assert.strictEqual(dupMidCheck.error, 'This Member ID already exists. Please choose another ID.');

  const dupSlashCheck = await checkMemberIdentityAvailabilityCore(
    { targetUserId: 'usr_gita', memberId: 'SEC/S/1020/XYZA' },
    mockDb
  );
  assert.strictEqual(dupSlashCheck.available, false);
  assert.strictEqual(dupSlashCheck.error, 'This Member ID already exists. Please choose another ID.');

  const dupSerialCheck = await checkMemberIdentityAvailabilityCore(
    { targetUserId: 'usr_gita', memberId: 'SECS1020DIFF', serialNumber: 20 },
    mockDb
  );
  assert.strictEqual(dupSerialCheck.available, false);
  assert.ok(dupSerialCheck.error?.includes('Serial No. 20'));
  console.log('  ✓ Passed: Duplicate MID & occupied Serial rejected with clear error message');

  // ---------------------------------------------------------------------------
  // TEST 2: Reassign Gita Basu 14 -> 27, Release 14, Reassign XYZ -> 14
  // ---------------------------------------------------------------------------
  console.log('Test 2: Reassign Gita Basu 14 -> 27, release 14, reassign XYZ -> 14...');
  const gitaRes = await adminReassignMemberIdentityCore(
    {
      targetUserId: 'usr_gita',
      newMemberId: 'SECS1027GIBA',
      reason: 'Align serial sequence to 27',
    },
    'admin_001',
    mockDb
  );
  assert.strictEqual(gitaRes.success, true);
  assert.strictEqual(gitaRes.previousMemberId, 'SECS1014GIBA');
  assert.strictEqual(gitaRes.newMemberId, 'SECS1027GIBA');
  assert.strictEqual(gitaRes.previousSerialNumber, 14);
  assert.strictEqual(gitaRes.newSerialNumber, 27);
  assert.strictEqual(state.emergencyIncidents[0].memberId, 'SECS1027GIBA');
  assert.strictEqual(state.memberComplaints[0].memberId, 'SECS1027GIBA');
  assert.strictEqual(state.monthlyCareHoursItems[0].memberId, 'SECS1027GIBA');
  assert.strictEqual(state.verificationTokens.length, 0, 'Old MID activation tokens cleared');
  assert.strictEqual(state.seq, 1027, 'MemberSequence synced up to 1027');

  // Serial 14 is now available! Assign it to XYZ
  const check14 = await checkMemberIdentityAvailabilityCore(
    { targetUserId: 'usr_xyz', memberId: 'SECS1014XYZA', serialNumber: 14 },
    mockDb
  );
  assert.strictEqual(check14.available, true, 'Serial 14 must now be available after Gita moved to 27');

  const xyzRes = await adminReassignMemberIdentityCore(
    {
      targetUserId: 'usr_xyz',
      newMemberId: 'SECS1014XYZA',
      newSerialNumber: 14,
      reason: 'Allocate released serial 14 to XYZ',
    },
    'admin_001',
    mockDb
  );
  assert.strictEqual(xyzRes.success, true);
  assert.strictEqual(xyzRes.newMemberId, 'SECS1014XYZA');
  assert.strictEqual(xyzRes.newSerialNumber, 14);

  // Verify Members listing uses stored serial numbers (NOT createdAt row order!)
  const listing = await getMembersCore(undefined, 1, 50, mockDb, true, 'serNo', 'asc');
  const gitaRow = listing.members.find((m: any) => m.id === 'usr_gita');
  const xyzRow = listing.members.find((m: any) => m.id === 'usr_xyz');
  const prabirRow = listing.members.find((m: any) => m.id === 'usr_prabir');
  assert.strictEqual(prabirRow.serialNumber, 1);
  assert.strictEqual(xyzRow.serialNumber, 14, 'XYZ (later createdAt) displays assigned Serial No. 14');
  assert.strictEqual(gitaRow.serialNumber, 27, 'Gita displays assigned Serial No. 27');

  // Audit logs verified
  assert.strictEqual(state.auditLogs.length, 2);
  assert.strictEqual(state.auditLogs[0].action, 'MEMBER_IDENTITY_REASSIGNED');
  assert.strictEqual(state.auditLogs[0].metadata.previousMemberId, 'SECS1014GIBA');
  assert.strictEqual(state.auditLogs[0].metadata.newMemberId, 'SECS1027GIBA');
  console.log('  ✓ Passed: Gita -> 27, Serial 14 released, XYZ -> 14, audit trail & refs synced');

  // ---------------------------------------------------------------------------
  // TEST 3: Member App Login Uses New MID & Rejects Old MID Immediately
  // ---------------------------------------------------------------------------
  console.log('Test 3: Member App login lookup accepts new MID & rejects old MID immediately...');
  const findMemberAppProfile = (identifier: string) =>
    state.profiles.find(
      (p) => p.memberId && p.memberId.toLowerCase() === identifier.trim().toLowerCase()
    ) || null;
  assert.strictEqual(findMemberAppProfile('SECS1014GIBA'), null, 'Old MID must immediately stop resolving Gita');
  const gitaLoginProfile = findMemberAppProfile('SECS1027GIBA');
  assert.ok(gitaLoginProfile && gitaLoginProfile.userId === 'usr_gita', 'New MID resolves Gita cleanly');
  const gitaUser = state.users.find((u) => u.id === gitaLoginProfile.userId);
  assert.strictEqual(gitaUser?.passwordHash, '$2a$10$hashedPasswordGita', 'Password hash preserved');
  console.log('  ✓ Passed: New MID authenticates Member App; old MID revoked');

  // ---------------------------------------------------------------------------
  // TEST 4: Online Registration Continuation from Highest Genuine Serial (32 -> 33, 34, 35)
  //         & Concurrency Safety Under Simultaneous Registrations
  // ---------------------------------------------------------------------------
  console.log('Test 4: Online registration continues from highest genuine serial (32 -> 33, 34, 35) + concurrency safety...');
  // Move Gita to Serial 32 manually, leaving gaps in middle (2..13, 15..19, 21..31)
  const res32 = await adminReassignMemberIdentityCore(
    { targetUserId: 'usr_gita', newMemberId: 'SECS1032GIBA', newSerialNumber: 32 },
    'admin_001',
    mockDb
  );
  assert.strictEqual(res32.success, true);

  // Even if MemberSequence lagged behind at 1020, highest genuine member serial is 32
  state.seq = 1020;

  const regIds: string[] = [];
  for (let i = 0; i < 3; i++) {
    const newId = await mockDb.$transaction((tx: any) =>
      MemberIdentityService.generateMemberId(`Online${i}`, 'Test', 'S', tx)
    );
    regIds.push(newId);
  }
  assert.strictEqual(MemberIdentityService.extractSerialFromMemberId(regIds[0]), 33);
  assert.strictEqual(MemberIdentityService.extractSerialFromMemberId(regIds[1]), 34);
  assert.strictEqual(MemberIdentityService.extractSerialFromMemberId(regIds[2]), 35);

  // Parallel concurrency test (20 simultaneous registrations)
  const parallelIds = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      mockDb.$transaction((tx: any) =>
        MemberIdentityService.generateMemberId(`Parallel${i}`, 'User', i % 2 === 0 ? 'S' : 'D', tx)
      )
    )
  );
  assert.strictEqual(new Set(parallelIds).size, 20, '20 simultaneous registrations produced 20 distinct MIDs');
  const parallelSerials = parallelIds.map((id) => MemberIdentityService.extractSerialFromMemberId(id));
  assert.strictEqual(parallelSerials[0], 36);
  assert.strictEqual(parallelSerials[19], 55);
  assert.ok(!parallelSerials.includes(14), 'Online registration never steals middle serial 14');
  assert.ok(!parallelSerials.includes(32), 'Online registration never collides with assigned serial 32');
  console.log('  ✓ Passed: Sequential continuation 33, 34, 35 & 20x concurrency safety verified');

  // ---------------------------------------------------------------------------
  // TEST 5: Exclude Tanish Alam (both tanishalam1@gmail.com & Mr Tanish Alam) + Sagnik + Emergency Ops
  // ---------------------------------------------------------------------------
  console.log('Test 5: Exclude Tanish Alam, Sagnik Kar, and Emergency Ops from serial sequence...');
  assert.strictEqual(getPinnedBottomMemberRank({ email: 'tanishalam1@gmail.com', name: 'Mr Tanish Alam' }), 2);
  assert.strictEqual(getPinnedBottomMemberRank({ email: 'tanishalam61@gmail.com', name: 'Tanish Alam' }), 2);
  assert.strictEqual(isSerialExcludedMember({ email: 'tanishalam1@gmail.com', name: 'Mr Tanish Alam' }), true);

  const tanishRow = listing.members.find((m: any) => m.id === 'usr_tanish');
  const sagnikRow = listing.members.find((m: any) => m.id === 'usr_sagnik');
  const emgRow = listing.members.find((m: any) => m.id === 'usr_emergency');
  assert.strictEqual(tanishRow.serialNumber, null, 'Tanish Alam serialNumber must be null (UI displays —)');
  assert.strictEqual(tanishRow.memberProfile?.memberId, 'SECD1000TAAM', 'Tanish Alam MID SECD1000TAAM untouched');
  assert.strictEqual(sagnikRow.serialNumber, null, 'Sagnik Kar serialNumber must be null');
  assert.strictEqual(emgRow.serialNumber, null, 'Emergency Operations Team serialNumber must be null');

  const blockTanishReassign = await adminReassignMemberIdentityCore(
    { targetUserId: 'usr_tanish', newMemberId: 'SECD1099TAAM', newSerialNumber: 99 },
    'admin_001',
    mockDb
  );
  assert.strictEqual(blockTanishReassign.success, false, 'Excluded account cannot consume genuine serial');
  assert.strictEqual(state.profiles.find((p) => p.userId === 'usr_tanish')?.memberId, 'SECD1000TAAM');
  console.log('  ✓ Passed: Tanish Alam, Sagnik Kar, and Emergency Ops excluded cleanly; SECD1000TAAM preserved');

  // ---------------------------------------------------------------------------
  // TEST 6: Collapsible Admin Sidebar (Default Collapsed + Auto-Close on Nav)
  // ---------------------------------------------------------------------------
  console.log('Test 6: Collapsible admin sidebar (default collapsed & auto-close on navigation)...');
  const shellPath = path.join(__dirname, '../../components/workspace/workspace-shell.tsx');
  const shellSrc = fs.readFileSync(shellPath, 'utf8');
  const adminLayoutSrc = fs.readFileSync(
    path.join(__dirname, '../../app/admin/layout.tsx'),
    'utf8'
  );
  assert.ok(adminLayoutSrc.includes('defaultCollapsed={true}'), 'Admin layout defaults sidebar to collapsed');
  assert.ok(adminLayoutSrc.includes('autoCollapseOnNavigate={true}'), 'Admin layout auto-collapses sidebar on module selection');
  assert.ok(shellSrc.includes('useState(defaultCollapsed)'), 'Initial desktop state honors defaultCollapsed');
  assert.ok(shellSrc.includes('if (autoCollapseOnNavigate || defaultCollapsed)'), 'Route navigation auto-closes desktop sidebar');
  assert.ok(shellSrc.includes('lg:w-0') && shellSrc.includes('lg:overflow-hidden'), 'Hides sidebar completely on desktop collapse');
  assert.ok(shellSrc.includes('max-w-full'), 'Expands central content width smoothly');
  assert.ok(shellSrc.includes('backdrop-blur-sm lg:hidden'), 'Maintains mobile slide-out drawer with backdrop');
  assert.ok(
    !shellSrc.match(/aria-label="Toggle navigation sidebar"[^>]*lg:hidden/),
    'Hamburger toggle button in header is visible on desktop too (no lg:hidden)'
  );

  const membersPageSrc = fs.readFileSync(path.join(__dirname, '../../app/admin/members/page.tsx'), 'utf8');
  assert.ok(membersPageSrc.includes('MemberIdentityEditor'), 'Members page renders MID editor option');
  console.log('  ✓ Passed: Collapsible sidebar & Members UI integration verified');

  console.log('\n================================================================');
  console.log('ALL 6 MID EDIT, SERIAL REASSIGNMENT & SIDEBAR TESTS PASSED (100%)');
  console.log('================================================================\n');
}

runTests().catch((err) => {
  console.error('\nMember identity & sidebar test suite failed:', err);
  process.exit(1);
});
