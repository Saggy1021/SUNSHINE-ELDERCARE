-- AlterTable
ALTER TABLE "PayrollPolicy"
ADD COLUMN IF NOT EXISTS "attendanceTrackingEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "leaveTrackingEnabled" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "defaultClPerYear" SET DEFAULT 0,
ALTER COLUMN "defaultSlPerYear" SET DEFAULT 0,
ALTER COLUMN "defaultElPerYear" SET DEFAULT 0;

UPDATE "PayrollPolicy"
SET
  "attendanceTrackingEnabled" = false,
  "leaveTrackingEnabled" = false,
  "defaultClPerYear" = 0,
  "defaultSlPerYear" = 0,
  "defaultElPerYear" = 0;

-- AlterTable
ALTER TABLE "EmployeeSalaryStructure"
ALTER COLUMN "paidLeaveQuotaAnnual" SET DEFAULT 0;
