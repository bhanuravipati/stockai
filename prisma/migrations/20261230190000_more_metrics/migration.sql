-- AlterTable
ALTER TABLE "ScreenerMetric" ADD COLUMN "summary" JSONB, ADD COLUMN "yearly" JSONB, ADD COLUMN "statementRate" DOUBLE PRECISION;

-- Cash flow now comes from the statements. The old figures were often wrong, so both refreshes are made due.
UPDATE "ScreenerMetric" SET "operatingCashFlow" = NULL, "freeCashFlow" = NULL, "growthUpdatedAt" = NULL, "fundamentalsUpdatedAt" = '2026-01-01';
