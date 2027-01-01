"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** Companies researched on each day of this month. */
export function UsageChart({ days, height = 200 }: { days: { day: string; companies: number }[]; height?: number }) {
  if (!days.some((d) => d.companies)) return <p className="flex items-center justify-center text-sm text-muted-foreground" style={{ height }}>No company has been researched this month yet.</p>;
  const tick = { fill: "var(--muted-foreground)", fontSize: 11 };
  return (
    <>
      <div aria-hidden>
        <ResponsiveContainer width="100%" height={height}>
          <BarChart data={days} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="day" tick={tick} axisLine={{ stroke: "var(--border)" }} tickLine={false} minTickGap={24} />
            <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} width={32} />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.5 }}
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: "var(--foreground)" }}
              itemStyle={{ color: "var(--foreground)" }}
              formatter={(value) => [value, "Companies"]}
            />
            <Bar dataKey="companies" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Companies researched each day this month</caption>
        <tbody>{days.filter((d) => d.companies).map((d) => <tr key={d.day}><th scope="row">{d.day}</th><td>{d.companies}</td></tr>)}</tbody>
      </table>
    </>
  );
}
