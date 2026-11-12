import crypto from 'node:crypto';

/**
 * Retrieves the 32-byte encryption key for sensitive payroll data.
 * Throws a descriptive configuration error if the key is missing or invalid.
 * Never uses a hardcoded fallback secret in any environment.
 */
export function getPayrollEncryptionKey(): Buffer {
  const keyStr = process.env.PAYROLL_ENCRYPTION_KEY;
  if (!keyStr || keyStr.trim() === '') {
    throw new Error(
      'Security Configuration Error: PAYROLL_ENCRYPTION_KEY environment variable is not configured. ' +
      'Cannot perform encryption or decryption of sensitive banking credentials.'
    );
  }

  const trimmed = keyStr.trim();

  // Support 64-hex-character format (32 bytes)
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }

  // Support 44-character Base64 format (32 bytes)
  if (trimmed.length === 44 && trimmed.endsWith('=')) {
    const buf = Buffer.from(trimmed, 'base64');
    if (buf.length === 32) return buf;
  }

  // Support raw 32-character UTF-8 string
  if (Buffer.byteLength(trimmed, 'utf8') === 32) {
    return Buffer.from(trimmed, 'utf8');
  }

  throw new Error(
    'Security Configuration Error: PAYROLL_ENCRYPTION_KEY must be exactly 32 bytes ' +
    '(provide 64 hex characters, valid 32-byte base64, or 32 UTF-8 characters).'
  );
}

export interface EncryptedFieldResult {
  ciphertext: string;
  last4: string;
}

/**
 * Encrypts sensitive payroll text (bank account, PAN) using AES-256-GCM.
 * Returns formatted ciphertext: "iv:authTag:ciphertext" (in hex) and display last4 mask.
 */
export function encryptPayrollField(
  plaintext: string | null | undefined,
  maskType: 'account' | 'pan' = 'account'
): EncryptedFieldResult | null {
  if (!plaintext || plaintext.trim() === '') {
    return null;
  }

  const key = getPayrollEncryptionKey();
  const iv = crypto.randomBytes(12); // Standard 96-bit IV for GCM
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const cleanText = plaintext.trim();
  const encrypted = Buffer.concat([
    cipher.update(cleanText, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  const ciphertextFormatted = `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  const last4 = maskType === 'pan' ? maskPanLast4(cleanText) : maskAccountLast4(cleanText);

  return {
    ciphertext: ciphertextFormatted,
    last4,
  };
}

/**
 * Decrypts sensitive payroll text using AES-256-GCM.
 * Verifies authenticity tag to prevent tampering.
 */
export function decryptPayrollField(
  encryptedString: string | null | undefined
): string | null {
  if (!encryptedString || encryptedString.trim() === '') {
    return null;
  }

  const parts = encryptedString.trim().split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid ciphertext format: Expected "iv:authTag:ciphertext".');
  }

  const [ivHex, authTagHex, encryptedHex] = parts;
  const key = getPayrollEncryptionKey();

  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const encrypted = Buffer.from(encryptedHex, 'hex');

  if (iv.length !== 12 || authTag.length !== 16) {
    throw new Error('Invalid ciphertext parameters: Corrupted IV or Authentication Tag.');
  }

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  try {
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch (error) {
    throw new Error('Decryption Failed: Ciphertext tampering detected or encryption key mismatch.');
  }
}

/**
 * Extracts the last 4 characters for bank account display masking (e.g. "****1234").
 */
export function maskAccountLast4(accountNumber: string): string {
  const digits = accountNumber.replace(/\s+/g, '');
  if (digits.length <= 4) {
    return `****${digits}`;
  }
  return `****${digits.slice(-4)}`;
}

/**
 * Extracts the last 4 characters for PAN display masking (e.g. "****123A").
 */
export function maskPanLast4(panNumber: string): string {
  const upper = panNumber.trim().toUpperCase();
  if (upper.length <= 4) {
    return `****${upper}`;
  }
  return `****${upper.slice(-4)}`;
}
