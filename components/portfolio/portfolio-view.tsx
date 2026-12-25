"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ActivityIcon, ArrowRightIcon, Loader2Icon, ShieldAlertIcon, Trash2Icon } from "lucide-react";
import { AddCompanyDialog } from "@/components/portfolio/add-company-dialog";
import { SegmentBars, SentimentPill } from "@/components/portfolio/parts";
import { fraunces } from "@/components/research/fonts";
import { TONE } from "@/components/research/tone";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelativeDate } from "@/lib/format";
import { HEALTH_STEPS, type HealthJob, type HealthStep } from "@/lib/portfolio/progress";
import { SEGMENTS } from "@/lib/portfolio/segments";
import { startCheck } from "@/lib/portfolio/start";
import { removeCompany, usePortfolio } from "@/lib/portfolio/storage";
import { percent, SENTIMENT_LABEL, summarise, toneOfHealth, toneOfSentiment, type CompanyRow } from "@/lib/portfolio/view";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";

const STEP_LABEL: Record<HealthStep, string> = {
  figures: "figures", news: "news", future: "plans", macro: "economy", industry: "industry", review: "checking sources", report: "writing the report",
};
const active = (job?: HealthJob) => job?.state === "queued" || job?.state === "running";

function Progress({ job }: { job: HealthJob }) {
  const working = HEALTH_STEPS.filter((s) => job.steps[s] === "working");
  return (
    <div className="max-w-md min-w-48 space-y-1.5" role="status">
      <p className="flex items-center gap-2 text-sm text-r-ink">
        {job.state === "queued" ? "Waiting for a free slot" : <><Loader2Icon className="size-3.5 shrink-0 animate-spin text-r-accent" aria-hidden /> {working.length ? `Working on ${working.map((s) => STEP_LABEL[s]).join(", ")}` : "Starting"}</>}
      </p>
      <div className="flex gap-0.5" aria-hidden>
        {HEALTH_STEPS.map((s) => (
          <span key={s} className={`h-1.5 flex-1 rounded-full ${job.steps[s] === "done" ? "bg-r-good" : job.steps[s] === "working" ? "animate-pulse bg-r-accent" : "bg-r-line"}`} />
        ))}
      </div>
    </div>
  );
}

function Summary({ rows }: { rows: CompanyRow[] }) {
  const { checked, average, counts, concentration, attention } = summarise(rows);
  if (!checked) return null;
  return (
    <section aria-label="Portfolio summary" className="grid gap-6 rounded-3xl border border-r-line bg-r-raised p-6 md:grid-cols-[auto_1fr] md:gap-10 md:p-8">
      <div className="max-w-52">
        <p className="text-sm text-r-soft">Average health</p>
        <p className={`mt-1 font-display text-6xl leading-none font-semibold tabular-nums ${TONE[toneOfHealth(average)].text}`}>{average ?? "–"}</p>
        <p className="mt-2 text-xs text-r-soft">Out of 100, across {checked} checked. 50 is an even balance.</p>
      </div>
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex h-3 gap-0.5" aria-hidden>
            {counts.map((c) => <span key={c.sentiment} className={`rounded-full ${TONE[toneOfSentiment(c.sentiment)].bg} ${c.sentiment.startsWith("very") ? "" : "opacity-65"}`} style={{ flexGrow: c.count }} />)}
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-r-ink">
            {counts.map((c) => <li key={c.sentiment}><span className="font-mono tabular-nums">{c.count}</span> {SENTIMENT_LABEL[c.sentiment].toLowerCase()}</li>)}
          </ul>
        </div>
        <ul className="space-y-1.5 text-[15px] leading-relaxed text-r-ink">
          {attention.length > 0 && <li className="flex gap-2"><ShieldAlertIcon className="mt-1 size-4 shrink-0 text-r-bad" aria-hidden /> Look at first: {attention.map((r) => r.symbol).join(", ")}</li>}
          {concentration && <li className="text-r-soft">{concentration.count} of {rows.length} companies are in {concentration.sector}, so one event can move them together.</li>}
        </ul>
      </div>
    </section>
  );
}

