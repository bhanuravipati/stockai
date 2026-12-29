"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import type { RunFunnel } from "@/lib/picks/run-view";
import { rankWinners, type WinnerCard } from "@/lib/picks/winners";
import { buttonVariants } from "@/components/ui/button";
import { EXCLUSION_LABELS, formatSnapshotDate } from "./labels";
import { RunSettings, useRunSettings } from "./run-settings";
import { WinnerCardView } from "./winner-card";

const LEFT_OUT_LABELS = { ...EXCLUSION_LABELS, not_chosen: "You did not choose it" };
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

/** The ranked result of a finished run. */
export function Winners({ runId, cards, funnel }: { runId: string; cards: WinnerCard[]; funnel?: RunFunnel }) {
  const [settings, change] = useRunSettings();
  const { hold, risk } = settings;
  const winners = useMemo(() => rankWinners(cards, { hold, risk }), [cards, hold, risk]);
  const top = winners.filter((w) => w.judgement.verdict === "top_pick").length;
  const pricesFrom = formatSnapshotDate(cards.map((c) => c.pricedAt).sort()[0] ?? null);

  const steps = [
    ...(funnel ? [`${count(funnel.screened, "company", "companies")} screened`, `${funnel.matched.toLocaleString("en-IN")} matched`, `${funnel.inIndustries} in your industries`] : []),
    `${cards.length} studied`,
    count(top, "top pick"),
  ];

  return (
    <div className="space-y-5">
      <header className="space-y-4">
        <Link href="/ready-to-buy" className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2" })}>
          <ArrowLeftIcon />
          Back to Ready to Buy
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">Ready to Buy: results</h1>
            <p className="text-sm text-muted-foreground tabular-nums">{steps.join(" → ")}</p>
            {pricesFrom && <p className="text-xs text-muted-foreground">Prices and figures from {pricesFrom}</p>}
          </div>
          <RunSettings value={settings} onChange={change} />
        </div>
      </header>

      <div role="status">
        {top === 0 && (
          <div className="space-y-1 rounded-lg border bg-muted/30 p-4">
            <p className="font-semibold">Nothing here is strong enough today</p>
            <p className="text-sm text-muted-foreground">
              That is a finished result, not an error. The closest companies come first, each with what holds it back.
            </p>
          </div>
        )}
      </div>

      <ol className="space-y-4" aria-label="Companies, best first">
        {winners.map((winner, i) => (
          <li key={winner.card.symbol}>
            <WinnerCardView rank={i + 1} winner={winner} runId={runId} settings={settings} />
          </li>
        ))}
      </ol>

      <p className="text-xs text-muted-foreground">
        How far to trust this: in our checks of six companies, the AI answers that count towards the score were right about 82% of the time. On other companies it may be less.
      </p>

      {funnel && funnel.leftOut.length > 0 && (
        <details className="rounded-lg border bg-card px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">{funnel.leftOut.length} left out, and why</summary>
          <ul className="mt-3 divide-y text-sm">
            {funnel.leftOut.map((c) => (
              <li key={c.symbol} className="flex flex-wrap justify-between gap-x-4 py-1.5">
                <Link href={`/company/${encodeURIComponent(c.symbol)}`} className="hover:underline">{c.name}</Link>
                <span className="text-xs text-muted-foreground">{LEFT_OUT_LABELS[c.reason]}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
