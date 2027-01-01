"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDownIcon,
  LinkIcon,
  Loader2Icon,
  PlayIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react";
import { QueryEditor } from "@/components/screener/query-editor";
import { ContextualHint } from "@/components/screener/contextual-hint";
import { ReferenceChips } from "@/components/screener/reference-chips";
import { ResearchNote } from "@/components/screener/research-note";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { compileScreen, tokenize, type ScreenError, type ScreenToken } from "@/lib/screener";
import { formatPeerValue, type PeerColumnDef } from "@/lib/peer-columns";
import { extractErrorMessage, FetchError } from "@/lib/swr-fetcher";
import { formatScore, formatSnapshotDate, peerColumn, type FunnelResponse } from "./labels";

const INITIAL_MATCH_LIMIT = 30;

interface ScreenStepProps {
  draft: string;
  onDraftChange: (value: string) => void;
  activeQuery: string;
  dropped: string[];
  onRun: (query: string) => void;
  onCopyLink: () => void;
  onDrop: (symbol: string) => void;
  onRestore: (symbol: string) => void;
  onRestoreAll: () => void;
  data: FunnelResponse | undefined;
  error: unknown;
  isLoading: boolean;
  isValidating: boolean;
  onRetry: () => void;
}

const MARKET_CAP_COL = peerColumn("marketCap");
const PE_COL = peerColumn("peRatio");
const ROE_COL = peerColumn("roe");
const GAP_COL = peerColumn("fairPriceGap");

function isSnapshotLoadingError(error: unknown): boolean {
  if (!(error instanceof FetchError)) return false;
  if (error.status === 503) return true;
  if (error.info && typeof error.info === "object" && "loading" in error.info) {
    return (error.info as { loading?: unknown }).loading === true;
  }
  return false;
}

