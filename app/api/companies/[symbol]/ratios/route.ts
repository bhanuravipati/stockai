import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getFinancialRatios, getFxRateToInr } from "@/lib/yfinance";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ symbol: string }> }
) {
  try {
    const { symbol } = await params;
    console.log(`[/api/ratios] Fetching for symbol: ${symbol}`);

    const company = await prisma.company.findUnique({ where: { symbol } });
    const exchange = company?.exchange || (symbol.includes(".") ? undefined : "NSE");

    const ratios = await getFinancialRatios(symbol, exchange);

    // These four come in the company's reporting currency; everything else is a ratio or already in rupees.
    const rate = ratios.financialCurrency ? await getFxRateToInr(ratios.financialCurrency) : null;
    const money = (value?: number) => (value == null || rate === null ? undefined : value * rate);
    return NextResponse.json({
      ratios: {
        ...ratios,
        freeCashflow: money(ratios.freeCashflow),
        operatingCashflow: money(ratios.operatingCashflow),
        totalCash: money(ratios.totalCash),
        totalDebt: money(ratios.totalDebt),
      },
    });
  } catch (error) {
    console.error("[/api/ratios] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
