"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { ArrowLeftIcon, ArrowRightIcon, Loader2Icon } from "lucide-react";
import { AnalyseCell } from "@/components/screener/analyse-cell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { bandLabel, bandTone } from "@/lib/equity/view";
import { formatPeerValue, resolvePeerColumns } from "@/lib/peer-columns";
import { VERDICT_STYLES } from "@/lib/picks/verdict-labels";
import { cleanSymbols } from "@/lib/portfolio/symbols";
import { loadScreens } from "@/lib/screener";
import { FRESH_DAYS, MOST_AT_ONCE, QUEUE_KINDS, readyLink, split, type AnalyseBoard, type QueueKind, type QueueStatus } from "@/lib/screener/analyse";
import { choiceQuery, nameOf, readChoice } from "@/lib/screener/families";
import { signed, toneText, VERDICT_LABEL, VERDICT_SIGN } from "@/lib/sentiment/view";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";

const TOOL: Record<QueueKind, { name: string; what: string; minutes: string }> = {
  sentiment: { name: "Sentiment", what: "Why the share looks strong or weak, with sources.", minutes: "3 to 10 minutes" },
  research: { name: "Research", what: "A cited report and a score out of 100.", minutes: "several minutes" },
};
const SHOWN_FIRST = 25;
const MOST_FIGURES = 4;

const BAND_TEXT = { gain: "text-gain", loss: "text-loss", neutral: "", muted: "text-muted-foreground" };
const PICK_TEXT = { top_pick: "text-gain", wait: "text-amber-700 dark:text-amber-300", skip: "text-loss", not_enough_data: "text-muted-foreground" };

const companies = (n: number) => `${n} ${n === 1 ? "company" : "companies"}`;
const days = (n: number) => (n === 1 ? "day" : `${n} days`);

