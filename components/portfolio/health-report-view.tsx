"use client";

import { useEffect, useRef } from "react";
import { AlertTriangleIcon, ArrowUpRightIcon, ChevronDownIcon, EyeIcon, ShieldAlertIcon, TrendingUpIcon } from "lucide-react";
import { Meter, SentimentPill } from "@/components/portfolio/parts";
import { RecordCharts } from "@/components/portfolio/record-charts";
import { TONE } from "@/components/research/tone";
import { formatCr, formatINR } from "@/lib/format";
import { SEGMENTS } from "@/lib/portfolio/segments";
import type { HealthReport, Point } from "@/lib/portfolio/types";
import { CONFIDENCE_LABEL, dayMonth, evidenceLabels, halvesInWords, percent, POINTS_LABEL, toneOfHealth, toneOfPoints } from "@/lib/portfolio/view";

export interface PastCheck { createdAt: string; health: number | null; sentiment: string }

const segmentOf = new Map(SEGMENTS.map((s) => [s.id, s]));
const crores = (rupees: number | null) => (rupees === null ? "–" : formatCr(Math.round(rupees / 1e7)));

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-r-line pb-2">
        <h2 className="font-display text-2xl font-semibold tracking-tight">{title}</h2>
        {note && <p className="text-xs text-r-soft">{note}</p>}
      </header>
      {children}
    </section>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-r-line bg-r-raised">
      <table className="w-full text-sm">
        <thead><tr className="text-xs text-r-soft">{head.map((h, i) => <th key={h} className={`px-4 py-3 font-medium whitespace-nowrap ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
const Cell = ({ children, strong }: { children: React.ReactNode; strong?: boolean }) => (
  <td className={`px-4 py-2.5 text-right whitespace-nowrap tabular-nums ${strong ? "font-semibold" : ""}`}>{children}</td>
);

/** A finished health check. All model and web text is shown as plain text. */
export function HealthReportView({ report, history }: { report: HealthReport; history: PastCheck[] }) {
  const root = useRef<HTMLDivElement>(null);
  // Paper has no way to open a card, so printing opens them all and then puts them back.
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      opened = [...(root.current?.querySelectorAll<HTMLDetailsElement>("details:not([open])") ?? [])];
      opened.forEach((d) => (d.open = true));
    };
    const after = () => opened.forEach((d) => (d.open = false));
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);

  const { narrative: story, figures } = report;
  const sourceNumber = new Map(report.sources.map((s, i) => [s.id, i + 1]));
  const labels = evidenceLabels(report);
  const events = [...report.events].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const past = history.slice(1, 6).filter((h) => h.health !== null);

  const cites = (ids: string[]) => (
    <span className="text-[11px] whitespace-nowrap text-r-soft">
      {ids.flatMap((id) => sourceNumber.get(id) ?? []).map((n) => <a key={n} href={`#source-${n}`} aria-label={`Source ${n}`} className="mr-1 rounded bg-r-accent/10 px-1.5 py-0.5 font-mono text-r-accent hover:underline">{n}</a>)}
    </span>
  );
  const basis = (point: Point) => (
    <p className="mt-2 text-xs leading-relaxed text-r-soft">
      Based on {point.basedOn.map((id, i) => <span key={id}>{i > 0 && ", "}<a href={`#evidence-${id}`} className="underline decoration-r-soft/40 underline-offset-2 hover:text-r-accent">{labels.get(id) ?? "the evidence"}</a></span>)}
    </p>
  );
  const pointList = (points: Point[], empty: string) =>
    points.length ? (
      <ul className="space-y-5">
        {points.map((p, i) => <li key={i}><p className="font-medium">{p.title}</p><p className="mt-0.5 text-[15px] leading-relaxed text-r-ink/85">{p.text}</p>{basis(p)}</li>)}
      </ul>
    ) : <p className="text-sm text-r-soft">{empty}</p>;
  const chapters = [["What happened", story.past], ["What is going on now", story.now], ["Where it is heading", story.next]] as const;

  return (
    <div ref={root} className="space-y-12 text-r-ink">
      <header className="grid gap-8 rounded-3xl border border-r-line bg-r-raised p-6 md:p-10 lg:grid-cols-[1.4fr_1fr] lg:gap-14">
        <div className="space-y-5">
          <div>
            <h1 className="font-display text-4xl leading-[1.05] font-semibold tracking-tight md:text-5xl">{report.companyName}</h1>
            <p className="mt-2 text-sm text-r-soft">
              <span className="font-mono text-r-ink">{report.symbol}</span> · {[report.exchange, report.industry ?? report.sector].filter(Boolean).join(" · ")} · {formatINR(report.price)} · {crores(report.marketCap)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <SentimentPill sentiment={report.sentiment} large />
            <span className="text-sm text-r-soft">{CONFIDENCE_LABEL[report.confidence]}</span>
          </div>
          {story.headline && <p className="max-w-prose font-display text-xl leading-snug">{story.headline.text}</p>}
          {report.sentiment === "not_enough_data" && <p className="max-w-prose text-sm text-r-soft">Too little about the present could be confirmed to give a sentiment. What was found is below.</p>}
          {report.cappedByRedFlag && <p className="max-w-prose text-sm text-r-bad">The score alone would be bullish. A serious problem holds the sentiment at neutral.</p>}
        </div>
        <div className="space-y-5">
          <p className="flex items-baseline gap-2">
            <span className={`font-display text-7xl leading-none font-semibold tabular-nums ${TONE[toneOfHealth(report.health)].text}`}>{report.health ?? "–"}</span>
            <span className="text-sm text-r-soft">health out of 100</span>
          </p>
          <Meter label="Now and next" score={report.nowScore} note="News, plans, economy, industry. Counts for 70 of 100." />
          <Meter label="Record so far" score={report.recordScore} note="Peers and fundamentals. Counts for 30 of 100." />
          <p className="text-sm">{halvesInWords(report)}</p>
          <p className="text-xs text-r-soft">
            Checked {dayMonth(report.createdAt.slice(0, 10))}.{past.length > 0 && ` Earlier: ${past.map((h) => `${h.health} on ${dayMonth(h.createdAt.slice(0, 10))}`).join(", ")}.`}
          </p>
        </div>
      </header>

      {report.redFlags.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-r-bad/30 bg-r-bad/[0.07] p-6">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold"><ShieldAlertIcon className="size-5 text-r-bad" aria-hidden /> Serious problems</h2>
          <ul className="space-y-2 text-[15px] leading-relaxed">{report.redFlags.map((f, i) => <li key={i} id={`evidence-flag_${i + 1}`} className="scroll-mt-24">{f.detail} {cites(f.sourceIds)}</li>)}</ul>
        </section>
      )}

      {chapters.some(([, p]) => p) && (
        <Section title="The story">
          <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr_1.3fr]">
            {chapters.map(([title, p], i) => p && (
              <article key={title} className={`rounded-2xl p-6 ${i === 0 ? "bg-r-surface" : "border border-r-line bg-r-raised"}`}>
                <h3 className="text-sm font-semibold text-r-accent">{title}</h3>
                <p className="mt-2 font-display text-lg leading-snug font-semibold">{p.title}</p>
                <p className="mt-2 text-[15px] leading-relaxed text-r-ink/85">{p.text}</p>
                {basis(p)}
              </article>
            ))}
          </div>
        </Section>
      )}

      {(story.drivers.length > 0 || story.risks.length > 0) && (
        <Section title="What drives it and what holds it back">
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-r-line bg-r-raised p-6">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-r-good"><TrendingUpIcon className="size-4" aria-hidden /> Driving it forward</h3>
              {pointList(story.drivers, "No driver could be backed by evidence.")}
            </div>
            <div className="space-y-4 rounded-2xl border border-r-line bg-r-raised p-6">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-r-bad"><AlertTriangleIcon className="size-4" aria-hidden /> Holding it back</h3>
              {pointList(story.risks, "No risk could be backed by evidence. That is not the same as no risk.")}
            </div>
          </div>
        </Section>
      )}

      {events.length > 0 && (
        <Section title="What is moving it" note="Last six months, newest first">
          <ol className="divide-y divide-r-line rounded-2xl border border-r-line bg-r-raised">
            {events.map((e) => (
              <li key={e.id} id={`evidence-${e.id}`} className="grid scroll-mt-24 gap-x-6 gap-y-1 px-5 py-4 sm:grid-cols-[7rem_1fr_auto] print:break-inside-avoid">
                <span className="text-sm text-r-soft">{e.date ? dayMonth(e.date) : "Recent"}</span>
                <p className="text-[15px] leading-relaxed">{e.text} {cites(e.sourceIds)}</p>
                <span className="text-xs whitespace-nowrap text-r-soft sm:text-right"><span className={`block font-semibold ${TONE[toneOfPoints(e.impact)].text}`}>{POINTS_LABEL[e.impact]}</span>{segmentOf.get(e.segment)?.label}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}

      <Section title="The six areas behind the score" note="50 is an even balance of good and bad">
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {report.segments.map((s) => {
            const segment = segmentOf.get(s.id)!;
            return (
              <details key={s.id} className="group rounded-2xl border border-r-line bg-r-raised">
                <summary className="flex cursor-pointer list-none items-center gap-4 p-5 [&::-webkit-details-marker]:hidden">
                  <div className="flex-1"><Meter label={segment.label} score={s.score} note={`${segment.asks} ${s.answered} of ${s.total} settled, counts for ${segment.weight}.`} /></div>
                  <ChevronDownIcon className="size-4 shrink-0 text-r-soft transition-transform group-open:rotate-180 print:hidden" aria-hidden />
                </summary>
                <ul className="divide-y divide-r-line border-t border-r-line">
                  {s.items.map((i) => (
                    <li key={i.id} id={`evidence-${i.id}`} className="scroll-mt-24 px-5 py-3.5 print:break-inside-avoid">
                      <p className="flex items-baseline justify-between gap-3 text-sm"><span className="font-medium">{i.label}</span><span className={`text-xs font-semibold whitespace-nowrap ${TONE[toneOfPoints(i.score)].text}`}>{i.score === null ? (i.notApplicable ? "Does not apply" : "Not settled") : POINTS_LABEL[i.score]}</span></p>
                      <p className="mt-1 text-sm leading-relaxed text-r-ink/85">{i.text} {i.score !== null && cites(i.sourceIds)}</p>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      </Section>

      {figures.peers.length > 0 && (
        <Section title="Against its competitors" note="Largest listed companies in the same industry">
          <Table head={["Company", "ROE", "ROCE", "Sales growth a year", "EPS growth a year", "Expected EPS growth", "Share, 3 years"]}>
            {figures.peers.map((p) => (
              <tr key={p.symbol} className={`border-t border-r-line ${p.isCurrent ? "bg-r-accent/10" : ""}`}>
                <td className={`min-w-44 px-4 py-2.5 ${p.isCurrent ? "font-semibold" : ""}`}>{p.name}</td>
                {[p.roe, p.roce, p.salesGrowth, p.epsGrowth, p.expectedEps, p.shareReturn].map((v, i) => <Cell key={i} strong={p.isCurrent}>{percent(v)}</Cell>)}
              </tr>
            ))}
          </Table>
          <p className="text-xs text-r-soft">A dash means Yahoo has no figure, or a loss makes growth meaningless. Mergers can inflate growth.</p>
        </Section>
      )}

      {(figures.fiscal.length > 0 || figures.calendar.length > 0) && (
        <Section title="The record, year by year">
          {figures.againstNifty.length > 0 && (
            <ul className="flex flex-wrap gap-x-10 gap-y-3">
              {figures.againstNifty.map((r) => (
                <li key={r.years}>
                  <p className="text-xs text-r-soft">{r.years} year{r.years > 1 && "s"}</p>
                  <p className="text-lg font-semibold tabular-nums">{percent(r.stock, true)} <span className="text-sm font-normal text-r-soft">Nifty {percent(r.nifty, true)}</span></p>
                  <p className={`text-xs font-semibold ${r.stock > r.nifty ? "text-r-good" : "text-r-bad"}`}>{r.stock > r.nifty ? "Beat the Nifty" : "Did not beat the Nifty"}</p>
                </li>
              ))}
            </ul>
          )}
          <RecordCharts years={figures.calendar} />
          {figures.fiscal.length > 0 && (
            <Table head={["Financial year", "Sales", "Net profit", "EPS", "ROE", "ROCE"]}>
              {figures.fiscal.map((y) => (
                <tr key={y.year} className="border-t border-r-line"><td className="px-4 py-2.5">{y.year}</td><Cell>{crores(y.sales)}</Cell><Cell>{crores(y.profit)}</Cell><Cell>{y.eps === null ? "–" : formatINR(y.eps)}</Cell><Cell>{percent(y.roe)}</Cell><Cell>{percent(y.roce)}</Cell></tr>
              ))}
            </Table>
          )}
          <p className="text-xs text-r-soft">EPS uses today&apos;s number of shares for every year, so a split or bonus does not look like a fall. For lenders, sales is revenue after interest paid.</p>
        </Section>
      )}

      {story.watch.length > 0 && (
        <Section title="What to watch next">
          <ul className="grid gap-4 md:grid-cols-2">
            {story.watch.map((p, i) => <li key={i} className="flex gap-3 rounded-2xl bg-r-surface p-5"><EyeIcon className="mt-0.5 size-4 shrink-0 text-r-accent" aria-hidden /><div><p className="font-medium">{p.title}</p><p className="mt-0.5 text-sm leading-relaxed text-r-ink/85">{p.text}</p>{basis(p)}</div></li>)}
          </ul>
        </Section>
      )}

      {(report.gaps.length > 0 || report.removedByReview > 0) && (
        <Section title="What is missing">
          <ul className="list-disc space-y-1 pl-5 text-sm text-r-soft">
            {report.gaps.map((g, i) => <li key={i} className="break-words">{g}</li>)}
            {report.removedByReview > 0 && <li>{report.removedByReview === 1 ? "1 finding was" : `${report.removedByReview} findings were`} removed because the cited pages did not support {report.removedByReview === 1 ? "it" : "them"}.</li>}
          </ul>
        </Section>
      )}

      <Section title="Sources">
        <ol className="grid gap-x-8 text-sm md:grid-cols-2">
          {report.sources.map((s, i) => (
            <li key={s.id} id={`source-${i + 1}`} className="flex scroll-mt-24 gap-3 border-b border-r-line/60 py-2">
              <span className="w-6 shrink-0 pt-0.5 text-right font-mono text-xs text-r-accent">{i + 1}</span>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="min-w-0 break-words text-r-accent hover:underline">{s.title}<ArrowUpRightIcon className="ml-0.5 inline size-3.5 print:hidden" aria-hidden /></a>
            </li>
          ))}
        </ol>
      </Section>

      <footer className="rounded-2xl bg-r-surface p-6 text-sm leading-relaxed text-r-ink/85">
        <p>The analysts read web pages and can be wrong. Code, not AI, adds up the score, and its cut-offs are rules of thumb.</p>
        <p className="mt-1 font-medium">This is research information, not advice to buy or sell. The sentiment has not been proven to predict returns.</p>
      </footer>
    </div>
  );
}
