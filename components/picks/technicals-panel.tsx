"use client";

import { useState } from "react";
import useSWR from "swr";
import { ChevronDownIcon } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CHART_COLORS } from "@/lib/colors";
import { formatINR } from "@/lib/format";
import type { Technicals, Timeframe } from "@/lib/picks/types";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";

const TIMEFRAMES: { id: Timeframe; label: string }[] = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];

// Each average has its own dash pattern, so colour is not the only difference.
const DASHES = ["6 3", "2 3", "10 3 2 3"];

const OUTLOOK_WORDS = { bullish: "Bullish", neutral: "Neutral", bearish: "Bearish" };

const shortDate = (value: string) => new Date(value).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
const fullDate = (value: unknown) => new Date(String(value)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const price = (value: number | null) => (value === null ? "None found" : formatINR(value));
const whole = (value: number | null) => (value === null ? "—" : String(Math.round(value)));

/** One company's price trend: a summary line, with the chart and reasons behind a button. */
export function TechnicalsPanel({ symbol }: { symbol: string }) {
  const [open, setOpen] = useState(false);
  const [timeframe, setTimeframe] = useState<Timeframe>("day");
  const { data, error, isLoading } = useSWR<Technicals>(`/api/picks/technicals?${new URLSearchParams({ symbol })}`, fetcher, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });

  if (isLoading) return <Skeleton className="h-5 w-56" />;
  if (error || !data) return <p className="text-xs text-muted-foreground">{extractErrorMessage(error, "Price trend is unavailable.")}</p>;

  const series = data.series[timeframe];
  const chartData = series.points.map((point) => ({
    date: point.date,
    close: point.close,
    ...Object.fromEntries(series.names.map((name, i) => [name, point.averages[i]])),
  }));
  const levels = [
    { name: "Support", value: data.support, at: "insideTopLeft" as const },
    { name: "Resistance", value: data.resistance, at: "insideBottomLeft" as const },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs">
          {data.outlook ? (
            <>
              Price trend: <span className="font-semibold">{OUTLOOK_WORDS[data.outlook]}</span>{" "}
              <span className="text-muted-foreground tabular-nums">({data.score} / 100)</span>
            </>
          ) : (
            <span className="text-muted-foreground">Not enough history for a price trend.</span>
          )}
        </p>
        <Button size="xs" variant="ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          Chart and reasons
          <ChevronDownIcon className={open ? "rotate-180 transition-transform" : "transition-transform"} />
        </Button>
      </div>

      {open && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Chart timeframe">
            {TIMEFRAMES.map((t) => (
              <Button key={t.id} size="xs" variant={timeframe === t.id ? "secondary" : "ghost"} aria-pressed={timeframe === t.id} onClick={() => setTimeframe(t.id)}>
                {t.label}
              </Button>
            ))}
          </div>

          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} minTickGap={40} />
              <YAxis
                domain={["auto", "auto"]}
                width={64}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => `₹${v.toLocaleString("en-IN")}`}
              />
              <Tooltip
                contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
                labelFormatter={fullDate}
                formatter={(value) => formatINR(Number(value))}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line dataKey="close" name="Price" stroke="var(--foreground)" strokeWidth={2} dot={false} isAnimationActive={false} />
              {series.names.map((name, i) => (
                <Line key={name} dataKey={name} name={`${name} average`} stroke={CHART_COLORS[i]} strokeDasharray={DASHES[i]} dot={false} isAnimationActive={false} />
              ))}
              {levels.map((level) =>
                level.value === null ? null : (
                  <ReferenceLine
                    key={level.name}
                    y={level.value}
                    ifOverflow="extendDomain"
                    stroke="var(--muted-foreground)"
                    strokeDasharray="4 4"
                    label={{ value: level.name, position: level.at, fill: "var(--muted-foreground)", fontSize: 11 }}
                  />
                ),
              )}
            </LineChart>
          </ResponsiveContainer>

          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs tabular-nums">
            {[
              ["Price", price(data.price)],
              ["Support", price(data.support)],
              ["Resistance", price(data.resistance)],
              ["RSI, daily", whole(data.rsi.daily)],
              ["RSI, weekly", whole(data.rsi.weekly)],
            ].map(([label, value]) => (
              <div key={label} className="flex gap-1.5">
                <dt className="text-muted-foreground">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          <ul className="list-disc space-y-1 pl-4 text-xs">
            {data.signals.map((signal) => (
              <li key={signal.id}>
                <span className="font-medium">{signal.label}:</span> {signal.sentence}
              </li>
            ))}
          </ul>
          {data.asOf && <p className="text-xs text-muted-foreground">Prices up to {fullDate(data.asOf)}.</p>}
        </div>
      )}
    </div>
  );
}
