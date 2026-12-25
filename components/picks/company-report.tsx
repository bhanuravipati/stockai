"use client";

import Link from "next/link";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  InfoIcon,
  XCircleIcon,
} from "lucide-react";
import type { CompanyResearchView } from "@/lib/picks/disk";
import type { Assessment } from "@/lib/picks/score-types";
import { isCounted } from "@/lib/picks/score";
import { settingsQuery } from "@/lib/picks/url";
import { LessCertain } from "@/components/picks/less-certain";
import type { Domain, PickPoint } from "@/lib/picks/types";
import { useRunSettings } from "./run-settings";
import { ScoreBreakdown } from "./score-breakdown";
import { noteFits, valuation } from "@/lib/picks/valuation";
import { ValuationPanel } from "./valuation-panel";
import { TechnicalsPanel } from "./technicals-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DOMAIN_ORDER: Domain[] = ["business", "growth", "news", "impact", "crowd"];

const DOMAIN_LABELS: Record<Domain, string> = {
  business: "Business",
  growth: "Future growth",
  news: "Company news",
  impact: "Economy and industry",
  crowd: "Crowd mood",
};

const SCORE_LABELS: Record<string, string> = {
  "2": "very good +2",
  "1": "good +1",
  "0": "neutral 0",
  "-1": "bad -1",
  "-2": "very bad -2",
};

const SEVERITY_LABELS: Record<1 | 2 | 3, string> = {
  1: "Minor (1)",
  2: "Moderate (2)",
  3: "Serious (3)",
};

const RED_FLAG_LABELS: Record<string, string> = {
  auditor: "Auditor concern",
  fraud_action: "Fraud or regulatory action",
  default_or_downgrade: "Default or rating downgrade",
  promoter_pledge: "Promoter share pledge",
};

const DOC_STATUS_LABELS: Record<string, string> = {
  used: "Used",
  wrong_company: "Wrong company",
  wrong_period: "Wrong period",
  unreadable: "Unreadable",
};

const DOC_KIND_LABELS: Record<string, string> = {
  annual_report: "Annual report",
  transcript: "Transcript",
  presentation: "Presentation",
  shareholding: "Shareholding",
};

function isSafeHttpUrl(url: string | null): url is string {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

function PointBlock({
  title,
  point,
  emptyText,
  labels,
}: {
  title: string;
  point: PickPoint | null;
  emptyText: string;
  labels: Record<string, string>;
}) {
  return (
    <div className="space-y-2 rounded-lg border bg-card p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {point ? (
        <div className="space-y-1.5 text-sm">
          <p className="font-medium text-foreground break-words">{point.title}</p>
          <p className="text-muted-foreground break-words">{point.text}</p>
          {point.basedOn.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Based on:{" "}
              {point.basedOn.map((id) => labels[id] ?? id).join(", ")}
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      )}
    </div>
  );
}

