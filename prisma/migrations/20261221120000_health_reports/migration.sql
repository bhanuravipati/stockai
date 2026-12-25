-- Portfolio health checks, one row per run.

-- CreateTable
CREATE TABLE "HealthReport" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "health" INTEGER,
    "sentiment" TEXT NOT NULL,
    "report" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HealthReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HealthReport_companyId_createdAt_idx" ON "HealthReport"("companyId", "createdAt");

-- AddForeignKey
ALTER TABLE "HealthReport" ADD CONSTRAINT "HealthReport_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
