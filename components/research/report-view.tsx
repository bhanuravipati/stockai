"use client";

import { useEffect, useRef } from "react";
import { format } from "date-fns";
import { CategoryCard } from "@/components/research/category-card";
import { ScoreDial } from "@/components/research/score-dial";
import type { EquityReport } from "@/lib/equity/types";
import { bandLabel, categoryOrder, evidenceLabel, sourceHref } from "@/lib/equity/view";

export interface ScoreHistoryRow {
  createdAt: string;
  score: number | null;
  band: string;
}

const STANCE = { bullish: "leans positive", neutral: "is mixed", bearish: "leans negative" } as const;

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3 print:break-inside-avoid">
    <h2 className="text-lg font-semibold">{title}</h2>
    {children}
  </section>
);

const Claims = ({ items, label }: { items: EquityReport["thesisFor"]; label: (path: string, section: string) => string }) =>
  items.length ? (
    <ul className="list-disc space-y-2 pl-5 text-sm">
      {items.map((claim, i) => (
        <li key={i}>
          {claim.text}
          <span className="block text-xs text-muted-foreground">{claim.citations.map((c) => label(c.filePath, c.sectionId)).join("; ")}</span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-muted-foreground">Nothing found.</p>
  );

const figure = (value: number, unit: string) => `${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })} ${unit}`.trim();

/** A saved research report. All text is shown as plain text; links only for safe sources. */
export function ReportView({ report, createdAt, history }: { report: EquityReport; createdAt: string | null; history: ScoreHistoryRow[] }) {
  const root = useRef<HTMLDivElement>(null);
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
  const titles = new Map(report.sources.map((s) => [`${s.filePath}#${s.sectionId}`, s.title]));
  const label = (path: string, section: string) => titles.get(`${path}#${section}`) ?? `${path.replace(/^\/docs\//, "")} · ${section}`;
  const cards = score ? categoryOrder.map((id) => score.categories.find((c) => c.id === id)).filter((c) => !!c) : [];
  const missing = [...report.notCovered, ...(score?.categories.flatMap((c) => c.missing.map((m) => `${c.label}: ${m}`)) ?? [])];
  const past = history.slice(1, 6).filter((h) => h.score !== null);

  return (
    <div ref={root} className="space-y-8">
      <div className="glass depth grid gap-6 rounded-2xl border p-5 md:grid-cols-[auto_1fr] md:items-center">
        {score ? (
          <ScoreDial score={score.overall} band={score.band} />
        ) : (
          <p className="max-w-64 text-sm text-muted-foreground">This report was saved before there was a score, so it has no number.</p>
        )}
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            {report.companyName} ({report.symbol}) · as of {report.asOf}
            {createdAt && ` · saved ${format(new Date(createdAt), "MMM d, yyyy HH:mm")}`}
          </p>
          {score && <p className="text-2xl font-semibold">{bandLabel(score.band)}</p>}
          {score && (
            <p className="text-sm">
              {evidenceLabel(score.evidence)}: {score.coverage} of the 100 weight could be scored.
              {score.overall === null && " There is not enough to give a total."}
            </p>
          )}
          <p className="text-sm text-muted-foreground">Overall the picture {STANCE[report.stance]}. Is this a strong company at a good price?</p>
          {past.length > 0 && (
            <p className="text-xs text-muted-foreground">Earlier: {past.map((h) => `${h.score} (${format(new Date(h.createdAt), "MMM d")})`).join(", ")}</p>
          )}
        </div>
      </div>

      {score && score.warnings.length > 0 && (
        <Section title="Warnings">
          <ul className="space-y-2">
            {score.warnings.map((w, i) => (
              <li key={i} className="rounded-lg border border-loss/50 bg-loss/10 p-3 text-sm">
                <p className="font-medium">{w.text}</p>
                <p className="text-xs text-muted-foreground">The total cannot be above {w.cap} while this stands.</p>
                <p className="text-xs text-muted-foreground">{w.citations.map((c) => label(c.filePath, c.sectionId)).join("; ")}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {report.executiveSummary.length > 0 && (
        <Section title="In short">
          <Claims items={report.executiveSummary} label={label} />
        </Section>
      )}

      {cards.length > 0 && (
        <Section title="What the score is made of">
          <div className="grid gap-3 md:grid-cols-2">
            {cards.map((c) => (
              <CategoryCard key={c.id} category={c} sourceLabel={label} />
            ))}
          </div>
          {score?.notes.map((n, i) => (
            <p key={i} className="text-xs text-muted-foreground">{n}</p>
          ))}
        </Section>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <Section title="Look at">
          <Claims items={report.thesisFor} label={label} />
        </Section>
        <Section title="Be careful about">
          <Claims items={report.thesisAgainst} label={label} />
        </Section>
      </div>

      <Section title="What to expect next">
        {report.expectNext.length > 0 || report.guidance.length > 0 ? (
          <div className="space-y-3">
            <Claims items={report.expectNext} label={label} />
            {report.guidance.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {report.guidance.map((g, i) => (
                  <li key={i}>
                    {g.statement} <span className="text-xs text-muted-foreground">({g.speaker}, {g.quarter}; about {g.period})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No stated plans were found in the documents.</p>
        )}
        {report.whatWouldChange.length > 0 && (
          <div className="text-sm">
            <p className="font-medium">What would change this view</p>
            <ul className="list-disc pl-5">
              {report.whatWouldChange.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground">This is what management has said and what is already visible. It is not a price forecast.</p>
      </Section>

      {report.metrics.length > 0 && (
        <Section title="Figures">
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr><th className="p-2">Figure</th><th className="p-2">Period</th><th className="p-2 text-right">Value</th><th className="p-2">Source</th></tr>
              </thead>
              <tbody>
                {report.metrics.map((m, i) => (
                  <tr key={i} className="border-t">
                    <td className="p-2">{m.name}{m.basis !== "not_applicable" && m.basis !== "not_stated" && <span className="text-xs text-muted-foreground"> ({m.basis})</span>}</td>
                    <td className="p-2">{m.period}</td>
                    <td className="p-2 text-right tabular-nums">{figure(m.value, m.unit)}</td>
                    <td className="p-2 text-xs text-muted-foreground">{label(m.citation.filePath, m.citation.sectionId)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {report.contradictions.length > 0 && (
        <Section title="Where the evidence disagrees">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {report.contradictions.map((c, i) => (
              <li key={i}>{c.description} {c.resolved ? `Settled: ${c.resolution}` : "Not settled."}</li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="What could not be checked">
        {missing.length ? (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {missing.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing was reported missing.</p>
        )}
      </Section>

      <Section title="Sources">
        <ul className="space-y-1 text-sm">
          {report.sources.map((s, i) => {
            const href = sourceHref(s);
            return (
              <li key={i}>
                {href ? <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{s.title}</a> : s.title}
                <span className="text-xs text-muted-foreground"> · {s.filePath.replace(/^\/docs\//, "")}{s.period ? ` · ${s.period}` : ""}</span>
              </li>
            );
          })}
        </ul>
      </Section>

      <footer className="space-y-1 border-t pt-4 text-xs text-muted-foreground">
        <p>{report.disclaimer}</p>
        <p>This score asks whether a company is strong and fairly priced, from its documents and Yahoo Finance data. The Sentiment score asks other questions, from web research. They can differ.</p>
        <p>The score has not been proven to predict returns. It is not advice to buy or sell.</p>
      </footer>
    </div>
  );
}
