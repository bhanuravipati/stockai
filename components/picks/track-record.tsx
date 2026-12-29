"use client";

import Link from "next/link";
import useSWR from "swr";
import { ArrowDownIcon, ArrowLeftIcon, ArrowUpIcon, MinusIcon } from "lucide-react";
import { ENOUGH, HORIZONS, JUDGE_DAYS, type Outcome, type TrackRecord, type VerdictSummary } from "@/lib/picks/track-record";
import { VERDICT_STYLES } from "@/lib/picks/verdict-labels";
import { formatPercent } from "@/lib/format";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { VerdictBadge } from "./verdict-parts";

const dayFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const day = (date: string) => dayFormat.format(new Date(date));
const percent = (n: number) => formatPercent(Math.round(n * 1000) / 10, { signed: true });
const CELL = "px-2 py-2 first:pl-3 last:pr-3 sm:px-3";
/** The report, then one column for each time after it. */
const ROW = "lg:grid lg:grid-cols-[minmax(0,1fr)_34rem] lg:items-center lg:gap-x-6";

function Result({ outcome }: { outcome: Outcome }) {
  if (outcome.state === "due") return <span className="text-xs text-muted-foreground">Due {day(outcome.on)}</span>;
  if (outcome.state === "missing") return <span className="text-xs font-medium">No price</span>;
  const { share, nifty } = outcome;
  // No green or red: a share that got ahead is good news for a Top pick, but a miss for a Skip.
  const [word, Icon] = share > nifty ? ["Ahead", ArrowUpIcon] : share < nifty ? ["Behind", ArrowDownIcon] : ["Level", MinusIcon];
  return (
    <span className="block tabular-nums">
      <span className="font-semibold">{percent(share)}</span>{" "}
      <span className="inline-flex items-center gap-0.5 text-xs font-medium whitespace-nowrap"><Icon className="size-3" aria-hidden="true" />{word}</span>
      <span className="block text-xs text-muted-foreground">Nifty {percent(nifty)}</span>
    </span>
  );
}

