"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { ArrowLeftIcon, LinkIcon, Loader2Icon, PlayIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RankedRow } from "@/lib/picks/types";
import type { RunFunnel } from "@/lib/picks/run-view";
import { needsAnnualReport } from "@/lib/picks/document-slots";
import { settingsQuery, type PickState } from "@/lib/picks/url";
import { formatPeerValue } from "@/lib/peer-columns";
import { fetcher } from "@/lib/swr-fetcher";
import { DocumentsStep, useDocuments } from "./documents-step";
import { TechnicalsPanel } from "./technicals-panel";
import { HOLD_OPTIONS, RISK_OPTIONS, formatScore, peerColumn } from "./labels";

const MARKET_CAP_COL = peerColumn("marketCap");
const PE_COL = peerColumn("peRatio");
const ROE_COL = peerColumn("roe");

interface ReviewStepProps {
  state: PickState;
  /** The ticked companies, in any order. */
  selected: RankedRow[];
  instructions: string;
  /** How the companies were chosen, kept with the run. */
  funnel: RunFunnel;
  onBack: () => void;
  onCopyLink: () => void;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words whitespace-pre-wrap">{children}</dd>
    </div>
  );
}

export function ReviewStep({ state, selected, instructions, funnel, onBack, onCopyLink }: ReviewStepProps) {
  const router = useRouter();
  const [starting, setStarting] = useState<"sample" | "research" | null>(null);
  const [confirmingResearch, setConfirmingResearch] = useState(false);
  const [startError, setStartError] = useState<{ message: string; existingRunId?: string } | null>(null);

  const { data: access } = useSWR<{ research: boolean; inputTokensPerCompany?: number | null }>(
    "/api/picks/run/access",
    fetcher,
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    }
  );
  const researchEnabled = access?.research === true;
  const estimateText =
    typeof access?.inputTokensPerCompany === "number" && Number.isFinite(access.inputTokensPerCompany)
      ? `Recent companies used about ${(access.inputTokensPerCompany / 1_000_000).toFixed(1)} million input tokens each.`
      : "No estimate yet.";

  const groups = state.ind
    .map((industry) => ({
      industry,
      rows: selected
        .filter((r) => r.company.industry === industry)
        .sort((a, b) => (b.score ?? -1) - (a.score ?? -1)),
    }))
    .filter((g) => g.rows.length > 0);

  const chosen = groups.flatMap((g) => g.rows.map((r) => ({ symbol: r.company.symbol, name: r.company.name })));
  const documents = useDocuments(chosen.map((c) => c.symbol));

  async function handleStartRun(mode: "sample" | "research") {
    setStarting(mode);
    setConfirmingResearch(false);
    setStartError(null);
    try {
      const res = await fetch("/api/picks/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbols: selected.map((r) => r.company.symbol),
          instructions,
          mode,
          funnel,
        }),
      });
      const body = (await res.json().catch(() => null)) as { runId?: unknown; error?: unknown } | null;
      const runId = typeof body?.runId === "string" && body.runId ? body.runId : undefined;
      const errorMsg =
        typeof body?.error === "string" && body.error
          ? body.error
          : `Could not start the run (${res.status}).`;

      if (res.status === 202 && runId) {
        router.push(`/ready-to-buy/run/${encodeURIComponent(runId)}${settingsQuery(state)}`);
        return;
      }

      if (res.status === 409) {
        setStartError({ message: errorMsg, existingRunId: runId });
        return;
      }

      setStartError({ message: errorMsg });
    } catch {
      setStartError({ message: "Could not reach the server to start the run. Try again." });
    } finally {
      setStarting(null);
    }
  }

  return (
    <section aria-labelledby="review-heading" className="space-y-5">
      <div>
        <h2 id="review-heading" className="text-lg font-semibold tracking-tight">
          Your selection
        </h2>
        <p className="text-sm text-muted-foreground">
          {selected.length} {selected.length === 1 ? "company" : "companies"} in {groups.length}{" "}
          {groups.length === 1 ? "industry" : "industries"}. Check it, or go back to change it.
        </p>
      </div>

      <dl className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2">
        <Detail label="Screen">
          <span className="font-mono">{state.q}</span>
        </Detail>
        <Detail label="Companies you removed">{state.drop.length ? state.drop.join(", ") : "None"}</Detail>
        <Detail label="How long you would hold">{HOLD_OPTIONS.find((o) => o.value === state.hold)?.label}</Detail>
        <Detail label="Risk you accept">{RISK_OPTIONS.find((o) => o.value === state.risk)?.label}</Detail>
        <div className="sm:col-span-2">
          <Detail label="Anything we should look into">{instructions.trim() || "Nothing added"}</Detail>
        </div>
      </dl>

      {groups.map(({ industry, rows }) => (
        <div key={industry} className="space-y-1 rounded-lg border bg-card p-4">
          <h3 className="text-base font-semibold">{industry}</h3>
          <ul className="divide-y">
            {rows.map((row) => (
              <li key={row.company.symbol} className="space-y-1.5 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <div>
                  <Link href={`/company/${encodeURIComponent(row.company.symbol)}`} className="text-sm font-medium hover:underline">
                    {row.company.name}
                  </Link>
                  <span className="ml-1.5 font-mono text-xs text-muted-foreground">{row.company.symbol}</span>
                </div>
                <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                  <span>Rank {formatScore(row.score)} / 100</span>
                  <span>MCap {formatPeerValue(MARKET_CAP_COL, row.company.marketCap)}</span>
                  <span>P/E {formatPeerValue(PE_COL, row.company.peRatio)}</span>
                  <span>ROE {formatPeerValue(ROE_COL, row.company.roe)}</span>
                </div>
                </div>
                <TechnicalsPanel symbol={row.company.symbol} />
              </li>
            ))}
          </ul>
        </div>
      ))}

      <DocumentsStep companies={chosen} documents={documents} />

      <div className="space-y-3 border-t pt-5">
        <div className="flex flex-wrap items-center gap-2">
          {researchEnabled ? (
            <>
              <Button
                size="sm"
                onClick={() => setConfirmingResearch(true)}
                disabled={starting !== null || selected.length === 0 || confirmingResearch || !documents.ready || documents.working}
              >
                {starting === "research" ? <Loader2Icon className="animate-spin" /> : <PlayIcon />}
                Start research
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleStartRun("sample")}
                disabled={starting !== null || selected.length === 0}
              >
                {starting === "sample" && <Loader2Icon className="animate-spin" />}
                Try with sample data
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              onClick={() => handleStartRun("sample")}
              disabled={starting !== null || selected.length === 0}
            >
              {starting === "sample" ? <Loader2Icon className="animate-spin" /> : <PlayIcon />}
              Try with sample data
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={onBack}>
            <ArrowLeftIcon />
            Back to edit
          </Button>
          <Button size="sm" variant="outline" onClick={onCopyLink}>
            <LinkIcon />
            Copy link
          </Button>
        </div>

        {researchEnabled && !documents.ready && !documents.loadError && (
          <p className="text-xs text-muted-foreground">
            {documents.lacking.length > 0
              ? needsAnnualReport(chosen.filter((c) => documents.lacking.includes(c.symbol)).map((c) => c.name))
              : "Reading your saved files."}
          </p>
        )}

        {!researchEnabled && (
          <p className="text-xs text-muted-foreground">
            Real research is switched off. Set PICKS_RUN_ENABLED=true in .env and restart the app to turn it on.
          </p>
        )}

        {confirmingResearch && (
          <div className="space-y-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <p className="text-foreground">
              This uses AI credit. Companies researched in the last 7 days with the same instructions and documents are reused free.{" "}
              <span className="text-muted-foreground">{estimateText}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => handleStartRun("research")}
                disabled={starting !== null || !documents.ready || documents.working}
              >
                {starting === "research" && <Loader2Icon className="animate-spin" />}
                Start and spend credit
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setConfirmingResearch(false)}
                disabled={starting !== null}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {startError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            <span>{startError.message}</span>
            {startError.existingRunId && (
              <Link
                href={`/ready-to-buy/run/${encodeURIComponent(startError.existingRunId)}`}
                className="font-medium underline underline-offset-2"
              >
                Open running job
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
