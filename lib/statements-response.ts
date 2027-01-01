/** What the three statement routes answer with. Server only. */
import { NextResponse } from "next/server";
import { CURRENCY_UNKNOWN, rupeeAnswer, rupeeRate } from "@/lib/statements";
import { getCompanyInfo, getFinancialRatios, getFxRateToInr, getIncomeStatement, type IncomeStatementPeriod } from "@/lib/yfinance";

const yahoo = { getCompanyInfo, getFinancialRatios, getFxRateToInr, getIncomeStatement };

/** `income` saves a request where the route already has it. */
export async function statementsResponse<T extends { date: string; periodType: "annual" | "quarterly" }>(
  rows: T[],
  { symbol, exchange, income, more }: { symbol: string; exchange?: string; income?: IncomeStatementPeriod[]; more?: Record<string, unknown> }
) {
  if (!rows.length) return NextResponse.json({ statements: [], refreshing: true });
  const answer = rupeeAnswer(rows, await rupeeRate(yahoo, symbol, exchange, income));
  return answer ? NextResponse.json({ ...answer, ...more }) : NextResponse.json({ error: CURRENCY_UNKNOWN }, { status: 503 });
}
