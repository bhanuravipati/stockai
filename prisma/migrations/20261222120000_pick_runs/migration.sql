-- CreateTable
CREATE TABLE "PickRun" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "items" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "PickRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickResearch" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "instructionsKey" TEXT NOT NULL,
    "output" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PickResearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickReport" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "score" INTEGER,
    "verdict" TEXT NOT NULL,
    "price" DOUBLE PRECISION,
    "nifty" DOUBLE PRECISION,
    "report" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PickReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PickResearch_companyId_instructionsKey_createdAt_idx" ON "PickResearch"("companyId", "instructionsKey", "createdAt");

-- CreateIndex
CREATE INDEX "PickReport_companyId_createdAt_idx" ON "PickReport"("companyId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PickReport_runId_companyId_key" ON "PickReport"("runId", "companyId");

-- AddForeignKey
ALTER TABLE "PickResearch" ADD CONSTRAINT "PickResearch_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickReport" ADD CONSTRAINT "PickReport_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PickRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickReport" ADD CONSTRAINT "PickReport_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

