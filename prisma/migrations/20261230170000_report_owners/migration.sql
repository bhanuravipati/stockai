-- Whose each report is. Reports from before stay with no owner, which means the product's own (lib/accounts/space.ts).
ALTER TABLE "SentimentReport" ADD COLUMN "owner" TEXT, ADD COLUMN "madeBy" TEXT;
ALTER TABLE "EquityReport" ADD COLUMN "owner" TEXT, ADD COLUMN "madeBy" TEXT;
ALTER TABLE "HealthReport" ADD COLUMN "owner" TEXT, ADD COLUMN "madeBy" TEXT;
ALTER TABLE "PickRun" ADD COLUMN "owner" TEXT, ADD COLUMN "madeBy" TEXT;
CREATE INDEX "PickRun_owner_createdAt_idx" ON "PickRun"("owner", "createdAt");
