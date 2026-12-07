-- AlterTable
ALTER TABLE "EmployeeSalaryStructure"
ADD COLUMN IF NOT EXISTS "mobileAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "raincoatAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PayrollEntry"
ADD COLUMN IF NOT EXISTS "mobileAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "raincoatAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PayrollAdjustment"
ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "PayrollAdjustment_payrollEntryId_idempotencyKey_key" ON "PayrollAdjustment"("payrollEntryId", "idempotencyKey");
