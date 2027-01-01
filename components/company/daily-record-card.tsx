"use client";

import { useState } from "react";
import useSWR from "swr";
import { TrendChart } from "@/components/charts/trend-chart";
import { CHART_COLORS } from "@/lib/colors";
import { type DailyKey, type DailyRecord } from "@/lib/daily-record";
import { formatChartValue, getPeerColumn } from "@/lib/peer-columns";
import { fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";

/** What the price alone does not show: what people paid for the profit, what analysts expected, and who held the shares. */
const SHOWN: DailyKey[] = ["peRatio", "priceToBook", "forwardEps", "targetPrice", "insiderHolding", "institutionHolding"];

const long = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const short = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const withYear = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });

export function DailyRecordCard({ symbol }: { symbol: string }) {
  const { data } = useSWR<DailyRecord>(`/api/companies/${symbol}/record`, fetcher);
  const [picked, setPicked] = useState<DailyKey | null>(null);
  const keys = SHOWN.filter((key) => data?.figures[key]);
  // A company outside the saved market has no record, and nothing to say about it here.
  if (!data || !keys.length) return null;

  const key = picked && keys.includes(picked) ? picked : keys[0];
  const column = getPeerColumn(key)!;
  const say = (value: number) => formatChartValue(column, value);
  const oneYear = data.days[0].slice(0, 4) === data.days.at(-1)!.slice(0, 4);
  const points = data.days.flatMap((day, i) => {
    const value = data.figures[key]![i];
    return value === null ? [] : [{ day, value }];
  });
  const [first, last] = [points[0], points.at(-1)!];

  return (
    <section className="rounded-lg border bg-card p-6">
      <h3 className="text-lg font-semibold">Daily record</h3>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">How the company was valued on each trading day, kept by Nebulion since {long.format(new Date(data.days[0]))}.</p>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Figure to show">
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === key}
            onClick={() => setPicked(k)}
            className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", k === key ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
          >
            {getPeerColumn(k)!.label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        <p className="text-2xl font-semibold tabular-nums">{say(last.value)}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {points.length > 1
            ? `${say(first.value)} on ${long.format(new Date(first.day))}, ${say(last.value)} on ${long.format(new Date(last.day))}.`
            : `On ${long.format(new Date(last.day))}. The line begins with the second day.`}
          {data.open && last.day === data.days.at(-1) && " The market is still open on the last day, so its figure can change."}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{column.about}.</p>
      </div>

      {points.length > 1 && (
        <div className="mt-4">
          <TrendChart
            fit
            data={points.map((p) => ({ period: (oneYear ? short : withYear).format(new Date(p.day)), value: p.value }))}
            xKey="period"
            series={[{ key: "value", label: column.label, color: CHART_COLORS[0] }]}
            valueFormatter={say}
          />
          <p className="mt-2 text-xs text-muted-foreground">Days when Nebulion was not running are missing.</p>
        </div>
      )}
    </section>
  );
}
