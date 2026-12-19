"use client";

import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { AlertTriangleIcon, ArrowUpRightIcon, CompassIcon, ShieldAlertIcon, TrendingUpIcon } from "lucide-react";
import { CategoryCard } from "@/components/research/category-card";
import { Refs } from "@/components/research/refs";
import { ScoreDial } from "@/components/research/score-dial";
import { TONE, toneOfBand, toneOfScore } from "@/components/research/tone";
import type { EquityReport } from "@/lib/equity/types";
import { bandLabel, categoryOrder, evidenceLabel, sourceHref } from "@/lib/equity/view";

export interface ScoreHistoryRow {
  createdAt: string;
  score: number | null;
  band: string;
}

const STANCE = { bullish: "leans positive", neutral: "is mixed", bearish: "leans negative" } as const;

function Section({ n, title, note, children }: { n: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 print:break-inside-avoid">
      <header className="flex items-baseline gap-3 border-b border-r-line pb-2">
        <span className="font-mono text-xs text-r-accent">{n}</span>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-r-ink">{title}</h2>
        {note && <span className="ml-auto hidden text-xs text-r-soft sm:inline">{note}</span>}
      </header>
      {children}
    </section>
  );
}

function Claims({ items, numbers }: { items: EquityReport["thesisFor"]; numbers: Map<string, number> }) {
  if (!items.length) return <p className="text-sm text-r-soft">Nothing found.</p>;
  return (
    <ul className="space-y-3.5">
      {items.map((claim, i) => (
        <li key={i} className="text-[15px] leading-relaxed text-r-ink">
          {claim.text}
          <Refs cites={claim.citations} numbers={numbers} className="mt-1 block" />
        </li>
      ))}
    </ul>
  );
}

const FIGURES_SHOWN = 8;
const figure = (value: number, unit: string) => `${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ${unit}`.trim();

