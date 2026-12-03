-- CreateTable
CREATE TABLE IF NOT EXISTS "RenewalReminderLog" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "triggerType" TEXT NOT NULL,
    "recipientRole" TEXT NOT NULL,
    "recipientEmail" TEXT,
    "cycleEndDate" TEXT NOT NULL,
    "autoCycleKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "providerName" TEXT,
    "providerMessageId" TEXT,
    "providerResponse" TEXT,
    "error" TEXT,
    "triggeredById" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RenewalReminderLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "RenewalReminderLog_autoCycleKey_key" ON "RenewalReminderLog"("autoCycleKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RenewalReminderLog_subscriptionId_cycleEndDate_idx" ON "RenewalReminderLog"("subscriptionId", "cycleEndDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RenewalReminderLog_userId_createdAt_idx" ON "RenewalReminderLog"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RenewalReminderLog_status_sentAt_idx" ON "RenewalReminderLog"("status", "sentAt" DESC);

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RenewalReminderLog_subscriptionId_fkey') THEN
    ALTER TABLE "RenewalReminderLog" ADD CONSTRAINT "RenewalReminderLog_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RenewalReminderLog_userId_fkey') THEN
    ALTER TABLE "RenewalReminderLog" ADD CONSTRAINT "RenewalReminderLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RenewalReminderLog_triggeredById_fkey') THEN
    ALTER TABLE "RenewalReminderLog" ADD CONSTRAINT "RenewalReminderLog_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
