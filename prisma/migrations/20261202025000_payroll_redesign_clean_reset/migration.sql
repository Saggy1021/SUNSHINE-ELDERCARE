-- DropIndex
DROP INDEX "PayrollEntry_payrollPeriodId_employeeId_key";

-- DropIndex
DROP INDEX "Payslip_payrollPeriodId_employeeId_key";

-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "joiningDate" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "PayrollEntry" ADD COLUMN     "entryStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN     "isVoided" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "preTrackingDays" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "voidReason" TEXT,
ADD COLUMN     "voidedAt" TIMESTAMP(3),
ADD COLUMN     "voidedById" TEXT;

-- AlterTable
ALTER TABLE "PayrollPolicy" ADD COLUMN     "attendanceTrackingStartDateKey" TEXT NOT NULL DEFAULT '2026-11-23';

-- AlterTable
ALTER TABLE "Payslip" ADD COLUMN     "isVoided" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "voidReason" TEXT,
ADD COLUMN     "voidedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "SalaryPayment" ADD COLUMN     "chequeNumber" TEXT;

-- CreateTable
CREATE TABLE "DesignationSalary" (
    "id" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "basicSalary" DECIMAL(12,2) NOT NULL,
    "hra" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "conveyanceAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "medicalAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "specialAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otherAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grossMonthlySalary" DECIMAL(12,2) NOT NULL,
    "pfApplicable" BOOLEAN NOT NULL DEFAULT false,
    "pfEmployeeAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "esiApplicable" BOOLEAN NOT NULL DEFAULT false,
    "esiEmployeeAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "ptApplicable" BOOLEAN NOT NULL DEFAULT false,
    "ptAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "updatedById" TEXT,
    "updatedByEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DesignationSalary_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DesignationSalary_designation_key" ON "DesignationSalary"("designation");

-- CreateIndex
CREATE INDEX "PayrollEntry_payrollPeriodId_isVoided_idx" ON "PayrollEntry"("payrollPeriodId", "isVoided");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollEntry_payrollPeriodId_employeeId_revision_key" ON "PayrollEntry"("payrollPeriodId", "employeeId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "Payslip_payrollPeriodId_employeeId_version_key" ON "Payslip"("payrollPeriodId", "employeeId", "version");