/** How much each category counts (its width) and how well it scored (how full it is). */
function Composition({ categories }: { categories: NonNullable<EquityReport["score"]>["categories"] }) {
  return (
    <div className="space-y-2">
      <div className="flex h-16 gap-1" role="img" aria-label="Each category's weight and score">
        {categories.map((c) => {
          const tone = TONE[toneOfScore(c.score)];
          return (
            <div
              key={c.id}
              style={{ flexGrow: c.weight, flexBasis: 0 }}
              title={`${c.label}: ${c.score ?? "not scored"} (counts for ${c.weight})`}
              className={`relative flex min-w-1 items-end overflow-hidden rounded-md bg-r-line/70 ${c.score === null ? "research-hatch" : ""}`}
            >
              {c.score !== null && <div className={`w-full ${tone.bg}`} style={{ height: `${Math.max(c.score, 4)}%` }} />}
            </div>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-r-soft">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center gap-1.5">
            <span className={`size-2 rounded-sm ${c.score === null ? "research-hatch border border-r-soft/40" : TONE[toneOfScore(c.score)].bg}`} aria-hidden />
            {c.label} <span className="font-mono tabular-nums text-r-ink">{c.score ?? "–"}</span>
            <span className="opacity-70">×{c.weight}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A saved research report. All text is shown as plain text; links only for safe sources. */
export function ReportView({ report, createdAt, history }: { report: EquityReport; createdAt: string | null; history: ScoreHistoryRow[] }) {
  const root = useRef<HTMLDivElement>(null);
  const [allFigures, setAllFigures] = useState(false);
  // Printing shows every card's signals, then puts the cards back as they were.
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      opened = [...(root.current?.querySelectorAll("details:not([open])") ?? [])] as HTMLDetailsElement[];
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

  const score = report.score;
  const tone = TONE[score ? toneOfBand(score.band) : "none"];
  const numbers = new Map(report.sources.map((s, i) => [`${s.filePath}#${s.sectionId}`, i + 1] as const));
  const cards = score ? categoryOrder.map((id) => score.categories.find((c) => c.id === id)).filter((c) => !!c) : [];
  const missing = [...report.notCovered, ...(score?.categories.flatMap((c) => c.missing.map((m) => `${c.label}: ${m}`)) ?? [])];
  const past = history.slice(1, 6).filter((h) => h.score !== null);
  let n = 0;
  const next = () => String(++n).padStart(2, "0");

  return (
    <div ref={root} className="space-y-12">
      <div className="relative overflow-hidden rounded-3xl border border-r-line bg-r-raised p-6 shadow-sm md:p-10 print:shadow-none">
        <div className="pointer-events-none absolute -top-32 -right-24 size-96 rounded-full opacity-[0.12] blur-3xl print:hidden" style={{ background: tone.var }} aria-hidden />
        <div className="relative grid items-center gap-8 lg:grid-cols-[minmax(0,20rem)_1fr] lg:gap-14">
          {score ? (
            <ScoreDial score={score.overall} band={score.band} />
          ) : (
            <p className="rounded-2xl bg-r-surface p-5 text-sm text-r-soft">This report was saved before there was a score, so it has no number.</p>
          )}
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-semibold tracking-[0.2em] text-r-accent uppercase">Research report</p>
              <h1 className="font-display text-4xl leading-[1.05] font-semibold tracking-tight text-r-ink md:text-5xl">{report.companyName}</h1>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-r-soft">
                <span className="rounded-md bg-r-surface px-2 py-0.5 font-mono text-xs font-medium text-r-ink">{report.symbol}</span>
                <span>{report.exchange}</span>
                <span aria-hidden>·</span>
                <span>{report.classification.industry || report.classification.sector}</span>
                <span aria-hidden>·</span>
                <span>as of {report.asOf}</span>
                {createdAt && <span className="print:hidden">· saved {format(new Date(createdAt), "d MMM yyyy, HH:mm")}</span>}
              </p>
            </div>

            {score && (
              <div className="space-y-4">
                <p className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-base font-semibold ${tone.soft}`}>
                  <span className={`size-2 rounded-full ${tone.bg}`} aria-hidden />
                  {bandLabel(score.band)}
                </p>
                <div className="grid max-w-md gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-r-soft uppercase">Evidence</p>
                    <div className="mt-1.5 flex gap-1" aria-hidden>
                      {(["thin", "partial", "strong"] as const).map((level, i) => {
                        const reached = ["thin", "partial", "strong"].indexOf(score.evidence) >= i;
                        return <span key={level} className={`h-1.5 flex-1 rounded-full ${reached ? "bg-r-accent" : "bg-r-line"}`} />;
                      })}
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-r-ink">{evidenceLabel(score.evidence).replace(" evidence", "")}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider text-r-soft uppercase">Weight scored</p>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-r-line" aria-hidden>
                      <div className="h-full rounded-full bg-r-accent" style={{ width: `${score.coverage}%` }} />
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-r-ink">
                      {score.coverage}<span className="text-r-soft"> of 100</span>
                    </p>
                  </div>
                </div>
                {score.overall === null && <p className="text-sm text-r-soft">There is not enough to give a total.</p>}
              </div>
            )}

            <p className="max-w-prose text-[15px] leading-relaxed text-r-soft">
              Is this a strong company at a good price? Overall, the picture <span className="font-medium text-r-ink">{STANCE[report.stance]}</span>.
            </p>
            {past.length > 0 && (
              <p className="text-xs text-r-soft">Earlier runs: {past.map((h) => `${h.score} (${format(new Date(h.createdAt), "d MMM")})`).join(", ")}</p>
            )}
          </div>
        </div>
      </div>

      {score && score.warnings.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-r-bad/30 bg-r-bad/[0.07] p-5 print:break-inside-avoid" aria-label="Warnings">
          <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-r-ink">
            <ShieldAlertIcon className="size-5 text-r-bad" aria-hidden /> Warnings holding the score down
          </h2>
          <ul className="space-y-3">
            {score.warnings.map((w, i) => (
              <li key={i} className="flex gap-3 text-[15px] leading-relaxed">
                <AlertTriangleIcon className="mt-1 size-4 shrink-0 text-r-bad" aria-hidden />
                <div>
                  <p className="font-medium text-r-ink">{w.text}</p>
                  <p className="text-xs text-r-bad">The total cannot be above {w.cap} while this stands.</p>
                  <Refs cites={w.citations} numbers={numbers} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {report.executiveSummary.length > 0 && (
        <Section n={next()} title="In short">
          <div className="rounded-2xl border border-r-line bg-r-surface p-6">
            <Claims items={report.executiveSummary} numbers={numbers} />
          </div>
        </Section>
      )}

      {score && cards.length > 0 && (
        <Section n={next()} title="What the score is made of" note="Width is how much a category counts; height is how it scored">
          <Composition categories={cards} />
          <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
            {cards.map((c) => (
              <CategoryCard key={c.id} category={c} numbers={numbers} />
            ))}
          </div>
          {score.notes.map((note, i) => (
            <p key={i} className="text-xs text-r-soft">{note}</p>
          ))}
        </Section>
      )}

      <Section n={next()} title="The case, both ways">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-r-line border-t-4 border-t-r-good bg-r-raised p-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold tracking-wider text-r-good uppercase">
              <TrendingUpIcon className="size-4" aria-hidden /> Look at
            </h3>
            <Claims items={report.thesisFor} numbers={numbers} />
          </div>
          <div className="space-y-4 rounded-2xl border border-r-line border-t-4 border-t-r-bad bg-r-raised p-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold tracking-wider text-r-bad uppercase">
              <AlertTriangleIcon className="size-4" aria-hidden /> Be careful about
            </h3>
            <Claims items={report.thesisAgainst} numbers={numbers} />
          </div>
        </div>
      </Section>

      <Section n={next()} title="What to expect next" note="Plans and pressures already visible. Not a price forecast.">
        <div className="space-y-5">
          {report.expectNext.length > 0 ? <Claims items={report.expectNext} numbers={numbers} /> : report.guidance.length === 0 && <p className="text-sm text-r-soft">No stated plans were found in the documents.</p>}
          {report.guidance.length > 0 && (
            <ul className="space-y-2.5">
              {report.guidance.map((g, i) => (
                <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-r-ink">
                  <CompassIcon className="mt-1 size-4 shrink-0 text-r-accent" aria-hidden />
                  <span>
                    {g.statement}
                    <span className="block text-[11px] text-r-soft">{g.speaker} · {g.quarter} · about {g.period}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {report.whatWouldChange.length > 0 && (
            <div className="rounded-2xl border border-dashed border-r-line p-5">
              <p className="mb-2 text-xs font-semibold tracking-wider text-r-soft uppercase">What would change this view</p>
              <ul className="list-disc space-y-1 pl-5 text-[15px] text-r-ink marker:text-r-accent">
                {report.whatWouldChange.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Section>

      {report.metrics.length > 0 && (
        <Section n={next()} title="Figures used" note={`${report.metrics.length} figures`}>
          <div className="overflow-x-auto rounded-2xl border border-r-line bg-r-raised">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] tracking-wider text-r-soft uppercase">
                  <th className="px-4 py-3 font-semibold">Figure</th>
                  <th className="hidden px-4 py-3 font-semibold sm:table-cell">Period</th>
                  <th className="px-4 py-3 text-right font-semibold">Value</th>
                  <th className="px-4 py-3 font-semibold">Source</th>
                </tr>
              </thead>
              <tbody>
                {report.metrics.map((m, i) => (
                  <tr key={i} className={`border-t border-r-line odd:bg-r-surface/60 ${i >= FIGURES_SHOWN && !allFigures ? "hidden print:table-row" : ""}`}>
                    <td className="min-w-40 px-4 py-2.5 text-r-ink">
                      {m.name}
                      {m.basis !== "not_applicable" && m.basis !== "not_stated" && <span className="text-xs text-r-soft"> · {m.basis}</span>}
                      <span className="block text-xs text-r-soft sm:hidden">{m.period}</span>
                    </td>
                    <td className="hidden px-4 py-2.5 text-r-soft sm:table-cell">{m.period}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-[13px] whitespace-nowrap text-r-ink tabular-nums">{figure(m.value, m.unit)}</td>
                    <td className="px-4 py-2.5 text-xs"><Refs cites={[m.citation]} numbers={numbers} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.metrics.length > FIGURES_SHOWN && (
            <button type="button" onClick={() => setAllFigures((v) => !v)} className="rounded-full border border-r-line px-4 py-1.5 text-sm text-r-ink hover:bg-r-surface print:hidden">
              {allFigures ? "Show fewer" : `Show all ${report.metrics.length}`}
            </button>
          )}
        </Section>
      )}

      {report.contradictions.length > 0 && (
        <Section n={next()} title="Where the evidence disagrees">
          <ul className="space-y-3 text-[15px] leading-relaxed text-r-ink">
            {report.contradictions.map((c, i) => (
              <li key={i} className="rounded-xl bg-r-surface p-4">
                {c.description}{" "}
                <span className={c.resolved ? "text-r-good" : "text-r-mid"}>{c.resolved ? `Settled: ${c.resolution}` : "Not settled."}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section n={next()} title="What could not be checked">
        {missing.length ? (
          <ul className="flex flex-wrap gap-2">
            {missing.map((m, i) => (
              <li key={i} className="rounded-full border border-r-line bg-r-surface px-3 py-1 text-xs text-r-soft">{m}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-r-soft">Nothing was reported missing.</p>
        )}
      </Section>

      <Section n={next()} title="Sources">
        <ol className="grid gap-x-8 gap-y-1 text-sm md:grid-cols-2">
          {report.sources.map((s, i) => {
            const href = sourceHref(s);
            return (
              <li key={i} id={`source-${i + 1}`} className="flex scroll-mt-24 gap-3 border-b border-r-line/60 py-2">
                <span className="w-6 shrink-0 pt-0.5 text-right font-mono text-xs text-r-accent">{i + 1}</span>
                <span className="min-w-0">
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium break-words text-r-accent hover:underline">
                      {s.title}
                      <ArrowUpRightIcon className="ml-0.5 inline size-3.5 align-[-2px] print:hidden" aria-hidden />
                    </a>
                  ) : (
                    <span className="font-medium break-words text-r-ink">{s.title}</span>
                  )}
                  <span className="block text-xs text-r-soft">{[s.period, s.filePath.replace(/^\/docs\//, "")].filter(Boolean).join(" · ")}</span>
                </span>
              </li>
            );
          })}
        </ol>
      </Section>

      <footer className="space-y-2 rounded-2xl border border-r-line bg-r-surface p-6 text-sm leading-relaxed text-r-ink/85">
        <p>{report.disclaimer}</p>
        <p>This score asks whether a company is strong and fairly priced, from its documents and Yahoo Finance data. The Sentiment score asks other questions, from web research. They can differ.</p>
        <p className="font-medium text-r-ink">The score has not been proven to predict returns. It is not advice to buy or sell.</p>
      </footer>
    </div>
  );
}
