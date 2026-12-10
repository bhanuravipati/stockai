"use client";

import { use } from "react";
import useSWR from "swr";
import { differenceInDays, format } from "date-fns";
import { fetcher, extractErrorMessage } from "@/lib/swr-fetcher";
import { Skeleton } from "@/components/ui/skeleton";
import { gainLossBg, gainLossText } from "@/lib/colors";
import { formatINR } from "@/lib/format";
import { PILLARS, QUESTIONS } from "@/lib/sentiment/questions";
import type { Answer, Report, Source, Verdict } from "@/lib/sentiment/types";

interface SentimentResponse {
  report: Report | null;
  history: { createdAt: string; verdict: Verdict; score: number | null; priceAtVerdict: number | null }[];
}

const VERDICT_LABEL: Record<Verdict, string> = {
  STRONG_BULLISH: "Strong bullish",
  BULLISH: "Bullish",
  NEUTRAL: "Neutral",
  BEARISH: "Bearish",
  STRONG_BEARISH: "Strong bearish",
  NOT_ENOUGH_DATA: "Not enough data",
};

const VERDICT_SIGN: Record<Verdict, number> = {
  STRONG_BULLISH: 1,
  BULLISH: 1,
  NEUTRAL: 0,
  BEARISH: -1,
  STRONG_BEARISH: -1,
  NOT_ENOUGH_DATA: 0,
};

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

function SourceLinks({ ids, sources }: { ids: string[]; sources: Source[] }) {
  const mine = sources.filter((s) => ids.includes(s.id));
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {mine.map((s, i) => (
        <a
          key={s.id}
          href={s.url}
          title={s.title}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded bg-muted px-1.5 text-xs text-muted-foreground hover:text-primary"
        >
          {s.id === "yahoo" ? "Yahoo" : `Source ${i + 1}`}
        </a>
      ))}
    </span>
  );
}

function Reasons({ title, reasons, sources, tone }: { title: string; reasons: Answer[]; sources: Source[]; tone: number }) {
  return (
    <section className="rounded-lg border bg-card p-6">
      <h3 className={`mb-4 font-semibold ${gainLossText(tone)}`}>{title}</h3>
      {reasons.length === 0 ? (
        <p className="text-sm text-muted-foreground">None found in the evidence.</p>
      ) : (
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          {reasons.map((r) => (
            <li key={r.questionId}>
              {r.reason}
              <SourceLinks ids={r.sourceIds} sources={sources} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export default function SentimentPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = use(params);
  const { data, error, isLoading } = useSWR<SentimentResponse>(`/api/companies/${symbol}/sentiment`, fetcher);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border bg-card p-6">
        <p className="text-red-500">{extractErrorMessage(error, "Failed to load the sentiment report")}</p>
      </div>
    );
  }

  const report = data?.report;
  if (!report) {
    return (
      <div className="rounded-lg border bg-card p-6">
        <h2 className="mb-2 text-lg font-semibold">No sentiment report for {symbol} yet.</h2>
        <p className="text-sm text-muted-foreground">
          Generate one with <code className="rounded bg-muted px-2 py-1">npm run analyze -- {symbol}</code>
        </p>
      </div>
    );
  }

  const created = new Date(report.createdAt);
  const sign = VERDICT_SIGN[report.verdict];

  return (
    <div className="space-y-6">
      <section className="rounded-lg border bg-card p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className={`rounded-md px-3 py-1 text-2xl font-bold ${gainLossBg(sign)}`}>
            {VERDICT_LABEL[report.verdict]}
          </h2>
          {report.score !== null && (
            <span className="text-lg font-semibold">Score {signed(report.score)} of 100</span>
          )}
          <span className="text-sm text-muted-foreground">
            Confidence: {report.confidence.toLowerCase()} · {format(created, "MMM d, yyyy")}
          </span>
        </div>
        {report.cappedByRedFlag && (
          <p className="mt-3 text-sm">Held at Neutral because of the red flag below.</p>
        )}
        {!report.researchIncluded && (
          <p className="mt-3 text-sm text-muted-foreground">
            Based on financials only; policy, competition and management not yet researched.
          </p>
        )}
        {differenceInDays(new Date(), created) > 30 && (
          <p className="mt-3 text-sm text-muted-foreground">This report may be out of date.</p>
        )}
      </section>

      {report.redFlags.length > 0 && (
        <section className="rounded-lg border border-red-500/50 bg-red-500/10 p-4">
          <h3 className="mb-2 font-semibold">Red flags</h3>
          <ul className="space-y-1 text-sm">
            {report.redFlags.map((f) => (
              <li key={`${f.type}-${f.detail}`}>
                {f.detail}
                <SourceLinks ids={f.sourceIds} sources={report.sources} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Reasons title="Top reasons for" reasons={report.topFor} sources={report.sources} tone={1} />
        <Reasons title="Top reasons against" reasons={report.topAgainst} sources={report.sources} tone={-1} />
      </div>

      <section className="space-y-3">
        {report.pillars.map((pillar) => (
          <details key={pillar.id} className="rounded-lg border bg-card p-4">
            <summary className="cursor-pointer font-semibold">
              {PILLARS.find((p) => p.id === pillar.id)?.label}
              <span className={`ml-2 ${gainLossText(pillar.score)}`}>
                {pillar.score === null ? "No score" : signed(pillar.score)}
              </span>
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {pillar.answered} of {pillar.total} answered
              </span>
            </summary>
            <ul className="mt-4 space-y-4 text-sm">
              {QUESTIONS.filter((q) => q.pillar === pillar.id).map((q) => {
                const a = report.answers.find((x) => x.questionId === q.id);
                return (
                  <li key={q.id}>
                    <p className="font-medium">{q.text}</p>
                    {a && a.score !== null ? (
                      <p className="mt-1 text-muted-foreground">
                        <span className={`mr-2 font-semibold ${gainLossText(a.score)}`}>{signed(a.score)}</span>
                        {a.reason}
                        <SourceLinks ids={a.sourceIds} sources={report.sources} />
                      </p>
                    ) : (
                      <p className="mt-1 text-muted-foreground">No evidence found</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </details>
        ))}
      </section>

      {report.changeTriggers.length > 0 && (
        <section className="rounded-lg border bg-card p-6">
          <h3 className="mb-3 font-semibold">What would change this</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {report.changeTriggers.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-lg border bg-card p-6">
        <h3 className="mb-3 font-semibold">Past verdicts</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted-foreground">
              <tr>
                <th className="py-1 pr-4 font-medium">Date</th>
                <th className="py-1 pr-4 font-medium">Verdict</th>
                <th className="py-1 pr-4 font-medium">Score</th>
                <th className="py-1 font-medium">Share price then</th>
              </tr>
            </thead>
            <tbody>
              {data.history.map((h) => (
                <tr key={h.createdAt} className="border-t">
                  <td className="py-2 pr-4">{format(new Date(h.createdAt), "MMM d, yyyy HH:mm")}</td>
                  <td className="py-2 pr-4">{VERDICT_LABEL[h.verdict]}</td>
                  <td className="py-2 pr-4">{h.score === null ? "—" : signed(h.score)}</td>
                  <td className="py-2">{h.priceAtVerdict === null ? "—" : formatINR(h.priceAtVerdict)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        Research information, not investment advice. The accuracy of these verdicts has not been proven.
      </p>
    </div>
  );
}
