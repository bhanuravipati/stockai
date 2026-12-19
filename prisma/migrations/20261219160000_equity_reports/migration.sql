-- Equity research reports, one row per run.

-- CreateTable
CREATE TABLE "EquityReport" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "score" INTEGER,
    "band" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "report" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EquityReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EquityReport_companyId_createdAt_idx" ON "EquityReport"("companyId", "createdAt");

-- AddForeignKey
ALTER TABLE "EquityReport" ADD CONSTRAINT "EquityReport_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
