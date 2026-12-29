import { formatCompact, formatCr } from "@/lib/format";
import type { CalendarYear } from "@/lib/portfolio/types";
import { percent } from "@/lib/portfolio/view";

const yearLabel = (y: CalendarYear) => (y.partial ? `${y.year} so far` : y.year);

function Bars({ title, note, years, valueOf, format }: { title: string; note: string; years: CalendarYear[]; valueOf: (y: CalendarYear) => number | null; format: (n: number) => string }) {
  const max = Math.max(...years.map((y) => valueOf(y) ?? 0));
  if (!years.length || !max) return null;
  return (
    <figure className="rounded-2xl border border-r-line bg-r-raised p-5 print:break-inside-avoid">
      <figcaption><p className="font-medium text-r-ink">{title}</p><p className="text-xs text-r-soft">{note}</p></figcaption>
      <div className="mt-5 flex items-end gap-3">
        {years.map((y) => {
          const v = valueOf(y);
          return (
            <div key={y.year} className="min-w-0 flex-1 text-center" title={`${yearLabel(y)}: ${v === null ? "no figure" : format(v)}`}>
              <p className="mb-1 text-[11px] leading-tight text-r-ink tabular-nums">{v === null ? "–" : format(v)}</p>
              <div className="flex h-28 items-end justify-center border-b border-r-line">
                <div className={`w-full max-w-9 rounded-t bg-r-accent ${y.partial ? "opacity-60" : ""}`} style={{ height: `${((v ?? 0) / max) * 100}%` }} />
              </div>
              <p className="mt-1.5 text-[11px] text-r-soft">{yearLabel(y)}</p>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

/** The share and the Nifty side by side, each year, on one scale. */
function YearByYear({ years }: { years: CalendarYear[] }) {
  const shown = years.filter((y) => y.stock !== null);
  if (!shown.length) return null;
  const all = shown.flatMap((y) => [y.stock!, y.nifty ?? 0]);
  const top = Math.max(0, ...all);
  const span = top - Math.min(0, ...all) || 1;
  const bar = (v: number | null, colour: string) => (
    <div className="relative h-full w-4">
      {v !== null && (
        <div className={`absolute w-full ${v >= 0 ? "rounded-t" : "rounded-b"} ${colour}`} style={{ top: `${((top - Math.max(v, 0)) / span) * 100}%`, height: `${Math.max((Math.abs(v) / span) * 100, 1)}%` }} />
      )}
    </div>
  );
  return (
    <figure className="rounded-2xl border border-r-line bg-r-raised p-5 lg:col-span-2 print:break-inside-avoid">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span><span className="font-medium text-r-ink">Return each year against the Nifty 50</span><span className="block text-xs text-r-soft">Share price only, dividends left out</span></span>
        <span className="flex gap-4 text-xs text-r-soft">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-r-accent" /> Share</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-r-soft/50" /> Nifty 50</span>
        </span>
      </figcaption>
      <div className="mt-5 flex gap-3">
        {shown.map((y) => (
          <div key={y.year} className="min-w-0 flex-1 text-center" title={`${yearLabel(y)}: share ${percent(y.stock, true)}, Nifty ${percent(y.nifty, true)}`}>
            <div className="relative h-36">
              <span className="absolute inset-x-0 h-px bg-r-line" style={{ top: `${(top / span) * 100}%` }} aria-hidden />
              <div className="flex h-full justify-center gap-0.5">{bar(y.stock, "bg-r-accent")}{bar(y.nifty, "bg-r-soft/50")}</div>
            </div>
            <p className="mt-2 text-xs font-medium text-r-ink tabular-nums">{percent(y.stock, true)}</p>
            <p className="text-[11px] text-r-soft tabular-nums">Nifty {percent(y.nifty, true)}</p>
            <p className="mt-1 text-[11px] text-r-soft">{yearLabel(y)}</p>
          </div>
        ))}
      </div>
    </figure>
  );
}

export function RecordCharts({ years }: { years: CalendarYear[] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <YearByYear years={years} />
      <Bars title="Market value at year end" note="Estimate: the year-end price times today's number of shares" years={years} valueOf={(y) => y.marketCap} format={(n) => formatCr(Math.round(n / 1e7))} />
      <Bars title="Shares traded on an average day" note="For context. Heavy trading is neither good nor bad, so it is not scored." years={years} valueOf={(y) => y.volume} format={formatCompact} />
    </div>
  );
}
