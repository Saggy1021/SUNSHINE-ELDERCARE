-- AlterTable
ALTER TABLE "PayrollEntry"
ADD COLUMN IF NOT EXISTS "paidDays" DECIMAL(5, 2),
ADD COLUMN IF NOT EXISTS "paidDaysManualOverride" BOOLEAN NOT NULL DEFAULT false;

-- Backfill existing entries safely so every row has Paid Days initialized from calendarDays
-- without altering locked calculations, approved snapshots, or historical payslips.
UPDATE "PayrollEntry"
SET "paidDays" = "calendarDays"
WHERE "paidDays" IS NULL;
