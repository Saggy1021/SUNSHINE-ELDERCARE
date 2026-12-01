-- CreateIndex
CREATE INDEX IF NOT EXISTS "Subscription_status_startDate_endDate_idx" ON "Subscription"("status", "startDate", "endDate");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "RenewalRequest_status_createdAt_idx" ON "RenewalRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Payment_status_createdAt_idx" ON "Payment"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CareVisit_actualStart_idx" ON "CareVisit"("actualStart");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CareVisit_completedAt_idx" ON "CareVisit"("completedAt");
