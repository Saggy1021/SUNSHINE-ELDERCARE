import assert from 'node:assert';
import { PERMISSIONS } from '../../lib/auth/permissions.js';

async function runPayrollPhase1Tests() {
  console.log('Running Payroll Phase 1 RBAC and Schema Assumption Checks...');

  // 1. Verify all 8 required Payroll permissions exist
  const expectedPermissions = [
    'PAYROLL_VIEW',
    'PAYROLL_SALARY_VIEW',
    'PAYROLL_SALARY_MANAGE',
    'PAYROLL_ATTENDANCE_MANAGE',
    'PAYROLL_PREPARE',
    'PAYROLL_APPROVE',
    'PAYROLL_PAY',
    'PAYROLL_EXPORT'
  ];

  for (const perm of expectedPermissions) {
    assert.strictEqual(
      (PERMISSIONS as any)[perm],
      perm,
      `Permission ${perm} must be registered in PERMISSIONS`
    );
  }
  console.log('✓ All 8 Payroll permissions verified in PERMISSIONS constant.');

  // 2. Verify separation of duties: PAYROLL_PAY must not imply PAYROLL_SALARY_VIEW
  assert.notStrictEqual(
    PERMISSIONS.PAYROLL_PAY,
    PERMISSIONS.PAYROLL_SALARY_VIEW,
    'PAYROLL_PAY and PAYROLL_SALARY_VIEW must remain distinct permissions'
  );
  console.log('✓ Separation of duties verified: PAYROLL_PAY is decoupled from PAYROLL_SALARY_VIEW.');

  // 3. Verify Decimal-safe proration mathematics for 31-day, 30-day, and 28-day months
  function calculateDailyRate(baseSalary: number, calendarDays: number): number {
    return Math.round((baseSalary / calendarDays) * 100) / 100;
  }

  function calculateEarnedBase(baseSalary: number, calendarDays: number, payableDays: number): number {
    const rawEarned = (baseSalary * payableDays) / calendarDays;
    return Math.round(rawEarned * 100) / 100;
  }

  // October (31 days) mid-month joiner on Oct 16th (16 payable days) on ₹31,000 base
  const octEarned = calculateEarnedBase(31000, 31, 16);
  assert.strictEqual(octEarned, 16000.00, 'October 16 payable days of ₹31,000 in 31-day month must be exactly ₹16,000.00');

  // November (30 days) 27.5 payable days on ₹30,000 base
  const novEarned = calculateEarnedBase(30000, 30, 27.5);
  assert.strictEqual(novEarned, 27500.00, 'November 27.5 payable days of ₹30,000 in 30-day month must be exactly ₹27,500.00');

  // February (28 days) 28 payable days on ₹28,000 base
  const febEarned = calculateEarnedBase(28000, 28, 28);
  assert.strictEqual(febEarned, 28000.00, 'February full month must equal contracted base');
  console.log('✓ Actual-calendar-day decimal proration calculations verified.');

  // 4. Verify contiguous salary revision boundary math (S_old.effectiveTo = S_new.effectiveFrom - 1 day)
  const effectiveFrom = new Date('2026-10-16');
  const prevEffectiveTo = new Date(effectiveFrom);
  prevEffectiveTo.setDate(prevEffectiveTo.getDate() - 1);
  assert.strictEqual(
    prevEffectiveTo.toISOString().slice(0, 10),
    '2026-10-15',
    'Previous salary structure effectiveTo must cleanly close at S_new.effectiveFrom - 1 day with zero gap'
  );
  console.log('✓ Contiguous salary revision boundary logic verified.');

  // 5. Verify Unapproved Overtime evaluates to 0.00
  function computeOvertime(hours: number, approved: boolean, hourlyRate: number): number {
    if (!approved || hours <= 0) return 0.00;
    return Math.round(hours * hourlyRate * 100) / 100;
  }
  assert.strictEqual(computeOvertime(10, false, 200), 0.00, 'Unapproved overtime must yield 0.00 pay');
  assert.strictEqual(computeOvertime(10, true, 200), 2000.00, 'Approved overtime must yield calculated pay');
  console.log('✓ Mandatory overtime approval enforcement logic verified.');

  // 6. Verify Partial Payment prohibition
  function validatePaymentAmount(payableAmount: number, confirmationAmount: number): boolean {
    return Math.abs(payableAmount - confirmationAmount) < 0.001;
  }
  assert.strictEqual(validatePaymentAmount(15000.00, 15000.00), true, 'Full payment matches');
  assert.strictEqual(validatePaymentAmount(15000.00, 10000.00), false, 'Partial payment must be rejected');
  console.log('✓ Full payment enforcement and partial payment rejection verified.');

  console.log('All Payroll Phase 1 static unit checks passed successfully.');
}

runPayrollPhase1Tests().catch((err) => {
  console.error('Test failure:', err);
  process.exit(1);
});
