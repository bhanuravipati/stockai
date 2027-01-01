-- Monthly limits on AI research, and pausing one person (lib/accounts/usage.ts). Only adds.
ALTER TABLE "User" ADD COLUMN "pausedAt" TIMESTAMP(3);
ALTER TABLE "Organization" ADD COLUMN "monthlyLimit" INTEGER;
CREATE TABLE "Limits" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "organization" INTEGER NOT NULL,
    "person" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    CONSTRAINT "Limits_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Usage" (
    "id" TEXT NOT NULL,
    "owner" TEXT,
    "madeBy" TEXT,
    "kind" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Usage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Usage_ref_symbol_key" ON "Usage"("ref", "symbol");
CREATE INDEX "Usage_createdAt_idx" ON "Usage"("createdAt");
CREATE INDEX "Usage_owner_createdAt_idx" ON "Usage"("owner", "createdAt");
