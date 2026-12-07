-- AlterTable
ALTER TABLE "AttendanceCorrectionLog"
ADD COLUMN IF NOT EXISTS "dateKey" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AttendanceCorrectionLog_employeeId_dateKey_idx" ON "AttendanceCorrectionLog"("employeeId", "dateKey");

-- CreateTable
CREATE TABLE IF NOT EXISTS "EmployeeAttendanceOverride" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "leaveCategory" TEXT,
    "checkInTime" TIMESTAMP(3),
    "checkOutTime" TIMESTAMP(3),
    "dutyMinutes" INTEGER,
    "reason" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "updatedByEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeAttendanceOverride_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeAttendanceOverride_employeeId_dateKey_key" ON "EmployeeAttendanceOverride"("employeeId", "dateKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmployeeAttendanceOverride_employeeId_dateKey_idx" ON "EmployeeAttendanceOverride"("employeeId", "dateKey");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EmployeeAttendanceOverride_employeeId_fkey') THEN
    ALTER TABLE "EmployeeAttendanceOverride" ADD CONSTRAINT "EmployeeAttendanceOverride_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
