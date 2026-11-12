import { z } from 'zod';

export const salaryStructureInputSchema = z.object({
  baseSalary: z.coerce
    .number()
    .positive('Base salary must be greater than zero.')
    .max(10_000_000, 'Base salary cannot exceed 10,000,000.'),
  salaryType: z.enum(['MONTHLY', 'DAILY']).default('MONTHLY'),
  houseRentAllowance: z.coerce
    .number()
    .min(0, 'HRA cannot be negative.')
    .default(0),
  medicalAllowance: z.coerce
    .number()
    .min(0, 'Medical allowance cannot be negative.')
    .default(0),
  specialAllowance: z.coerce
    .number()
    .min(0, 'Special allowance cannot be negative.')
    .default(0),
  otherAllowances: z.coerce
    .number()
    .min(0, 'Other allowances cannot be negative.')
    .default(0),
  providentFundDeduction: z.coerce
    .number()
    .min(0, 'Provident fund deduction cannot be negative.')
    .default(0),
  professionalTaxDeduction: z.coerce
    .number()
    .min(0, 'Professional tax deduction cannot be negative.')
    .default(0),
  otherDeductions: z.coerce
    .number()
    .min(0, 'Other deductions cannot be negative.')
    .default(0),

  bankName: z.string().trim().max(100).optional().or(z.literal('')),
  bankAccountNumber: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{6,34}$/, 'Invalid bank account number format (6-34 alphanumeric characters).')
    .optional()
    .or(z.literal('')),
  bankIfsc: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC code (expected format: 4 letters, 0, 6 letters/digits, e.g. HDFC0001234).')
    .optional()
    .or(z.literal('')),
  panNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Invalid Indian PAN format (e.g. ABCDE1234F).')
    .optional()
    .or(z.literal('')),

  effectiveFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective from date must be in YYYY-MM-DD format.'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export type SalaryStructureInput = z.infer<typeof salaryStructureInputSchema>;

export const salaryRevisionInputSchema = salaryStructureInputSchema.extend({
  notes: z
    .string()
    .trim()
    .min(3, 'A clear reason or note is required for salary revision audit.')
    .max(500),
});

export type SalaryRevisionInput = z.infer<typeof salaryRevisionInputSchema>;
