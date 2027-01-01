-- CreateTable
CREATE TABLE "MarketDay" (
    "day" DATE NOT NULL,
    "settled" BOOLEAN NOT NULL,
    "companies" INTEGER NOT NULL,
    "savedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketDay_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "DailyFigure" (
    "symbol" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "price" REAL,
    "marketCap" REAL,
    "peRatio" REAL,
    "priceToBook" REAL,
    "evToEbitda" REAL,
    "dividendYield" REAL,
    "trailingEps" REAL,
    "forwardEps" REAL,
    "targetPrice" REAL,
    "analysts" REAL,
    "roe" REAL,
    "roce" REAL,
    "debtToEquity" REAL,
    "revenueGrowth" REAL,
    "earningsGrowth" REAL,
    "insiderHolding" REAL,
    "institutionHolding" REAL,

    CONSTRAINT "DailyFigure_pkey" PRIMARY KEY ("symbol","day")
);

-- CreateIndex
CREATE INDEX "DailyFigure_day_idx" ON "DailyFigure"("day");

-- AddForeignKey
ALTER TABLE "DailyFigure" ADD CONSTRAINT "DailyFigure_day_fkey" FOREIGN KEY ("day") REFERENCES "MarketDay"("day") ON DELETE RESTRICT ON UPDATE CASCADE;