export function AnalyseView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const screen = params.get("screen");
  const choice = useMemo(() => readChoice(params.get("in"), params.get("only")), [params]);
  const picked = useMemo(() => cleanSymbols((params.get("pick") ?? "").split(",")).slice(0, MOST_AT_ONCE), [params]);

  const [name, setName] = useState<string | null>(null);
  // Saved screens are in this browser only, so the name comes after the first render.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setName(loadScreens().find((s) => s.id === screen)?.name ?? null), [screen]);

  const board = useSWR<AnalyseBoard>(q ? `/api/screens/board?q=${encodeURIComponent(q)}${choiceQuery(choice)}` : null, fetcher, { revalidateOnFocus: false });
  const queue = useSWR<QueueStatus>("/api/screens/runs", fetcher, {
    refreshInterval: (s) => (s && QUEUE_KINDS.some((k) => s.jobs[k].some((j) => j.state === "running" || j.state === "queued")) ? 2000 : 0),
  });

  const [showAll, setShowAll] = useState(false);
  const [asking, setAsking] = useState<QueueKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // A finished company has a new report to show.
  const finished = QUEUE_KINDS.flatMap((k) => (queue.data?.jobs[k] ?? []).filter((j) => j.state === "done").map((j) => `${k}${j.symbol}${j.startedAt}`)).join();
  const reload = board.mutate;
  useEffect(() => {
    if (finished) reload();
  }, [finished, reload]);

  const rows = useMemo(() => board.data?.companies ?? [], [board.data]);
  const chosen = useMemo(() => rows.filter((r) => picked.includes(r.symbol)), [rows, picked]);
  const columns = useMemo(() => resolvePeerColumns(board.data?.metricKeys ?? []).slice(0, MOST_FIGURES), [board.data]);

  function pick(symbols: string[]) {
    const next = new URLSearchParams(params.toString());
    if (symbols.length) next.set("pick", symbols.join(","));
    else next.delete("pick");
    setAsking(null);
    setProblem(null);
    router.replace(`${pathname}?${next}`, { scroll: false });
  }
  const mine = chosen.map((r) => r.symbol);
  const toggle = (symbol: string) => pick(mine.includes(symbol) ? mine.filter((s) => s !== symbol) : [...mine, symbol]);

  async function send(method: "POST" | "DELETE", body: object) {
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch("/api/screens/runs", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (response.ok) setAsking(null);
      else setProblem((await response.json().catch(() => null))?.error ?? "That did not work. Try again.");
      await queue.mutate();
    } catch {
      setProblem("Could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  const back = `/screens/new?q=${encodeURIComponent(q)}${screen ? `&screen=${encodeURIComponent(screen)}` : ""}${choiceQuery(choice)}`;
  const shown = showAll ? rows : rows.filter((r, i) => i < SHOWN_FIRST || picked.includes(r.symbol));
  const noIndustry = chosen.filter((r) => !r.industry).map((r) => r.name);

  if (!q) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-muted-foreground">
        Choose a screen first. <Link href="/screens" className="font-medium text-foreground underline underline-offset-2">Your screens</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-6">
      <header className="space-y-2">
        <Link href={back} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeftIcon className="size-3.5" aria-hidden /> Back to the screen</Link>
        <h1 className="text-2xl font-semibold tracking-tight">{name ? `Analyse “${name}”` : "Analyse this screen"}</h1>
        <p className="font-mono text-xs break-words text-muted-foreground">{q}{choice.families.length > 0 && ` · ${nameOf(choice)}`}</p>
        <p className="max-w-prose text-sm text-muted-foreground">
          What our tools last said about each company this screen finds today. Tick up to {MOST_AT_ONCE} and run a tool on all of them.
        </p>
      </header>

      {QUEUE_KINDS.map((kind) => <Progress key={kind} kind={kind} status={queue.data} names={rows} busy={busy} onStop={() => send("DELETE", { kind })} />)}

      {board.isLoading && <Skeleton className="h-96 w-full" />}
      {board.error && <p className="rounded-lg border bg-card p-6 text-sm text-destructive">{extractErrorMessage(board.error, "The companies could not be read")}</p>}
      {board.data && rows.length === 0 && <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">No company passes this screen today.</p>}

      {rows.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-muted-foreground">
              {companies(board.data!.totalMatches)}, largest first{board.data!.totalMatches > rows.length && `. The largest ${rows.length} can be analysed here`}.
            </p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => pick(rows.slice(0, MOST_AT_ONCE).map((r) => r.symbol))}>Tick the {Math.min(MOST_AT_ONCE, rows.length)} largest</Button>
              {mine.length > 0 && <Button size="sm" variant="ghost" onClick={() => pick([])}>Clear</Button>}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th className="w-10 px-3 py-2.5"><span className="sr-only">Choose</span></th>
                  <th className="px-3 py-2.5 font-medium">Company</th>
                  {columns.map((c) => <th key={c.key} title={c.about} className="px-3 py-2.5 text-right font-medium">{c.label}</th>)}
                  <th className="border-l px-3 py-2.5 font-medium">Sentiment</th>
                  <th className="px-3 py-2.5 font-medium">Research</th>
                  <th className="px-3 py-2.5 font-medium">Ready to Buy</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((row) => {
                  const ticked = mine.includes(row.symbol);
                  const job = (kind: QueueKind) => queue.data?.jobs[kind].find((j) => j.symbol === row.symbol);
                  const link = encodeURIComponent(row.symbol);
                  return (
                    <tr key={row.symbol} className={ticked ? "bg-accent/50" : undefined}>
                      <td className="px-3 py-2.5">
                        <input type="checkbox" className="size-4 accent-foreground" checked={ticked} disabled={!ticked && mine.length >= MOST_AT_ONCE} onChange={() => toggle(row.symbol)} aria-label={`Choose ${row.name}`} />
                      </td>
                      <td className="min-w-44 px-3 py-2.5">
                        <Link href={`/company/${link}`} className="font-medium hover:underline">{row.name}</Link>
                        <span className="block text-xs text-muted-foreground">{row.symbol}{row.industry && ` · ${row.industry}`}</span>
                      </td>
                      {columns.map((c) => <td key={c.key} className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">{formatPeerValue(c, row.figures[c.key])}</td>)}
                      <td className="min-w-32 border-l px-3 py-2.5">
                        <AnalyseCell job={job("sentiment")} report={row.sentiment} href={() => `/sentiment?symbol=${link}`} label={(r) => VERDICT_LABEL[r.verdict]} tone={(r) => toneText(VERDICT_SIGN[r.verdict])} score={signed} />
                      </td>
                      <td className="min-w-32 px-3 py-2.5">
                        <AnalyseCell job={job("research")} report={row.research} href={() => `/company/${link}/research`} label={(r) => bandLabel(r.band)} tone={(r) => BAND_TEXT[bandTone(r.band)]} score={(n) => `${n}/100`} />
                      </td>
                      <td className="min-w-32 px-3 py-2.5">
                        <AnalyseCell report={row.picks} href={(r) => `/ready-to-buy/run/${encodeURIComponent(r.runId)}/${link}`} label={(r) => VERDICT_STYLES[r.verdict].label} tone={(r) => PICK_TEXT[r.verdict]} score={(n) => `${n}/100`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!showAll && rows.length > SHOWN_FIRST && <Button size="sm" variant="outline" onClick={() => setShowAll(true)}>Show all {rows.length}</Button>}

          <div className="sticky bottom-3 z-10 space-y-3 rounded-lg border bg-card px-4 py-3 text-sm shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-semibold tabular-nums">{mine.length ? `${companies(mine.length)} ticked` : "Tick companies to analyse"}</span>
              <div className="flex flex-wrap gap-2">
                {QUEUE_KINDS.map((kind) => (
                  <Button key={kind} size="sm" variant={asking === kind ? "default" : "outline"} disabled={!mine.length || busy || !queue.data} onClick={() => { setProblem(null); setAsking(kind); }} title={TOOL[kind].what}>
                    {TOOL[kind].name}
                  </Button>
                ))}
                {mine.length > noIndustry.length ? (
                  <Button size="sm" variant="outline" nativeButton={false} render={<Link href={readyLink(q, chosen)} />} title="The full team, with each company's annual report.">Ready to Buy <ArrowRightIcon /></Button>
                ) : (
                  <Button size="sm" variant="outline" disabled>Ready to Buy <ArrowRightIcon /></Button>
                )}
              </div>
            </div>
            {noIndustry.length > 0 && <p className="text-xs text-muted-foreground">Ready to Buy compares within an industry, so it leaves out {noIndustry.join(", ")}.</p>}
            {asking && queue.data && <Ask kind={asking} rows={chosen} status={queue.data} busy={busy} onStart={(symbols) => send("POST", { kind: asking, symbols })} onCancel={() => setAsking(null)} />}
            {problem && <p role="alert" className="text-destructive">{problem}</p>}
          </div>
        </>
      )}

      <footer className="border-t pt-4 text-xs text-muted-foreground">Research to help you decide, not investment advice. Not from a SEBI-registered adviser.</footer>
    </div>
  );
}

/** Says what a run would do before any credit is spent. */
function Ask({ kind, rows, status, busy, onStart, onCancel }: { kind: QueueKind; rows: AnalyseBoard["companies"]; status: QueueStatus; busy: boolean; onStart: (symbols: string[]) => void; onCancel: () => void }) {
  const [now] = useState(() => Date.now());
  const { name, minutes } = TOOL[kind];
  if (!status.canRun[kind]) return <p className="text-muted-foreground">Running {name} is switched off on this server. Saved results still show.</p>;

  const going = new Set(status.jobs[kind].filter((j) => j.state === "queued" || j.state === "running").map((j) => j.symbol));
  const { start, fresh } = split(kind, rows.filter((r) => !going.has(r.symbol)), now);
  const tooMany = status.left !== null && start.length > status.left;
  return (
    <div className="space-y-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
      <p>
        {start.length ? <><span className="font-medium">{name} for {companies(start.length)}.</span> This uses AI credit. They run one after another, {minutes} each, and you can leave the page.</> : "Nothing new to run."}
        {fresh.length > 0 && ` ${fresh.length} ${fresh.length === 1 ? "has" : "have"} a report from the last ${days(FRESH_DAYS[kind])} and ${fresh.length === 1 ? "is" : "are"} left as ${fresh.length === 1 ? "it is" : "they are"}.`}
        {going.size > 0 && rows.some((r) => going.has(r.symbol)) && " Those already running or waiting are not started twice."}
      </p>
      {status.left !== null && <p className={tooMany ? "text-destructive" : "text-muted-foreground"}>{companies(status.left)} left to research this month{tooMany && ", so untick some"}.</p>}
      <div className="flex gap-2">
        {start.length > 0 && <Button size="sm" disabled={busy || tooMany} onClick={() => onStart(start)}>{busy && <Loader2Icon className="animate-spin" />}Start and spend credit</Button>}
        <Button size="sm" variant="outline" disabled={busy} onClick={onCancel}>{start.length ? "Cancel" : "Close"}</Button>
      </div>
    </div>
  );
}

/** The queue of one tool, while it has anything to do. */
function Progress({ kind, status, names, busy, onStop }: { kind: QueueKind; status?: QueueStatus; names: { symbol: string; name: string }[]; busy: boolean; onStop: () => void }) {
  const jobs = status?.jobs[kind] ?? [];
  const now = jobs.find((j) => j.state === "running");
  const waiting = jobs.filter((j) => j.state === "queued").length;
  if (!now && !waiting) return null;
  const who = now && (names.find((n) => n.symbol === now.symbol)?.name ?? now.symbol);
  return (
    <section aria-live="polite" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm">
      <p className="flex items-center gap-2">
        <Loader2Icon className="size-4 animate-spin" aria-hidden />
        <span><span className="font-semibold">{TOOL[kind].name}:</span> {who ? `working on ${who}` : "waiting for another run to finish"}{waiting > 0 && `, ${waiting} waiting`}.</span>
      </p>
      {waiting > 0 && <Button size="sm" variant="outline" disabled={busy} onClick={onStop}>Stop the rest</Button>}
    </section>
  );
}