export function PortfolioView() {
  const companies = usePortfolio();
  const symbols = companies?.map((c) => c.symbol) ?? [];
  const query = symbols.length ? `?symbols=${encodeURIComponent(symbols.join(","))}` : null;
  const saved = useSWR<{ companies: CompanyRow[] }>(query && `/api/portfolio${query}`, fetcher, { keepPreviousData: true });
  const run = useSWR<{ canRun: boolean; jobs: HealthJob[] }>(`/api/portfolio/check${query ?? ""}`, fetcher, {
    keepPreviousData: true,
    refreshInterval: (d) => (d?.jobs.some(active) ? 2000 : 0),
  });
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const jobs = new Map(run.data?.jobs.map((j) => [j.symbol, j]));
  const finished = run.data?.jobs.filter((j) => j.state === "done").map((j) => j.symbol).join() ?? "";
  const reload = saved.mutate;
  useEffect(() => {
    if (finished) reload();
  }, [finished, reload]);

  if (!companies) return <Skeleton className="mx-auto mt-10 h-80 w-full max-w-6xl rounded-3xl" />;

  const found = new Map(saved.data?.companies.map((c) => [c.symbol, c]));
  const rows: CompanyRow[] = companies.map((c) => {
    const row = found.get(c.symbol);
    return { symbol: c.symbol, name: row?.name ?? c.name, sector: row?.sector ?? null, check: row?.check ?? null };
  });
  // Companies checked in the last day start unticked, so a click does not pay for the same answer again.
  const isPicked = (r: CompanyRow) => !active(jobs.get(r.symbol)) && (picked[r.symbol] ?? (found.has(r.symbol) && !r.check?.recent));
  const chosen = rows.filter(isPicked).map((r) => r.symbol);
  const canRun = !!run.data?.canRun;

  async function check() {
    setStarting(true);
    setProblem(null);
    const failed = await startCheck(chosen);
    if (failed) setProblem(failed);
    else setPicked({});
    await run.mutate();
    setStarting(false);
  }

  return (
    <div className={`research ${fraunces.variable} mx-auto max-w-7xl space-y-8 px-4 py-10 text-r-ink md:px-6`}>
      <header className="space-y-3">
        <h1 className="font-display text-4xl leading-tight font-semibold tracking-tight md:text-5xl">How healthy are your companies?</h1>
        <p className="max-w-2xl text-[15px] leading-relaxed text-r-soft">
          Add the companies you hold or follow. Analysts read today&apos;s news, the economy, the industry and each company&apos;s plans, compare it with its
          competitors, and write a report with its sentiment and what is driving it.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <AddCompanyDialog symbols={symbols} />
          {canRun && rows.length > 0 && (
            <Button size="lg" onClick={check} disabled={starting || !chosen.length} className="h-10 gap-2 rounded-full bg-r-accent px-5 text-r-on-accent hover:bg-r-accent/90">
              <ActivityIcon className="size-4" aria-hidden />
              {chosen.length ? `Check health of ${chosen.length} ${chosen.length === 1 ? "company" : "companies"}` : "Tick companies to check"}
              {chosen.length > 0 && <span className="text-xs font-normal opacity-75">uses AI credit</span>}
            </Button>
          )}
        </div>
        {run.data && !canRun && rows.length > 0 && (
          <p className="text-sm text-r-soft">New health checks are switched off here. Set PORTFOLIO_RUN_ENABLED=true in .env on this computer and restart the app. Saved reports still open.</p>
        )}
        {problem && <p role="alert" className="text-sm text-r-bad">{problem}</p>}
        {saved.error && <p role="alert" className="text-sm text-r-bad">{extractErrorMessage(saved.error, "Failed to load the portfolio")}</p>}
      </header>

      {rows.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-r-line bg-r-surface p-10 text-center">
          <h2 className="font-display text-2xl font-semibold">Your portfolio is empty</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-r-soft">Add up to 20 companies. The list stays in this browser.</p>
        </div>
      ) : (
        <>
          <Summary rows={rows} />
          <div className="overflow-x-auto rounded-3xl border border-r-line bg-r-raised">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-r-soft">
                  {canRun && <th className="w-10 py-3 pl-5"><span className="sr-only">Check</span></th>}
                  <th className="px-4 py-3 font-medium">Company</th>
                  <th className="px-4 py-3 font-medium">Health</th>
                  <th className="hidden px-4 py-3 font-medium lg:table-cell" title={SEGMENTS.map((s) => s.label).join(", ")}>Six areas</th>
                  <th className="hidden px-4 py-3 text-right font-medium md:table-cell">Now</th>
                  <th className="hidden px-4 py-3 text-right font-medium md:table-cell">Record</th>
                  <th className="hidden px-4 py-3 text-right font-medium md:table-cell">1 year</th>
                  <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const job = jobs.get(r.symbol);
                  const c = r.check;
                  const year = c?.againstNifty.find((x) => x.years === 1);
                  return (
                    <tr key={r.symbol} className="border-t border-r-line align-middle">
                      {canRun && (
                        <td className="py-4 pl-5">
                          <input type="checkbox" aria-label={`Check ${r.name}`} className="size-4 accent-r-accent" checked={isPicked(r)} disabled={active(job)} onChange={(e) => setPicked({ ...picked, [r.symbol]: e.target.checked })} />
                        </td>
                      )}
                      <td className="max-w-80 min-w-44 px-4 py-4">
                        <Link href={`/company/${encodeURIComponent(r.symbol)}`} className="font-medium hover:underline">{r.name}</Link>
                        <p className="text-xs text-r-soft"><span className="font-mono">{r.symbol}</span>{r.sector && ` · ${r.sector}`}</p>
                        {c?.headline && <p className="mt-1.5 hidden text-xs leading-relaxed text-r-soft xl:block">{c.headline}</p>}
                      </td>
                      {active(job) ? (
                        <td colSpan={5} className="px-4 py-4"><Progress job={job!} /></td>
                      ) : (
                        <>
                          <td className="px-4 py-4">
                            {c ? (
                              <div className="flex items-center gap-3">
                                <span className={`w-9 font-display text-2xl font-semibold tabular-nums ${TONE[toneOfHealth(c.health)].text}`}>{c.health ?? "–"}</span>
                                <div>
                                  <SentimentPill sentiment={c.sentiment} />
                                  {c.redFlags > 0 && <p className="mt-1 flex items-center gap-1 text-xs text-r-bad"><ShieldAlertIcon className="size-3.5" aria-hidden /> Serious problem</p>}
                                </div>
                              </div>
                            ) : found.has(r.symbol) || saved.error ? <span className="text-r-soft">Not checked yet</span> : <Skeleton className="h-6 w-28" />}
                            {job?.state === "failed" && <p className="mt-1.5 max-w-72 text-xs break-words text-r-bad">Last check failed, nothing was saved: {job.error}</p>}
                          </td>
                          <td className="hidden px-4 py-4 lg:table-cell">{c && <SegmentBars segments={c.segments} />}</td>
                          <td className="hidden px-4 py-4 text-right font-mono tabular-nums md:table-cell">{c?.nowScore ?? "–"}</td>
                          <td className="hidden px-4 py-4 text-right font-mono tabular-nums md:table-cell">{c?.recordScore ?? "–"}</td>
                          <td className="hidden px-4 py-4 text-right whitespace-nowrap md:table-cell">
                            {year ? <><span className="font-mono tabular-nums">{percent(year.stock, true)}</span><span className="block text-xs text-r-soft">Nifty {percent(year.nifty, true)}</span></> : "–"}
                          </td>
                        </>
                      )}
                      <td className="px-4 py-4">
                        <div className="flex items-center justify-end gap-1">
                          {c && (
                            <div className="text-right">
                              <Link href={`/portfolio/${encodeURIComponent(r.symbol)}`} className="inline-flex items-center gap-1 rounded-full bg-r-accent/12 px-3 py-1.5 text-sm font-medium whitespace-nowrap text-r-accent hover:bg-r-accent/20">
                                Read report <ArrowRightIcon className="size-3.5" aria-hidden />
                              </Link>
                              <p className="mt-1 text-[11px] whitespace-nowrap text-r-soft">Checked {formatRelativeDate(c.createdAt).toLowerCase()}</p>
                            </div>
                          )}
                          <Button variant="ghost" size="icon" aria-label={`Remove ${r.name}`} className="text-r-soft" onClick={() => removeCompany(r.symbol)}><Trash2Icon className="size-4" /></Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="max-w-3xl text-xs leading-relaxed text-r-soft">
            Six areas, left to right: {SEGMENTS.map((s) => s.label.toLowerCase()).join(", ")}. Now covers the first four and Record the last two; Now counts for 70 of 100.
            This is research information, not advice to buy or sell, and has not been proven to predict returns.
          </p>
        </>
      )}
    </div>
  );
}
