"use client";

import { use } from "react";
import useSWR from "swr";
import { format } from "date-fns";
import { fetcher, extractErrorMessage } from "@/lib/swr-fetcher";
import { Skeleton } from "@/components/ui/skeleton";
import type { RowDef, StatementRow } from "@/components/company/financial-table";
import { PeriodToggleTable } from "@/components/company/period-toggle-table";
import { ConvertedNote } from "@/components/company/converted-note";
import { splitPeriods, type StatementsAnswer } from "@/lib/statements";
import { StatementSection } from "@/components/company/statement-section";
import { ProfitLossDashboard } from "@/components/company/profit-loss-dashboard";

interface IncomeStatement {
  date: string;
  periodType?: "annual" | "quarterly";
  revenue?: number;
  operatingRevenue?: number;
  grossProfit?: number;
  operatingIncome?: number;
  netIncome?: number;
  costOfRevenue?: number;
  operatingExpense?: number;
  sellingGeneralAndAdministration?: number;
  ebitda?: number;
  ebit?: number;
  normalizedEbitda?: number;
  normalizedIncome?: number;
  interestIncome?: number;
  interestExpense?: number;
  netInterestIncome?: number;
  taxProvision?: number;
  pretaxIncome?: number;
  taxRateForCalcs?: number;
  dilutedEps?: number;
  basicEps?: number;
  dilutedAverageShares?: number;
  basicAverageShares?: number;
  totalUnusualItems?: number;
  totalExpenses?: number;
  netIncomeCommonStockholders?: number;
}

interface IncomeStatementResponse extends StatementsAnswer<IncomeStatement> {
  /** Lenders and insurers: their top line is what is left after the interest they pay. */
  netRevenue?: boolean;
}

const ROWS: RowDef[] = [
  { key: "revenue", label: "Total Revenue", emphasis: true },
  { key: "costOfRevenue", label: "Cost Of Revenue" },
  { key: "grossProfit", label: "Gross Profit", emphasis: true },
  { key: "operatingExpense", label: "Operating Expense" },
  { key: "sellingGeneralAndAdministration", label: "Selling, General & Admin" },
  { key: "operatingIncome", label: "Operating Income", emphasis: true },
  { key: "interestIncome", label: "Interest Income" },
  { key: "interestExpense", label: "Interest Expense" },
  { key: "netInterestIncome", label: "Net Interest Income" },
  { key: "totalUnusualItems", label: "Total Unusual Items" },
  { key: "pretaxIncome", label: "Pretax Income", emphasis: true },
  { key: "taxProvision", label: "Tax Provision" },
  { key: "taxRateForCalcs", label: "Effective Tax Rate", format: "percent" },
  { key: "netIncome", label: "Net Income", emphasis: true },
  { key: "netIncomeCommonStockholders", label: "Net Income to Common Stockholders" },
  { key: "ebit", label: "EBIT" },
  { key: "ebitda", label: "EBITDA", emphasis: true },
  { key: "normalizedEbitda", label: "Normalized EBITDA" },
  { key: "normalizedIncome", label: "Normalized Income" },
  { key: "totalExpenses", label: "Total Expenses" },
  { key: "basicEps", label: "Basic EPS (₹)", format: "eps" },
  { key: "dilutedEps", label: "Diluted EPS (₹)", format: "eps" },
  { key: "basicAverageShares", label: "Basic Average Shares", format: "shares" },
  { key: "dilutedAverageShares", label: "Diluted Average Shares", format: "shares" },
];

/** A bank, lender or insurer has no cost of goods, and its income is counted after the interest it pays. */
const NOT_FOR_LENDERS = new Set(["revenue", "costOfRevenue", "grossProfit", "operatingIncome", "ebit", "ebitda", "normalizedEbitda"]);
const LENDER_ROWS: RowDef[] = [
  { key: "operatingRevenue", label: "Total Income (after interest paid)", emphasis: true },
  ...ROWS.filter((row) => !NOT_FOR_LENDERS.has(row.key)),
];

export default function ProfitLossPage({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) {
  const { symbol } = use(params);
  const { data, error, isLoading } = useSWR<IncomeStatementResponse>(
    `/api/companies/${symbol}/income-statement`,
    fetcher
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border bg-card p-6">
          <Skeleton className="mb-4 h-6 w-40" />
          <div className="space-y-3">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border bg-card p-6">
        <h2 className="mb-4 text-lg font-semibold">Profit & Loss Statement</h2>
        <p className="text-muted-foreground text-red-500">
          {extractErrorMessage(error, "Failed to fetch income statement")}
        </p>
      </div>
    );
  }

  const statements = data?.statements ?? [];
  const refreshing = data?.refreshing ?? false;

  if (statements.length === 0) {
    return (
      <div className="rounded-lg border bg-card p-6">
        <h2 className="mb-4 text-lg font-semibold">Profit & Loss Statement</h2>
        <p className="text-muted-foreground">
          {refreshing
            ? "Data is being synced from Yahoo Finance... Please refresh in a moment."
            : `No income statement data available for ${symbol}`}
        </p>
      </div>
    );
  }

  const netRevenue = data?.netRevenue ?? false;
  const shown = netRevenue ? LENDER_ROWS : ROWS;
  const { annual, quarterly } = splitPeriods(
    statements.map((stmt) => ({ ...stmt, periodLabel: format(new Date(stmt.date), "MMM yyyy") })),
    shown.filter((row) => row.emphasis).map((row) => row.key)
  );

  return (
    <div className="space-y-6">
      <StatementSection
        title="Profit & Loss Statement"
        note={data?.converted && <ConvertedNote converted={data.converted} />}
        table={<PeriodToggleTable annual={annual as StatementRow[]} quarterly={quarterly as StatementRow[]} rows={shown} />}
        dashboard={<ProfitLossDashboard statements={[...annual, ...quarterly]} netRevenue={netRevenue} />}
      />
    </div>
  );
}
