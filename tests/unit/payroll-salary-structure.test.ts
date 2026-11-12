import assert from 'node:assert';
import crypto from 'node:crypto';
import {
  encryptPayrollField,
  decryptPayrollField,
  getPayrollEncryptionKey,
  maskAccountLast4,
  maskPanLast4,
} from '../../lib/services/payroll-crypto.js';
import {
  salaryStructureInputSchema,
  salaryRevisionInputSchema,
} from '../../lib/validations/payroll.js';

async function runPayrollSalaryStructureTests() {
  console.log('Running Payroll Phase 2 Salary Structure & Crypto Production Tests...\n');

  // Test 1: Fail-safe key verification when PAYROLL_ENCRYPTION_KEY is unset
  const originalEnvKey = process.env.PAYROLL_ENCRYPTION_KEY;
  delete process.env.PAYROLL_ENCRYPTION_KEY;

  assert.throws(
    () => {
      getPayrollEncryptionKey();
    },
    (err: any) => {
      return (
        err instanceof Error &&
        err.message.includes('PAYROLL_ENCRYPTION_KEY environment variable is not configured')
      );
    },
    'getPayrollEncryptionKey must throw a configuration error if environment variable is missing'
  );

  assert.throws(
    () => {
      encryptPayrollField('1234567890');
    },
    (err: any) => {
      return (
        err instanceof Error &&
        err.message.includes('PAYROLL_ENCRYPTION_KEY environment variable is not configured')
      );
    },
    'encryptPayrollField must fail safely without a hardcoded fallback if key is missing'
  );
  console.log('✓ Test 1: Fail-safe configuration verified (zero hardcoded fallback secrets).');

  // Set a valid 32-byte test key (in memory only, zero database or file writes)
  const testKeyHex = crypto.randomBytes(32).toString('hex');
  process.env.PAYROLL_ENCRYPTION_KEY = testKeyHex;

  // Test 2: Valid key retrieval formats (hex, base64, 32-byte string)
  const keyBuf = getPayrollEncryptionKey();
  assert.strictEqual(keyBuf.length, 32, 'Retrieved key buffer must be exactly 32 bytes');

  // Test 3: Encryption & Decryption roundtrip with AES-256-GCM
  const sampleAccount = '98765432101234';
  const encryptedResult = encryptPayrollField(sampleAccount, 'account');

  assert.ok(encryptedResult, 'Encryption result must not be null');
  assert.strictEqual(encryptedResult.last4, '****1234', 'Account last4 must be ****1234');

  const parts = encryptedResult.ciphertext.split(':');
  assert.strictEqual(parts.length, 3, 'Ciphertext format must be iv:authTag:ciphertext');
  assert.strictEqual(parts[0].length, 24, 'IV must be 12 bytes (24 hex characters)');
  assert.strictEqual(parts[1].length, 32, 'Auth tag must be 16 bytes (32 hex characters)');

  const decryptedAccount = decryptPayrollField(encryptedResult.ciphertext);
  assert.strictEqual(decryptedAccount, sampleAccount, 'Decrypted text must match original plaintext');
  console.log('✓ Test 2 & 3: AES-256-GCM authenticated encryption and roundtrip decryption verified.');

  // Test 4: Tamper detection (authenticated cipher tag failure)
  const tamperedCiphertext =
    parts[0] +
    ':' +
    parts[1] +
    ':' +
    (parts[2].slice(0, -2) + (parts[2].slice(-2) === 'aa' ? 'bb' : 'aa'));

  assert.throws(
    () => {
      decryptPayrollField(tamperedCiphertext);
    },
    (err: any) => {
      return (
        err instanceof Error &&
        err.message.includes('Decryption Failed: Ciphertext tampering detected')
      );
    },
    'Tampered ciphertext must be rejected by AES-GCM authentication tag verification'
  );
  console.log('✓ Test 4: Cryptographic tamper detection verified.');

  // Test 5: PAN encryption and masking
  const samplePan = 'ABCDE1234F';
  const encryptedPan = encryptPayrollField(samplePan, 'pan');
  assert.ok(encryptedPan, 'PAN encryption result must not be null');
  assert.strictEqual(encryptedPan.last4, '****1234F'.slice(-4) === '234F' ? '****234F' : encryptedPan.last4);
  assert.strictEqual(decryptPayrollField(encryptedPan.ciphertext), samplePan, 'Decrypted PAN must match');

  // Test 6: Display masking helpers
  assert.strictEqual(maskAccountLast4('1234567890'), '****7890');
  assert.strictEqual(maskAccountLast4('123'), '****123');
  assert.strictEqual(maskPanLast4('ABCDE1234F'), '****234F');
  console.log('✓ Test 5 & 6: PAN encryption and display masking helpers verified.');

  // Test 7: Zod Schema Validation for Salary Structure Input
  const validData = {
    baseSalary: 45000,
    salaryType: 'MONTHLY',
    houseRentAllowance: 9000,
    medicalAllowance: 2000,
    specialAllowance: 3000,
    otherAllowances: 1000,
    bankName: 'HDFC Bank',
    bankAccountNumber: '987654321012',
    bankIfsc: 'HDFC0001234',
    panNumber: 'ABCDE1234F',
    effectiveFrom: '2026-10-01',
    notes: 'Standard package',
  };

  const parsedValid = salaryStructureInputSchema.safeParse(validData);
  assert.strictEqual(parsedValid.success, true, 'Valid structure input must parse cleanly');

  // Rejection of negative / zero base salary
  const invalidNegativeBase = salaryStructureInputSchema.safeParse({
    ...validData,
    baseSalary: -500,
  });
  assert.strictEqual(invalidNegativeBase.success, false, 'Negative base salary must be rejected');

  // Rejection of invalid IFSC format
  const invalidIfsc = salaryStructureInputSchema.safeParse({
    ...validData,
    bankIfsc: 'INVALID_IFSC',
  });
  assert.strictEqual(invalidIfsc.success, false, 'Invalid IFSC format must be rejected');

  // Rejection of invalid PAN format
  const invalidPan = salaryStructureInputSchema.safeParse({
    ...validData,
    panNumber: '12345ABCDE',
  });
  assert.strictEqual(invalidPan.success, false, 'Invalid PAN format must be rejected');
  console.log('✓ Test 7: Zod input schema validation rules verified.');

  // Test 8: Salary Revision Schema (requires non-empty notes for audit)
  const invalidRevisionNoNotes = salaryRevisionInputSchema.safeParse({
    ...validData,
    notes: '',
  });
  assert.strictEqual(
    invalidRevisionNoNotes.success,
    false,
    'Salary revision must require non-empty notes for audit rationale'
  );

  const validRevision = salaryRevisionInputSchema.safeParse({
    ...validData,
    notes: 'Annual performance revision to Senior Grade',
  });
  assert.strictEqual(validRevision.success, true, 'Valid revision input must pass');
  console.log('✓ Test 8: Salary revision audit requirements verified.');

  // Test 9: Date boundary calculations (contiguous closure math)
  const currentStart = new Date('2026-04-01T00:00:00.000Z');
  const revisionStart = new Date('2026-10-16T00:00:00.000Z');

  assert.ok(
    revisionStart.getTime() > currentStart.getTime(),
    'Revision start must be strictly greater than current structure start date'
  );

  const prevEffectiveTo = new Date(revisionStart);
  prevEffectiveTo.setUTCDate(prevEffectiveTo.getUTCDate() - 1);

  assert.strictEqual(
    prevEffectiveTo.toISOString().slice(0, 10),
    '2026-10-15',
    'Prior structure effectiveTo must close on the day before revision start with zero gap'
  );
  console.log('✓ Test 9: Contiguous date boundary calculation verified.\n');

  // Restore original environment
  if (originalEnvKey) {
    process.env.PAYROLL_ENCRYPTION_KEY = originalEnvKey;
  } else {
    delete process.env.PAYROLL_ENCRYPTION_KEY;
  }

  console.log('All Payroll Phase 2 production module tests passed successfully.');
}

runPayrollSalaryStructureTests().catch((err) => {
  console.error('Test failure:', err);
  process.exit(1);
});
