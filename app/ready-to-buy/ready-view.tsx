"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { toast } from "sonner";
import { MAX_FINALISTS, MAX_INDUSTRIES, selectFinalists, type ExclusionReason } from "@/lib/picks/finalists";
import { readState, writeState, type PickState } from "@/lib/picks/url";
import { fetcher } from "@/lib/swr-fetcher";
import { ScreenStep } from "@/components/picks/screen-step";
import { IndustriesStep } from "@/components/picks/industries-step";
import { CompareStep } from "@/components/picks/compare-step";
import { RecentRuns } from "@/components/picks/recent-runs";
import { ReviewStep } from "@/components/picks/review-step";
import { Button } from "@/components/ui/button";
import {
  OWNERSHIP_SYMBOL_LIMIT,
  type FunnelResponse,
  type OwnershipResponse,
} from "@/components/picks/labels";

export function ReadyView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const state = useMemo(
    () => readState(new URLSearchParams(searchParams.toString())),
    [searchParams]
  );

  const [draft, setDraft] = useState(state.q);
  const [prevQuery, setPrevQuery] = useState(state.q);
  if (state.q !== prevQuery) {
    setPrevQuery(state.q);
    setDraft(state.q);
  }

  // Optional research instructions live strictly in component state, never in the URL.
  const [instructions, setInstructions] = useState("");

  function replaceState(next: PickState) {
    const qs = writeState(next);
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const funnelKey = state.q
    ? `/api/picks/funnel?${new URLSearchParams({ q: state.q }).toString()}`
    : null;

  const {
    data: funnel,
    error: funnelError,
    isLoading: funnelLoading,
    isValidating: funnelValidating,
    mutate: retryFunnel,
  } = useSWR<FunnelResponse>(funnelKey, fetcher, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });

  const matches = useMemo(() => funnel?.matches ?? [], [funnel?.matches]);
  const validIndustries = useMemo(
    () => state.ind.slice(0, MAX_INDUSTRIES),
    [state.ind]
  );

  const selection = useMemo(() => {
    if (!funnel || validIndustries.length === 0) {
      return { finalists: [], excluded: [] };
    }
    return selectFinalists(matches, {
      industries: validIndustries,
      dropped: state.drop,
    });
  }, [funnel, matches, validIndustries, state.drop]);

  const finalistSymbols = useMemo(
    () => new Set(selection.finalists.map((r) => r.company.symbol)),
    [selection.finalists]
  );

  const excludedReasons = useMemo(() => {
    const map = new Map<string, ExclusionReason>();
    for (const item of selection.excluded) {
      map.set(item.row.company.symbol, item.reason);
    }
    return map;
  }, [selection.excluded]);

  const eligibleSymbols = useMemo(() => {
    const chosen = new Set(validIndustries);
    const dropped = new Set(state.drop);
    const set = new Set<string>();
    for (const row of matches) {
      if (
        row.company.industry &&
        chosen.has(row.company.industry) &&
        !dropped.has(row.company.symbol)
      ) {
        set.add(row.company.symbol);
      }
    }
    return set;
  }, [matches, validIndustries, state.drop]);

  const { selectedSymbols, ignoredPickCount } = useMemo(() => {
    if (state.pick === null) {
      return {
        selectedSymbols: new Set(selection.finalists.map((r) => r.company.symbol)),
        ignoredPickCount: 0,
      };
    }
    const valid: string[] = [];
    let ignored = 0;
    for (const sym of state.pick) {
      if (eligibleSymbols.has(sym) && valid.length < MAX_FINALISTS) {
        valid.push(sym);
      } else if (!eligibleSymbols.has(sym)) {
        ignored += 1;
      }
    }
    return {
      selectedSymbols: new Set(valid),
      ignoredPickCount: ignored,
    };
  }, [state.pick, selection.finalists, eligibleSymbols]);

  const ownershipSymbols = useMemo(() => {
    if (!funnel || validIndustries.length === 0) return [];
    const chosen = new Set(validIndustries);
    const dropped = new Set(state.drop);
    const inTables = matches
      .filter(
        (r) =>
          r.company.industry &&
          chosen.has(r.company.industry) &&
          !dropped.has(r.company.symbol)
      )
      .sort((a, b) => {
        const aFin = finalistSymbols.has(a.company.symbol) ? 1 : 0;
        const bFin = finalistSymbols.has(b.company.symbol) ? 1 : 0;
        if (aFin !== bFin) return bFin - aFin;
        return (b.score ?? -1) - (a.score ?? -1);
      });
    const symbols = [...new Set(inTables.map((r) => r.company.symbol))].slice(
      0,
      OWNERSHIP_SYMBOL_LIMIT
    );
    return symbols.sort();
  }, [funnel, matches, validIndustries, state.drop, finalistSymbols]);

  const ownershipKey =
    ownershipSymbols.length > 0
      ? `/api/picks/ownership?${new URLSearchParams({
          symbols: ownershipSymbols.join(","),
        }).toString()}`
      : null;

  const { data: ownershipData, isLoading: ownershipLoading } =
    useSWR<OwnershipResponse>(ownershipKey, fetcher, {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    });

  function handleRun(query: string) {
    if (query === state.q) {
      retryFunnel();
      return;
    }
    replaceState({
      ...state,
      q: query,
      review: false,
      drop: [],
      ind: [],
      pick: null,
    });
  }

  function handleDrop(symbol: string) {
    if (state.drop.includes(symbol)) return;
    replaceState({
      ...state,
      drop: [...state.drop, symbol],
      pick: state.pick === null ? null : state.pick.filter((s) => s !== symbol),
    });
  }

  function handleRestore(symbol: string) {
    replaceState({
      ...state,
      drop: state.drop.filter((s) => s !== symbol),
    });
  }

  function handleRestoreAll() {
    replaceState({
      ...state,
      drop: [],
    });
  }

  function handleToggleIndustry(industry: string) {
    const exists = state.ind.includes(industry);
    if (!exists && state.ind.length >= MAX_INDUSTRIES) return;
    const nextInd = exists
      ? state.ind.filter((i) => i !== industry)
      : [...state.ind, industry];
    replaceState({
      ...state,
      ind: nextInd,
      pick: null,
    });
  }

  function handleTogglePick(symbol: string) {
    const current = new Set(selectedSymbols);
    if (current.has(symbol)) {
      current.delete(symbol);
    } else {
      if (current.size >= MAX_FINALISTS) return;
      current.add(symbol);
    }
    replaceState({
      ...state,
      pick: [...current],
    });
  }

  function handleResetPicks() {
    replaceState({
      ...state,
      pick: null,
    });
  }

  // Pushed, not replaced, so the browser's Back button returns to editing.
  function showReview(review: boolean) {
    const qs = writeState({ ...state, review });
    router.push(`${pathname}?${qs}`);
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy link");
    }
  }

  const hasFunnelResults = Boolean(
    state.q && !funnelLoading && !funnelError && funnel && funnel.matches.length > 0
  );
  const selectedCount = selectedSymbols.size;
  const reviewing = state.review && hasFunnelResults && selectedCount > 0;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 md:px-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Ready to Buy</h1>
        <p className="text-sm text-muted-foreground">
          Start with a screen, pick industries, and narrow down to at most {MAX_FINALISTS} finalists — every company left out shows why. No AI used here.
        </p>
      </header>

      {reviewing ? (
        <ReviewStep
          state={state}
          selected={matches.filter((r) => selectedSymbols.has(r.company.symbol))}
          instructions={instructions}
          funnel={{
            screened: funnel!.universeSize,
            matched: matches.length,
            inIndustries: eligibleSymbols.size,
            leftOut: matches
              .filter(({ company: { symbol } }) => eligibleSymbols.has(symbol) && !selectedSymbols.has(symbol))
              .map(({ company: { symbol, name } }) => ({ symbol, name, reason: excludedReasons.get(symbol) ?? "not_chosen" })),
          }}
          onBack={() => showReview(false)}
          onCopyLink={handleCopyLink}
        />
      ) : (
        <>
      <ScreenStep
        draft={draft}
        onDraftChange={setDraft}
        activeQuery={state.q}
        dropped={state.drop}
        onRun={handleRun}
        onCopyLink={handleCopyLink}
        onDrop={handleDrop}
        onRestore={handleRestore}
        onRestoreAll={handleRestoreAll}
        data={funnel}
        error={funnelError}
        isLoading={funnelLoading}
        isValidating={funnelValidating}
        onRetry={() => retryFunnel()}
      />

      {!state.q && <RecentRuns />}

      {hasFunnelResults && funnel && (
        <IndustriesStep
          matches={matches}
          dropped={state.drop}
          industryCounts={funnel.industryCounts}
          selectedIndustries={state.ind}
          onToggleIndustry={handleToggleIndustry}
          hold={state.hold}
          risk={state.risk}
          onHoldChange={(hold) => replaceState({ ...state, hold })}
          onRiskChange={(risk) => replaceState({ ...state, risk })}
          instructions={instructions}
          onInstructionsChange={setInstructions}
        />
      )}

      {hasFunnelResults && validIndustries.length > 0 && (
        <CompareStep
          industries={validIndustries}
          matches={matches}
          dropped={state.drop}
          finalistSymbols={finalistSymbols}
          excludedReasons={excludedReasons}
          selectedSymbols={selectedSymbols}
          isCustomPick={state.pick !== null}
          ignoredPickCount={ignoredPickCount}
          ownership={ownershipData?.ownership ?? {}}
          ownershipLoading={ownershipLoading}
          onTogglePick={handleTogglePick}
          onResetPicks={handleResetPicks}
        />
      )}

      {hasFunnelResults && validIndustries.length > 0 && (
        // Stays at the bottom of the screen: the lists above are long.
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm shadow-lg">
          <span className="font-semibold tabular-nums">
            {selectedCount} {selectedCount === 1 ? "company" : "companies"} selected
          </span>
          <Button size="sm" disabled={selectedCount === 0} onClick={() => showReview(true)}>
            Submit selection
          </Button>
        </div>
      )}
        </>
      )}

      <footer className="border-t pt-4 text-xs text-muted-foreground">
        Research to help you decide, not investment advice. Not from a SEBI-registered adviser.
      </footer>
    </div>
  );
}
