-- AlterTable
ALTER TABLE "EmployeeLeaveRequest" ADD COLUMN     "leaveCategory" TEXT NOT NULL DEFAULT 'CASUAL';

-- CreateTable
CREATE TABLE "PayrollPolicy" (
    "id" TEXT NOT NULL,
    "policyKey" TEXT NOT NULL DEFAULT 'DEFAULT',
    "companyName" TEXT NOT NULL DEFAULT 'SUNSHINE ELDERCARE',
    "companyLegalName" TEXT NOT NULL DEFAULT 'Sunshine Eldercare Private Limited',
    "companyAddress" TEXT NOT NULL DEFAULT 'Salt Lake Sector 5, Kolkata, West Bengal - 700091',
    "contactEmail" TEXT NOT NULL DEFAULT 'info.sunshineeldercare@gmail.com',
    "senderEmail" TEXT NOT NULL DEFAULT 'info.sunshineeldercare@gmail.com',
    "weeklyOffDays" JSONB NOT NULL DEFAULT '[0]',
    "lwpDeductionBasis" TEXT NOT NULL DEFAULT 'CALENDAR_DAYS',
    "defaultClPerYear" INTEGER NOT NULL DEFAULT 6,
    "defaultSlPerYear" INTEGER NOT NULL DEFAULT 6,
    "defaultElPerYear" INTEGER NOT NULL DEFAULT 12,
    "unapprovedAbsenceRule" TEXT NOT NULL DEFAULT 'REQUIRE_REVIEW',
    "defaultPayslipNote" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollHoliday" (
    "id" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "isPaid" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollHoliday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeSalaryStructure" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "department" TEXT,
    "dateOfJoining" TIMESTAMP(3),
    "employmentType" TEXT NOT NULL DEFAULT 'FULL_TIME_MONTHLY',
    "payBasis" TEXT NOT NULL DEFAULT 'MONTHLY_FIXED',
    "bankName" TEXT,
    "accountHolderName" TEXT,
    "accountNumber" TEXT,
    "ifscCode" TEXT,
    "upiId" TEXT,
    "panNumber" TEXT,
    "paymentPreference" TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
    "basicSalary" DECIMAL(12,2) NOT NULL,
    "hra" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "conveyanceAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "medicalAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "specialAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otherAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grossMonthlySalary" DECIMAL(12,2) NOT NULL,
    "pfApplicable" BOOLEAN NOT NULL DEFAULT false,
    "pfEmployeeAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "pfEmployerAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "esiApplicable" BOOLEAN NOT NULL DEFAULT false,
    "esiEmployeeAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "esiEmployerAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "ptApplicable" BOOLEAN NOT NULL DEFAULT false,
    "ptAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tdsApplicable" BOOLEAN NOT NULL DEFAULT false,
    "tdsAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "paidLeaveQuotaAnnual" INTEGER NOT NULL DEFAULT 24,
    "weeklyOffOverride" JSONB,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeSalaryStructure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryRevision" (
    "id" TEXT NOT NULL,
    "salaryStructureId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "previousGross" DECIMAL(12,2),
    "newGross" DECIMAL(12,2) NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "componentsSnapshot" JSONB NOT NULL,
    "changedById" TEXT,
    "changedByEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalaryRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollPeriod" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "monthKey" TEXT NOT NULL,
    "periodLabel" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "totalCalendarDays" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "policySnapshot" JSONB,
    "totalEmployees" INTEGER NOT NULL DEFAULT 0,
    "totalGrossPay" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalDeductions" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalNetPay" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalPaidAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "preparedById" TEXT,
    "preparedAt" TIMESTAMP(3),
    "submittedForApprovalById" TEXT,
    "submittedForApprovalAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvalNotes" TEXT,
    "lockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollEntry" (
    "id" TEXT NOT NULL,
    "payrollPeriodId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "salaryStructureId" TEXT,
    "calendarDays" INTEGER NOT NULL DEFAULT 30,
    "presentDays" INTEGER NOT NULL DEFAULT 0,
    "weeklyOffDays" INTEGER NOT NULL DEFAULT 0,
    "holidayDays" INTEGER NOT NULL DEFAULT 0,
    "paidLeaveDays" INTEGER NOT NULL DEFAULT 0,
    "unpaidLeaveDays" INTEGER NOT NULL DEFAULT 0,
    "pendingLeaveDays" INTEGER NOT NULL DEFAULT 0,
    "unapprovedAbsenceDays" INTEGER NOT NULL DEFAULT 0,
    "reviewedUnapprovedDeductDays" INTEGER NOT NULL DEFAULT 0,
    "totalPayableDays" INTEGER NOT NULL DEFAULT 30,
    "totalDutyMinutes" INTEGER NOT NULL DEFAULT 0,
    "attendanceReviewed" BOOLEAN NOT NULL DEFAULT false,
    "attendanceReviewNotes" TEXT,
    "perDayRate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "basicSalary" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "hra" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "conveyanceAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "medicalAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "specialAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otherAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "overtimeAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "extraDutyAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "bonusAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "incentiveAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "arrearsAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "reimbursementAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otherEarningsAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "lwpDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "pfDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "esiDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "ptDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "tdsDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "advanceDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "loanDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "penaltyDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otherDeduction" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grossSalary" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "totalDeductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "netPay" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "isLocked" BOOLEAN NOT NULL DEFAULT false,
    "approvedSnapshot" JSONB,
    "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "balanceAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollAdjustment" (
    "id" TEXT NOT NULL,
    "payrollEntryId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "isPostApproval" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdByEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payslip" (
    "id" TEXT NOT NULL,
    "payrollEntryId" TEXT NOT NULL,
    "payrollPeriodId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "snapshotData" JSONB NOT NULL,
    "generatedById" TEXT,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "emailStatus" TEXT NOT NULL DEFAULT 'NOT_SENT',
    "emailRecipient" TEXT,
    "lastEmailSentAt" TIMESTAMP(3),
    "lastEmailError" TEXT,
    "emailSentCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payslip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayslipEmailLog" (
    "id" TEXT NOT NULL,
    "payslipId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "messageId" TEXT,
    "errorMessage" TEXT,
    "sentById" TEXT,
    "sentByEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayslipEmailLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryPayment" (
    "id" TEXT NOT NULL,
    "payrollEntryId" TEXT NOT NULL,
    "payrollPeriodId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paymentDate" TIMESTAMP(3) NOT NULL,
    "paymentMode" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "remarks" TEXT,
    "recordedById" TEXT,
    "recordedByEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalaryPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollAuditLog" (
    "id" TEXT NOT NULL,
    "payrollPeriodId" TEXT,
    "payrollEntryId" TEXT,
    "employeeId" TEXT,
    "actorUserId" TEXT NOT NULL,
    "actorEmail" TEXT,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayrollAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PayrollPolicy_policyKey_key" ON "PayrollPolicy"("policyKey");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollHoliday_dateKey_key" ON "PayrollHoliday"("dateKey");

-- CreateIndex
CREATE INDEX "PayrollHoliday_year_month_idx" ON "PayrollHoliday"("year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeSalaryStructure_employeeId_key" ON "EmployeeSalaryStructure"("employeeId");

-- CreateIndex
CREATE INDEX "EmployeeSalaryStructure_isActive_idx" ON "EmployeeSalaryStructure"("isActive");

-- CreateIndex
CREATE INDEX "SalaryRevision_employeeId_effectiveFrom_idx" ON "SalaryRevision"("employeeId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollPeriod_monthKey_key" ON "PayrollPeriod"("monthKey");

-- CreateIndex
CREATE INDEX "PayrollPeriod_status_idx" ON "PayrollPeriod"("status");

-- CreateIndex
CREATE INDEX "PayrollPeriod_year_month_idx" ON "PayrollPeriod"("year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollPeriod_year_month_key" ON "PayrollPeriod"("year", "month");

-- CreateIndex
CREATE INDEX "PayrollEntry_employeeId_idx" ON "PayrollEntry"("employeeId");

-- CreateIndex
CREATE INDEX "PayrollEntry_paymentStatus_idx" ON "PayrollEntry"("paymentStatus");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollEntry_payrollPeriodId_employeeId_key" ON "PayrollEntry"("payrollPeriodId", "employeeId");

-- CreateIndex
CREATE INDEX "PayrollAdjustment_payrollEntryId_idx" ON "PayrollAdjustment"("payrollEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "Payslip_payrollEntryId_key" ON "Payslip"("payrollEntryId");

-- CreateIndex
CREATE UNIQUE INDEX "Payslip_referenceNumber_key" ON "Payslip"("referenceNumber");

-- CreateIndex
CREATE INDEX "Payslip_employeeId_idx" ON "Payslip"("employeeId");

-- CreateIndex
CREATE INDEX "Payslip_monthKey_idx" ON "Payslip"("monthKey");

-- CreateIndex
CREATE UNIQUE INDEX "Payslip_payrollPeriodId_employeeId_key" ON "Payslip"("payrollPeriodId", "employeeId");

-- CreateIndex
CREATE INDEX "PayslipEmailLog_payslipId_createdAt_idx" ON "PayslipEmailLog"("payslipId", "createdAt");

-- CreateIndex
CREATE INDEX "PayslipEmailLog_employeeId_idx" ON "PayslipEmailLog"("employeeId");

-- CreateIndex
CREATE INDEX "SalaryPayment_payrollEntryId_idx" ON "SalaryPayment"("payrollEntryId");

-- CreateIndex
CREATE INDEX "SalaryPayment_employeeId_paymentDate_idx" ON "SalaryPayment"("employeeId", "paymentDate");

-- CreateIndex
CREATE INDEX "PayrollAuditLog_payrollPeriodId_createdAt_idx" ON "PayrollAuditLog"("payrollPeriodId", "createdAt");

-- CreateIndex
CREATE INDEX "PayrollAuditLog_employeeId_createdAt_idx" ON "PayrollAuditLog"("employeeId", "createdAt");

-- AddForeignKey
ALTER TABLE "EmployeeSalaryStructure" ADD CONSTRAINT "EmployeeSalaryStructure_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryRevision" ADD CONSTRAINT "SalaryRevision_salaryStructureId_fkey" FOREIGN KEY ("salaryStructureId") REFERENCES "EmployeeSalaryStructure"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryRevision" ADD CONSTRAINT "SalaryRevision_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollEntry" ADD CONSTRAINT "PayrollEntry_payrollPeriodId_fkey" FOREIGN KEY ("payrollPeriodId") REFERENCES "PayrollPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollEntry" ADD CONSTRAINT "PayrollEntry_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollAdjustment" ADD CONSTRAINT "PayrollAdjustment_payrollEntryId_fkey" FOREIGN KEY ("payrollEntryId") REFERENCES "PayrollEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_payrollEntryId_fkey" FOREIGN KEY ("payrollEntryId") REFERENCES "PayrollEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_payrollPeriodId_fkey" FOREIGN KEY ("payrollPeriodId") REFERENCES "PayrollPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payslip" ADD CONSTRAINT "Payslip_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayslipEmailLog" ADD CONSTRAINT "PayslipEmailLog_payslipId_fkey" FOREIGN KEY ("payslipId") REFERENCES "Payslip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryPayment" ADD CONSTRAINT "SalaryPayment_payrollEntryId_fkey" FOREIGN KEY ("payrollEntryId") REFERENCES "PayrollEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryPayment" ADD CONSTRAINT "SalaryPayment_payrollPeriodId_fkey" FOREIGN KEY ("payrollPeriodId") REFERENCES "PayrollPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryPayment" ADD CONSTRAINT "SalaryPayment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollAuditLog" ADD CONSTRAINT "PayrollAuditLog_payrollPeriodId_fkey" FOREIGN KEY ("payrollPeriodId") REFERENCES "PayrollPeriod"("id") ON DELETE SET NULL ON UPDATE CASCADE;