function Summary({ summary }: { summary: VerdictSummary[] }) {
  return (
    <section aria-labelledby="by-verdict" className="space-y-3">
      <div className="space-y-0.5">
        <h2 id="by-verdict" className="text-lg font-semibold">By verdict</h2>
        <p className="text-xs text-muted-foreground">The middle result of each group, so one extreme result cannot sway it.</p>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>{["Verdict", "Share", "Nifty", "Ahead of the Nifty"].map((h) => <th key={h} scope="col" className={cn(CELL, "font-medium")}>{h}</th>)}</tr>
          </thead>
          {HORIZONS.map((days) => ({ days, group: summary.filter((s) => s.days === days) })).filter(({ group }) => group.length > 0).map(({ days, group }) => (
            <tbody key={days} className="divide-y border-t">
              <tr className="bg-muted/40"><th colSpan={4} scope="rowgroup" className="px-3 py-1.5 text-left text-xs font-semibold">After {days} days</th></tr>
              {group.map((s) => (
                <tr key={s.verdict}>
                  <th scope="row" className={cn(CELL, "text-left font-normal whitespace-nowrap")}>{VERDICT_STYLES[s.verdict].label}</th>
                  <td className={cn(CELL, "font-semibold tabular-nums")}>{s.share === null ? "—" : percent(s.share)}</td>
                  <td className={cn(CELL, "tabular-nums")}>{s.nifty === null ? "—" : percent(s.nifty)}</td>
                  <td className={CELL}>{s.ahead} of {s.count}{s.missing > 0 && <span className="text-xs text-muted-foreground"> · {s.missing} without a price</span>}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}

function Loaded({ old, enough, nextDue, summary, rows }: TrackRecord) {
  if (!rows.length) return <p className="rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">No reports yet. Each one is followed from the day it is made.</p>;
  return (
    <>
      <div role="note" className="space-y-1 rounded-lg border bg-card px-4 py-3 text-sm">
        <p className="font-semibold">
          {enough ? `${old} reports are over ${JUDGE_DAYS} days old.` : `Too early to judge: ${old} of the ${ENOUGH} reports needed ${old === 1 ? "is" : "are"} over ${JUDGE_DAYS} days old.`}
        </p>
        <p className="text-muted-foreground">
          {enough ? "Past results do not say what a share will do next." : "A few results can be luck, so they say nothing yet about how good the scores are."}
          {nextDue && ` Next result due ${day(nextDue)}.`}
        </p>
      </div>

      {summary.length > 0 && <Summary summary={summary} />}

      <section aria-labelledby="every-report" className="space-y-3">
        <h2 id="every-report" className="text-lg font-semibold">Every report</h2>
        <div className="rounded-lg border bg-card">
          {/* The times are headings once there is room for four columns; before that each result carries its own. */}
          <div aria-hidden="true" className={cn(ROW, "hidden border-b px-4 py-2 text-xs font-medium text-muted-foreground")}>
            <span>Report</span>
            <div className="grid grid-cols-4 gap-3">{HORIZONS.map((days) => <span key={days}>{days} days</span>)}</div>
          </div>
          <ul className="divide-y">
            {rows.map((r) => {
              const next = HORIZONS.find((days) => r.outcomes[days].state === "due");
              return (
                <li key={`${r.runId}-${r.symbol}`} className={cn(ROW, "space-y-2 p-4 sm:space-y-3 lg:space-y-0 lg:py-3")}>
                  <div className="min-w-0 space-y-1">
                    <Link href={`/ready-to-buy/run/${encodeURIComponent(r.runId)}/${encodeURIComponent(r.symbol)}`} className="text-sm font-medium break-words underline-offset-4 hover:underline">{r.name}</Link>
                    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {day(r.date)} <VerdictBadge verdict={r.verdict} /> {r.score === null ? "No score" : `${r.score} out of 100`}
                    </p>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    {HORIZONS.map((days) => (
                      // On a phone only the next date to come is shown, on one line.
                      <div key={days} className={cn("min-w-0", r.outcomes[days].state === "due" && (days === next ? "max-sm:col-span-2 max-sm:flex max-sm:items-baseline max-sm:gap-1.5" : "max-sm:hidden"))}>
                        <dt className="text-xs text-muted-foreground lg:sr-only">{days} days</dt>
                        <dd><Result outcome={r.outcomes[days]} /></dd>
                      </div>
                    ))}
                  </dl>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section aria-labelledby="how" className="space-y-1 text-xs text-muted-foreground">
        <h2 id="how" className="font-semibold text-foreground">How this is measured</h2>
        <p>From the first close on or after the day of the report to the last close by the due day, for the share and the Nifty 50 over the same days. Dividends are left out of both.</p>
        <p>Verdicts and scores are the ones given that day. Recent runs scores them again by today&apos;s rules, so the two can differ.</p>
        <p>“No price” means the share stopped trading or Yahoo gave no price. These are counted, not hidden.</p>
      </section>
    </>
  );
}

/** What happened after each report, the ones that turned out wrong included. */
export function TrackRecordView() {
  const { data, error, isLoading, isValidating, mutate } = useSWR<TrackRecord>("/api/picks/track-record", fetcher, { revalidateOnFocus: false, shouldRetryOnError: false });
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 md:px-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">Track record</h1>
          <p className="text-sm text-muted-foreground">How each share did after its report, beside the Nifty 50. Every report counts, including the ones that turned out wrong.</p>
        </div>
        <Link href="/ready-to-buy" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}><ArrowLeftIcon />Ready to Buy</Link>
      </header>
      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
          {extractErrorMessage(error, "The track record could not be read.")}
          <Button size="sm" variant="outline" onClick={() => mutate()} disabled={isValidating}>Try again</Button>
        </div>
      ) : data ? <Loaded {...data} /> : null}
    </div>
  );
}