function SwotCard({
  title,
  items,
  emptyText,
}: {
  title: string;
  items: PickPoint[];
  emptyText: string;
}) {
  return (
    <div className="space-y-2 rounded-lg border bg-card p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {items.map((item, i) => (
            <li key={i} className="space-y-0.5">
              <p className="font-medium break-words">{item.title}</p>
              <p className="text-xs text-muted-foreground break-words">{item.text}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SourceRefs({ ids }: { ids: string[] }) {
  if (ids.length === 0) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Sources:{" "}
      {ids.map((id, i) => (
        <span key={id}>
          {i > 0 && ", "}
          <a href={`#source-${id}`} className="underline underline-offset-2 hover:text-foreground">
            {id}
          </a>
        </span>
      ))}
    </p>
  );
}

export function CompanyReport({
  runId,
  data,
}: {
  runId: string;
  data: CompanyResearchView & { assessment?: Assessment | null };
}) {
  const { name, industry, questions, labels, output, assessment } = data;
  const questionById = new Map(questions.map((q) => [q.id, q]));
  const answerById = new Map(output.answers.map((a) => [a.questionId, a]));
  const isSample = output.model === "sample";
  const [settings] = useRunSettings();
  const note = output.valuationNote;

  const removedLabel =
    output.removedByReview === 1
      ? "1 claim was removed by the checker."
      : `${output.removedByReview} claims were removed by the checker.`;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:px-6">
      {isSample && (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-foreground"
        >
          <InfoIcon className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <p className="font-medium">Sample data: no AI research has run yet.</p>
        </div>
      )}

      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-baseline gap-2">
            <h1 className="text-2xl font-semibold tracking-tight break-words">{name}</h1>
            <span className="font-mono text-sm text-muted-foreground">{output.symbol}</span>
          </div>
          {industry && <p className="text-sm text-muted-foreground">{industry}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/ready-to-buy/run/${encodeURIComponent(runId)}${settingsQuery(settings)}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <ArrowLeftIcon />
            Back to run
          </Link>
          <Link
            href={`/company/${encodeURIComponent(output.symbol)}`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Company page
          </Link>
        </div>
      </header>

      {/* Confidence score breakdown when assessed */}
      {assessment && (
        <ScoreBreakdown
          assessment={assessment}
          redFlags={output.redFlags}
          objections={output.objections}
          research={output}
          isSample={isSample}
        />
      )}

      {assessment && <ValuationPanel facts={assessment.valuation} />}
      {note && noteFits(note, valuation(assessment?.valuation)) && (
        <div className="grid gap-4 md:grid-cols-2">
          <PointBlock title="Why the price looks this way" point={note.why} emptyText="" labels={labels} />
          <PointBlock title="Why this could be wrong" point={note.couldBeWrong} emptyText="" labels={labels} />
        </div>
      )}

      {!isSample && (
        <section aria-labelledby="price-heading" className="space-y-2 rounded-lg border bg-card p-4">
          <h2 id="price-heading" className="text-sm font-semibold">Price chart</h2>
          <p className="text-xs text-muted-foreground">Up to date prices. The score uses the prices from the day of the research.</p>
          <TechnicalsPanel symbol={output.symbol} />
        </section>
      )}

      {/* 1. Headline */}
      <PointBlock
        title="Headline"
        point={output.story.headline}
        emptyText="No headline has been written yet."
        labels={labels}
      />

      {/* 2. Why it could work beside The case against, equally prominent */}
      <div className="grid gap-4 md:grid-cols-2">
        <PointBlock
          title="Why it could work"
          point={output.story.whyItCouldWork}
          emptyText="No summary written yet."
          labels={labels}
        />
        <PointBlock
          title="The case against"
          point={output.story.caseAgainst}
          emptyText="No counter-case written yet."
          labels={labels}
        />
      </div>

      {/* 3. Objections */}
      <section aria-labelledby="objections-heading" className="space-y-3 rounded-lg border bg-card p-4">
        <h2 id="objections-heading" className="text-sm font-semibold">
          Objections raised
        </h2>
        {output.objections.length === 0 ? (
          <p className="text-sm text-muted-foreground">No objections were recorded.</p>
        ) : (
          <ul className="space-y-3">
            {output.objections.map((obj) => (
              <li key={obj.id} className="space-y-1 rounded-md border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={obj.severity === 3 ? "destructive" : "secondary"}
                  >
                    {SEVERITY_LABELS[obj.severity]}
                  </Badge>
                  {obj.questionId && (
                    <span className="text-xs text-muted-foreground">
                      About: {questionById.get(obj.questionId)?.text ?? obj.questionId}
                    </span>
                  )}
                </div>
                <p className="break-words">{obj.text}</p>
                <SourceRefs ids={obj.sourceIds} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4. Future growth */}
      <PointBlock
        title="Future growth"
        point={output.story.futureGrowth}
        emptyText="No future growth story written yet."
        labels={labels}
      />

      {/* 5. Answers grouped by domain */}
      <section aria-labelledby="answers-heading" className="space-y-4">
        <h2 id="answers-heading" className="text-lg font-semibold tracking-tight">
          Research answers
        </h2>
        {DOMAIN_ORDER.map((domain) => {
          const domainQuestions = questions.filter((q) => q.domain === domain);
          const extraAnswers = output.answers.filter(
            (a) => !questionById.has(a.questionId) && a.questionId.startsWith(`${domain}.`)
          );
          // No longer asked. Shown only in reports made when it was.
          if (domain === "crowd" && domainQuestions.length === 0 && extraAnswers.length === 0) return null;
          if (domainQuestions.length === 0 && extraAnswers.length === 0) {
            return (
              <div key={domain} className="rounded-lg border bg-card p-4">
                <h3 className="text-sm font-semibold">{DOMAIN_LABELS[domain]}</h3>
                <p className="mt-1 text-xs text-muted-foreground">No questions asked for this area.</p>
              </div>
            );
          }

          return (
            <div key={domain} className="space-y-3 rounded-lg border bg-card p-4">
              <h3 className="text-sm font-semibold">{DOMAIN_LABELS[domain]}</h3>
              <ul className="divide-y">
                {domainQuestions.map((q) => {
                  const ans = answerById.get(q.id);
                  const scoreText =
                    ans && ans.score !== null
                      ? SCORE_LABELS[String(ans.score)] ?? String(ans.score)
                      : "not answered";
                  return (
                    <li key={q.id} className="space-y-1 py-3 first:pt-0 last:pb-0 text-sm">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                        <p className="font-medium break-words">{q.text}</p>
                        <span className="flex shrink-0 flex-wrap items-center gap-1.5 self-start">
                          {ans && ans.score !== null && !isCounted(q.id, output.byCode) && <LessCertain />}
                          <Badge variant="outline">{scoreText}</Badge>
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground break-words">
                        {ans?.reason || "No reliable evidence was found either way."}
                      </p>
                      {ans && <SourceRefs ids={ans.sourceIds} />}
                    </li>
                  );
                })}
                {extraAnswers.map((ans) => {
                  const scoreText =
                    ans.score !== null
                      ? SCORE_LABELS[String(ans.score)] ?? String(ans.score)
                      : "not answered";
                  return (
                    <li key={ans.questionId} className="space-y-1 py-3 first:pt-0 last:pb-0 text-sm">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                        <p className="font-medium break-words">{ans.questionId}</p>
                        <Badge variant="outline" className="shrink-0 self-start">
                          {scoreText}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground break-words">
                        {ans.reason || "No reliable evidence was found either way."}
                      </p>
                      <SourceRefs ids={ans.sourceIds} />
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </section>

      {/* 6. Red flags */}
      <section aria-labelledby="red-flags-heading" className="space-y-3 rounded-lg border bg-card p-4">
        <h2 id="red-flags-heading" className="text-sm font-semibold">
          Red flags
        </h2>
        {output.redFlags.length === 0 ? (
          <p className="text-sm text-muted-foreground">No red flags recorded.</p>
        ) : (
          <ul className="space-y-2">
            {output.redFlags.map((flag, i) => (
              <li
                key={i}
                className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
              >
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium text-destructive">
                    {flag.stage === "alleged" ? "Open allegation, not proven" : (RED_FLAG_LABELS[flag.type] ?? flag.type)}
                  </p>
                  <p className="text-xs text-foreground break-words">{flag.detail}</p>
                  <SourceRefs ids={flag.sourceIds} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 7. SWOT */}
      <section aria-labelledby="swot-heading" className="space-y-3">
        <h2 id="swot-heading" className="text-lg font-semibold tracking-tight">
          Strengths, weaknesses, opportunities and threats
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <SwotCard title="Strengths" items={output.story.strengths} emptyText="None listed yet." />
          <SwotCard title="Weaknesses" items={output.story.weaknesses} emptyText="None listed yet." />
          <SwotCard title="Opportunities" items={output.story.opportunities} emptyText="None listed yet." />
          <SwotCard title="Threats" items={output.story.threats} emptyText="None listed yet." />
        </div>
      </section>

      {/* 8. What would change this view */}
      <section aria-labelledby="change-heading" className="space-y-2 rounded-lg border bg-card p-4">
        <h2 id="change-heading" className="text-sm font-semibold">
          What would change this view
        </h2>
        {output.story.wouldChange.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing listed yet.</p>
        ) : (
          <ul className="list-disc space-y-1.5 pl-4 text-sm">
            {output.story.wouldChange.map((item, i) => (
              <li key={i}>
                <span className="font-medium">{item.title}:</span>{" "}
                <span className="text-muted-foreground break-words">{item.text}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 9. Documents used and refused */}
      <section aria-labelledby="docs-heading" className="space-y-3 rounded-lg border bg-card p-4">
        <h2 id="docs-heading" className="text-sm font-semibold">
          Documents used and refused
        </h2>
        {output.documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">No documents were recorded for this run.</p>
        ) : (
          <ul className="space-y-2">
            {output.documents.map((doc, i) => (
              <li
                key={i}
                className={cn(
                  "flex flex-col gap-1.5 rounded-md border px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between",
                  doc.status === "used" ? "border-emerald-600/30 bg-emerald-500/5" : "bg-muted/20"
                )}
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium break-words">{doc.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {DOC_KIND_LABELS[doc.kind] ?? doc.kind} · {doc.period ?? "Period unknown"}
                  </p>
                </div>
                <Badge variant="outline" className="shrink-0 gap-1 self-start">
                  {doc.status === "used" ? (
                    <CheckCircle2Icon className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <XCircleIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  )}
                  {DOC_STATUS_LABELS[doc.status] ?? doc.status}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 10. Gaps */}
      <section aria-labelledby="gaps-heading" className="space-y-2 rounded-lg border bg-card p-4">
        <h2 id="gaps-heading" className="text-sm font-semibold">
          Gaps in the evidence
        </h2>
        {output.gaps.length === 0 ? (
          <p className="text-sm text-muted-foreground">No gaps recorded.</p>
        ) : (
          <ul className="list-disc space-y-1 pl-4 text-sm text-muted-foreground">
            {output.gaps.map((gap, i) => (
              <li key={i} className="break-words">
                {gap}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 11. Claims removed by checker */}
      <section aria-labelledby="checker-heading" className="rounded-lg border bg-card p-4">
        <h2 id="checker-heading" className="text-sm font-semibold">
          Checker summary
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{removedLabel}</p>
      </section>

      {/* 12. Sources */}
      <section aria-labelledby="sources-heading" className="space-y-2 rounded-lg border bg-card p-4">
        <h2 id="sources-heading" className="text-sm font-semibold">
          Sources
        </h2>
        {output.sources.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sources recorded.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {output.sources.map((source) => {
              const safeUrl = isSafeHttpUrl(source.url) ? source.url : null;
              return (
                <li key={source.id} id={`source-${source.id}`} className="flex scroll-mt-20 flex-wrap items-baseline gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{source.id}</span>
                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 break-words underline-offset-2 hover:underline"
                    >
                      <span>{source.title}</span>
                      <ExternalLinkIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="break-words">
                      {source.title}{" "}
                      <span className="text-xs text-muted-foreground">(your file)</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <footer className="border-t pt-4 text-xs text-muted-foreground">
        Research to help you decide, not investment advice. Not from a SEBI-registered adviser.
      </footer>
    </div>
  );
}
