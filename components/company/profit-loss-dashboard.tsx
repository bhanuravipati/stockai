import { TrendChart } from "@/components/charts/trend-chart";
import { CompositionBars } from "@/components/company/composition-bars";
import { KpiStat } from "@/components/company/kpi-stat";
import { formatCr } from "@/lib/format";
import { CHART_COLORS } from "@/lib/colors";
import { forTrend } from "@/lib/statements";

interface IncomeStatementPeriod {
  periodLabel: string;
  periodType?: "annual" | "quarterly";
  revenue?: number;
  operatingRevenue?: number;
  grossProfit?: number;
  operatingIncome?: number;
  netIncome?: number;
  costOfRevenue?: number;
  operatingExpense?: number;
  ebitda?: number;
  pretaxIncome?: number;
  taxProvision?: number;
  dilutedEps?: number;
  basicEps?: number;
}

/** A figure Yahoo does not give is a dash, never ₹0. */
const cr = (value?: number | null) => formatCr(value == null ? null : value / 1e7);

function pctChange(current?: number | null, previous?: number | null): number | null {
  if (current == null || previous == null || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

const share = (part?: number, whole?: number) => (whole && part != null ? (part / whole) * 100 : null);

export function ProfitLossDashboard({ statements: given, netRevenue = false }: { statements: IncomeStatementPeriod[]; netRevenue?: boolean }) {
  // Lenders and insurers: income after the interest they pay, and profit before tax, as they have no EBITDA.
  const statements = netRevenue ? given.map((s) => ({ ...s, revenue: s.operatingRevenue, ebitda: s.pretaxIncome })) : given;
  const income = netRevenue ? "Income" : "Revenue";
  const middle = netRevenue ? "Profit Before Tax" : "EBITDA";
  if (statements.length === 0) {
    return <p className="text-sm text-muted-foreground">No data available for this period.</p>;
  }

  const statementsForTrend = forTrend(statements);

  const latest = statementsForTrend[statementsForTrend.length - 1];
  const previous = statementsForTrend.length > 1 ? statementsForTrend[statementsForTrend.length - 2] : undefined;

  const trendData = statementsForTrend.map((s) => ({
    period: s.periodLabel,
    [income]: s.revenue ?? null,
    [middle]: s.ebitda ?? null,
    "Net Income": s.netIncome ?? null,
  }));

  const marginData = statementsForTrend.map((s) => ({
    period: s.periodLabel,
    "Gross Margin": share(s.grossProfit, s.revenue),
    "Operating Margin": share(s.operatingIncome, s.revenue),
    "Net Margin": share(s.netIncome, s.revenue),
  }));

  const epsData = statementsForTrend.map((s) => ({
    period: s.periodLabel,
    "Basic EPS": s.basicEps ?? null,
    "Diluted EPS": s.dilutedEps ?? null,
  }));

  const revenue = latest.revenue ?? 0;
  const accountedFor =
    (latest.costOfRevenue ?? 0) + (latest.operatingExpense ?? 0) + (latest.taxProvision ?? 0) + (latest.netIncome ?? 0);
  const other = Math.max(revenue - accountedFor, 0);

  const compositionRows = [
    ...(netRevenue ? [] : [{ label: "Cost of Revenue", value: latest.costOfRevenue ?? 0, color: CHART_COLORS[5] }]),
    ...(netRevenue && latest.operatingExpense == null ? [] : [{ label: "Operating Expense", value: latest.operatingExpense ?? 0, color: CHART_COLORS[7] }]),
    { label: "Tax Provision", value: latest.taxProvision ?? 0, color: CHART_COLORS[2] },
    { label: "Net Income", value: latest.netIncome ?? 0, color: CHART_COLORS[3] },
    ...(other > 0 ? [{ label: netRevenue ? "Running costs, claims and bad loans" : "Other", value: other, color: "var(--muted-foreground)" }] : []),
  ];

  return (
    <div className="space-y-8">
      <div>
        <h3 className="mb-3 text-sm font-medium text-muted-foreground">Latest period · {latest.periodLabel}</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <KpiStat
            label={netRevenue ? "Income (after interest paid)" : "Revenue"}
            value={cr(latest.revenue)}
            delta={pctChange(latest.revenue, previous?.revenue)}
          />
          <KpiStat
            label="Net Income"
            value={cr(latest.netIncome)}
            delta={pctChange(latest.netIncome, previous?.netIncome)}
          />
          <KpiStat
            label={middle}
            value={cr(latest.ebitda)}
            delta={pctChange(latest.ebitda, previous?.ebitda)}
          />
          <KpiStat
            label="Diluted EPS (₹)"
            value={latest.dilutedEps != null ? latest.dilutedEps.toFixed(2) : "—"}
            delta={pctChange(latest.dilutedEps, previous?.dilutedEps)}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-4">
          <h3 className="mb-3 text-sm font-medium text-foreground">{income}, {middle} & Net Income</h3>
          <TrendChart
            data={trendData}
            xKey="period"
            series={[
              { key: income, label: income, color: CHART_COLORS[0] },
              { key: middle, label: middle, color: CHART_COLORS[2] },
              { key: "Net Income", label: "Net Income", color: CHART_COLORS[3] },
            ]}
            valueFormatter={(v) => formatCr(v / 1e7)}
          />
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <h3 className="mb-3 text-sm font-medium text-foreground">Margin Trend</h3>
          <TrendChart
            data={marginData}
            xKey="period"
            series={[
              ...(netRevenue
                ? []
                : [
                    { key: "Gross Margin", label: "Gross Margin", color: CHART_COLORS[0] },
                    { key: "Operating Margin", label: "Operating Margin", color: CHART_COLORS[2] },
                  ]),
              { key: "Net Margin", label: "Net Margin", color: CHART_COLORS[3] },
            ]}
            valueFormatter={(v) => `${v.toFixed(1)}%`}
          />
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <h3 className="mb-3 text-sm font-medium text-foreground">EPS Trend</h3>
          <TrendChart
            data={epsData}
            xKey="period"
            series={[
              { key: "Basic EPS", label: "Basic EPS", color: CHART_COLORS[0] },
              { key: "Diluted EPS", label: "Diluted EPS", color: CHART_COLORS[4] },
            ]}
            valueFormatter={(v) => `₹${v.toFixed(2)}`}
          />
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <h3 className="mb-3 text-sm font-medium text-foreground">Where the {income} Went · {latest.periodLabel}</h3>
          <CompositionBars rows={compositionRows} total={revenue} />
        </div>
      </div>
    </div>
  );
}