export function ScreenStep({
  draft,
  onDraftChange,
  activeQuery,
  dropped,
  onRun,
  onCopyLink,
  onDrop,
  onRestore,
  onRestoreAll,
  data,
  error,
  isLoading,
  isValidating,
  onRetry,
}: ScreenStepProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [cursor, setCursor] = useState(draft.length);
  const [localError, setLocalError] = useState<ScreenError | null>(null);
  const [showRef, setShowRef] = useState(false);
  const [showAllMatches, setShowAllMatches] = useState(false);

  const tokens = useMemo(() => tokenize(draft), [draft]);
  const droppedSet = useMemo(() => new Set(dropped), [dropped]);

  const activeMatches = useMemo(
    () => (data?.matches ?? []).filter((r) => !droppedSet.has(r.company.symbol)),
    [data?.matches, droppedSet]
  );

  const droppedMatches = useMemo(
    () => (data?.matches ?? []).filter((r) => droppedSet.has(r.company.symbol)),
    [data?.matches, droppedSet]
  );

  const noIndustryCount = useMemo(
    () => activeMatches.filter((r) => !r.company.industry).length,
    [activeMatches]
  );

  function replaceRange(start: number, end: number, text: string) {
    onDraftChange(draft.slice(0, start) + text + draft.slice(end));
    const pos = start + text.length;
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(pos, pos);
      setCursor(pos);
    });
  }

  function insertAtCursor(text: string) {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    replaceRange(start, end, text);
  }

  function handlePickMetric(token: ScreenToken | null, column: PeerColumnDef) {
    if (token) {
      replaceRange(token.start, token.end, column.label);
    } else {
      insertAtCursor(column.label);
    }
  }

  function handleRun() {
    const trimmed = draft.trim();
    if (!trimmed) {
      setLocalError({ message: "Enter a screen condition to run.", start: 0, end: 0 });
      return;
    }
    const compiled = compileScreen(trimmed);
    if (!compiled.ok) {
      setLocalError(compiled.error);
      return;
    }
    setLocalError(null);
    onRun(trimmed);
  }

  const snapshotDate = formatSnapshotDate(data?.dataAsOf ?? null);
  const visibleMatches = showAllMatches ? activeMatches : activeMatches.slice(0, INITIAL_MATCH_LIMIT);

  return (
    <section aria-labelledby="step-screen-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="step-screen-heading" className="text-lg font-semibold tracking-tight">
            1. Screen
          </h2>
          <p className="text-sm text-muted-foreground">
            Filter the market snapshot with your own conditions and remove any company you do not want.
          </p>
        </div>
        {snapshotDate && data && (
          <p className="text-xs text-muted-foreground">
            Snapshot: {snapshotDate} · the {data.universeSize.toLocaleString("en-IN")} largest companies
          </p>
        )}
      </div>

      <QueryEditor
        ref={textareaRef}
        value={draft}
        onChange={(v) => {
          onDraftChange(v);
          setLocalError(null);
        }}
        onCursorChange={setCursor}
        hasError={!!localError}
      />

      {localError && <p className="text-xs text-destructive">{localError.message}</p>}

      <ContextualHint tokens={tokens} cursor={cursor} onPickMetric={handlePickMetric} />

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={handleRun}>
          <PlayIcon />
          Run screen
        </Button>
        {activeQuery && (
          <Button size="sm" variant="ghost" onClick={onCopyLink}>
            <LinkIcon />
            Copy link
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => setShowRef((v) => !v)}
          aria-expanded={showRef}
        >
          Metrics &amp; examples
          <ChevronDownIcon className={showRef ? "rotate-180 transition-transform" : "transition-transform"} />
        </Button>
      </div>

      {showRef && (
        <div className="rounded-lg border bg-card p-4">
          <ReferenceChips onInsert={insertAtCursor} />
        </div>
      )}

      {!activeQuery && (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Enter a condition above and press <span className="font-medium text-foreground">Run screen</span> to see matching companies.
        </div>
      )}

      {activeQuery && isLoading && (
        <div className="space-y-3 rounded-lg border bg-card p-5">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}

      {activeQuery && !isLoading && Boolean(error) && isSnapshotLoadingError(error) && (
        <div className="flex flex-col gap-3 rounded-lg border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Loader2Icon className="size-4 animate-spin text-muted-foreground" />
              Market snapshot is still loading
            </div>
            <p className="text-xs text-muted-foreground">
              {extractErrorMessage(
                error,
                "The market snapshot is being prepared. Try again in a few minutes."
              )}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={onRetry} disabled={isValidating}>
            <RefreshCwIcon className={isValidating ? "animate-spin" : ""} />
            Check again
          </Button>
        </div>
      )}

      {activeQuery && !isLoading && Boolean(error) && !isSnapshotLoadingError(error) && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-5 text-sm">
          <p className="font-medium text-destructive">Could not run screen</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {extractErrorMessage(error, "Screener data is temporarily unavailable. Try again shortly.")}
          </p>
        </div>
      )}

      {activeQuery && !isLoading && !error && data && data.matches.length === 0 && (
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          No companies matched this screen across the {data.universeSize.toLocaleString("en-IN")} largest companies. Try loosening a condition and running again.
          <ResearchNote researched={data.researched} />
        </div>
      )}

      {activeQuery && !isLoading && !error && data && data.matches.length > 0 && (
        <div className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              <span className="font-medium text-foreground">{activeMatches.length}</span> of{" "}
              {data.matches.length} matches kept (from the {data.universeSize.toLocaleString("en-IN")} largest companies).
            </span>
            {noIndustryCount > 0 && (
              <Badge variant="outline">
                {noIndustryCount} without an industry (cannot be chosen)
              </Badge>
            )}
          </div>

          <ResearchNote researched={data.researched} />

          {droppedMatches.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-md bg-muted/50 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Removed ({droppedMatches.length}):</span>
              {droppedMatches.map((row) => (
                <button
                  key={row.company.symbol}
                  type="button"
                  onClick={() => onRestore(row.company.symbol)}
                  className="inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-xs hover:bg-muted"
                  title={`Restore ${row.company.name}`}
                >
                  {row.company.symbol}
                  <RotateCcwIcon className="size-3 text-muted-foreground" />
                </button>
              ))}
              {droppedMatches.length > 1 && (
                <Button size="xs" variant="ghost" onClick={onRestoreAll}>
                  Restore all
                </Button>
              )}
            </div>
          )}

          {activeMatches.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              You removed every matching company. Restore one above to continue.
            </p>
          ) : (
            <div className="divide-y rounded-md border">
              {visibleMatches.map((row) => {
                const { symbol, name, industry } = row.company;
                return (
                  <div
                    key={symbol}
                    className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/company/${encodeURIComponent(symbol)}`}
                          className="truncate text-sm font-medium hover:underline"
                        >
                          {name}
                        </Link>
                        <span className="font-mono text-xs text-muted-foreground">{symbol}</span>
                        {!industry && (
                          <Badge variant="outline" className="text-[11px]">
                            No industry
                          </Badge>
                        )}
                        {row.usesSector && (
                          <Badge variant="secondary" className="text-[11px]">
                            Sector peers
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                        <span>{industry ?? "Industry missing"}</span>
                        <span>Rank {formatScore(row.score)}</span>
                        {row.company.confidenceScore !== undefined && <span>Confidence score {row.company.confidenceScore}</span>}
                        {row.company.fairPriceGap !== undefined && <span>Fair price gap {formatPeerValue(GAP_COL, row.company.fairPriceGap)}</span>}
                        {row.company.reportedAt && <span>Researched {formatSnapshotDate(row.company.reportedAt)}</span>}
                        <span>MCap {formatPeerValue(MARKET_CAP_COL, row.company.marketCap)}</span>
                        <span>P/E {formatPeerValue(PE_COL, row.company.peRatio)}</span>
                        <span>ROE {formatPeerValue(ROE_COL, row.company.roe)}</span>
                      </div>
                    </div>
                    <Button
                      size="xs"
                      variant="ghost"
                      className="self-start text-muted-foreground hover:text-destructive sm:self-center"
                      onClick={() => onDrop(symbol)}
                      aria-label={`Remove ${name}`}
                    >
                      <XIcon />
                      Remove
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          {activeMatches.length > INITIAL_MATCH_LIMIT && (
            <Button
              size="sm"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={() => setShowAllMatches((v) => !v)}
            >
              {showAllMatches
                ? "Show fewer"
                : `Show all ${activeMatches.length} matches`}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
