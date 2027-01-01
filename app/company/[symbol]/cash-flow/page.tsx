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
import { CashFlowDashboard } from "@/components/company/cash-flow-dashboard";

interface CashFlowStatement {
  date: string;
  periodType?: "annual" | "quarterly";
  operatingCashFlow?: number;
  investingCashFlow?: number;
  financingCashFlow?: number;
  freeCashFlow?: number;
  capitalExpenditure?: number;
  endCashPosition?: number;
  beginningCashPosition?: number;
  changesInCash?: number;
  repurchaseOfCapitalStock?: number;
  issuanceOfCapitalStock?: number;
  cashDividendsPaid?: number;
  repaymentOfDebt?: number;
  issuanceOfDebt?: number;
  depreciationAndAmortization?: number;
  stockBasedCompensation?: number;
  changeInWorkingCapital?: number;
  interestPaidSupplementalData?: number;
  incomeTaxPaidSupplementalData?: number;
}

type CashFlowResponse = StatementsAnswer<CashFlowStatement>;

const ROWS: RowDef[] = [
  { key: "operatingCashFlow", label: "Operating Cash Flow", emphasis: true },
  { key: "investingCashFlow", label: "Investing Cash Flow", emphasis: true },
  { key: "financingCashFlow", label: "Financing Cash Flow", emphasis: true },
  { key: "freeCashFlow", label: "Free Cash Flow", emphasis: true },
  { key: "capitalExpenditure", label: "Capital Expenditure" },
  { key: "depreciationAndAmortization", label: "Depreciation & Amortization" },
  { key: "stockBasedCompensation", label: "Stock Based Compensation" },
  { key: "changeInWorkingCapital", label: "Change in Working Capital" },
  { key: "repurchaseOfCapitalStock", label: "Repurchase of Capital Stock" },
  { key: "issuanceOfCapitalStock", label: "Issuance of Capital Stock" },
  { key: "cashDividendsPaid", label: "Cash Dividends Paid" },
  { key: "repaymentOfDebt", label: "Repayment of Debt" },
  { key: "issuanceOfDebt", label: "Issuance of Debt" },
  { key: "beginningCashPosition", label: "Beginning Cash Position" },
  { key: "endCashPosition", label: "Ending Cash Position", emphasis: true },
  { key: "changesInCash", label: "Change in Cash" },
  { key: "interestPaidSupplementalData", label: "Interest Paid" },
  { key: "incomeTaxPaidSupplementalData", label: "Income Tax Paid" },
];

export default function CashFlowPage({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) {
  const { symbol } = use(params);
  const { data, error, isLoading } = useSWR<CashFlowResponse>(
    `/api/companies/${symbol}/cash-flow`,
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
        <h2 className="mb-4 text-lg font-semibold">Cash Flow Statement</h2>
        <p className="text-muted-foreground text-red-500">
          {extractErrorMessage(error, "Failed to fetch cash flow statement")}
        </p>
      </div>
    );
  }

  const statements = data?.statements ?? [];
  const refreshing = data?.refreshing ?? false;

  if (statements.length === 0) {
    return (
      <div className="rounded-lg border bg-card p-6">
        <h2 className="mb-4 text-lg font-semibold">Cash Flow Statement</h2>
        <p className="text-muted-foreground">
          {refreshing
            ? "Data is being synced from Yahoo Finance... Please refresh in a moment."
            : `No cash flow data available for ${symbol}`}
        </p>
      </div>
    );
  }

  const { annual, quarterly } = splitPeriods(
    statements.map((stmt) => ({ ...stmt, periodLabel: format(new Date(stmt.date), "MMM yyyy") })),
    ROWS.filter((row) => row.emphasis).map((row) => row.key)
  );

  return (
    <div className="space-y-6">
      <StatementSection
        title="Cash Flow Statement"
        note={data?.converted && <ConvertedNote converted={data.converted} />}
        table={<PeriodToggleTable annual={annual as StatementRow[]} quarterly={quarterly as StatementRow[]} rows={ROWS} />}
        dashboard={<CashFlowDashboard statements={[...annual, ...quarterly]} />}
      />
    </div>
  );
}
