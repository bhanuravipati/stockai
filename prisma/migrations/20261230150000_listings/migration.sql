-- CreateTable
CREATE TABLE "Listing" (
    "symbol" TEXT NOT NULL,
    "yahooTicker" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "previousName" TEXT,
    "exchange" TEXT NOT NULL,
    "sector" TEXT,
    "marketCap" DOUBLE PRECISION NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Listing_pkey" PRIMARY KEY ("symbol")
);
