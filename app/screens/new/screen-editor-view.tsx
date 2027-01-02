"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { PlayIcon, MicroscopeIcon, SaveIcon, LinkIcon, ChevronDownIcon, SparklesIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { QueryEditor } from "@/components/screener/query-editor";
import { ContextualHint } from "@/components/screener/contextual-hint";
import { ReferenceChips } from "@/components/screener/reference-chips";
import { ExploreView, type ExploreMode } from "@/components/screener/explore/explore-view";
import { IndustryFilter, useAbsent } from "@/components/screener/industry-filter";
import { IndustryPicker } from "@/components/screener/industry-picker";
import { ScreenResults } from "@/components/screener/screen-results";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AiChatPanel } from "@/components/screener/ai/ai-chat-panel";
import { useScreenerAgent } from "@/lib/hooks/use-screener-agent";
import {
  tokenize,
  compileScreen,
  loadScreens,
  upsertScreen,
  touchLastRun,
  type ScreenToken,
  type SavedScreen,
  type ScreenError,
} from "@/lib/screener";
import { analyseLink } from "@/lib/screener/analyse";
import { choiceQuery, EVERYONE, leadOf, readChoice, withCondition, writeChoice, type Choice } from "@/lib/screener/families";
import { resolvePeerColumns, SCREENER_BASE_COLUMN_KEYS, type PeerColumnDef } from "@/lib/peer-columns";
import { cn } from "@/lib/utils";

function parseColumnsParam(value: string | null): string[] {
  if (!value) return [];
  return Array.from(new Set(value.split(",").map((s) => s.trim()).filter(Boolean)));
}

const VIEWS = { table: "Table", explorer: "Explorer", board: "My board", city: "3D market" };

export function ScreenEditorView() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const qParam = searchParams.get("q");
  const screenIdParam = searchParams.get("screen");
  const colsParam = searchParams.get("cols");
  const pageParam = Number(searchParams.get("page") ?? "1");
  const page = Number.isFinite(pageParam) && pageParam >= 1 ? Math.floor(pageParam) : 1;

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(qParam ?? "");
  const [cursor, setCursor] = useState(draft.length);
  const [name, setName] = useState("");
  const [screenId, setScreenId] = useState<string | null>(null);
  const [customColumnKeys, setCustomColumnKeys] = useState<string[] | null>(
    colsParam ? parseColumnsParam(colsParam) : null
  );
  const [error, setError] = useState<ScreenError | null>(null);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [lastAiQuery, setLastAiQuery] = useState<string | null>(null);
  const agent = useScreenerAgent();

  // Prefill from a saved screen (Run/Edit links from /screens) — only once, on mount.
  useEffect(() => {
    if (!screenIdParam) return;
    const saved = loadScreens().find((s) => s.id === screenIdParam);
    if (!saved) return;
    setScreenId(saved.id);
    setName(saved.name);
    if (!qParam) setDraft(saved.query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenIdParam]);

  const tokens = useMemo(() => tokenize(draft), [draft]);

  const executedMetricKeys = useMemo(() => {
    if (!qParam) return [];
    const compiled = compileScreen(qParam);
    return compiled.ok ? compiled.plan.metricKeys : [];
  }, [qParam]);
  const inParam = searchParams.get("in");
  const onlyParam = searchParams.get("only");
  const choice = useMemo(() => readChoice(inParam, onlyParam), [inParam, onlyParam]);
  const absent = useAbsent(choice, executedMetricKeys);
  const defaultColumnKeys = useMemo(() => {
    const lead = leadOf(choice);
    return Array.from(new Set([...(lead ? ["marketCap", ...lead.watch] : SCREENER_BASE_COLUMN_KEYS), ...executedMetricKeys]));
  }, [choice, executedMetricKeys]);
  const columnKeys = customColumnKeys ?? defaultColumnKeys;
  const columns = useMemo(() => resolvePeerColumns(columnKeys), [columnKeys]);
  const viewParam = searchParams.get("view");
  const view = viewParam && Object.hasOwn(VIEWS, viewParam) ? (viewParam as keyof typeof VIEWS) : "table";

  /** At once and without asking the server, so a second click never starts from an address that is on its way out. */
  function goTo(params: URLSearchParams) {
    const text = params.toString();
    window.history.replaceState(null, "", text ? `${pathname}?${text}` : pathname);
  }

  function updateUrl(next: { q?: string | null; cols?: string[] | null; screen?: string | null; page?: number | null; view?: string }) {
    // The address itself: the charts write to it without a new render of this page.
    const params = new URLSearchParams(window.location.search);
    if (next.q !== undefined) {
      if (next.q) params.set("q", next.q);
      else params.delete("q");
    }
    if (next.cols !== undefined) {
      if (next.cols && next.cols.length > 0) params.set("cols", next.cols.join(","));
      else params.delete("cols");
    }
    if (next.screen !== undefined) {
      if (next.screen) params.set("screen", next.screen);
      else params.delete("screen");
    }
    if (next.view !== undefined) {
      if (next.view !== "table") params.set("view", next.view);
      else params.delete("view");
    }
    if (next.page !== undefined) {
      if (next.page && next.page > 1) params.set("page", String(next.page));
      else params.delete("page");
    }
    goTo(params);
  }

  function runQuery(query: string) {
    const result = compileScreen(query);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    setCustomColumnKeys(null);
    // Another screen has other companies, so what was picked in the charts goes.
    const params = new URLSearchParams(window.location.search);
    for (const key of ["sel", "co", "pins"]) params.delete(key);
    goTo(params);
    updateUrl({ q: query, page: null });
    if (screenId) touchLastRun(screenId);
  }

  /** Another industry has other companies and other figures that matter, so what was set in the charts goes. */
  function handleChoose(next: Choice) {
    const params = new URLSearchParams(window.location.search);
    for (const key of ["cols", "sel", "co", "pins", "ask", "page", "x", "y", "size", "tint", "tall", "board", "zoom"]) params.delete(key);
    for (const [key, value] of Object.entries(writeChoice(next))) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    if (!qParam && !draft.trim() && next.families.length) {
      setDraft(EVERYONE);
      params.set("q", EVERYONE);
    }
    setCustomColumnKeys(null);
    goTo(params);
  }

  function runInstead(query: string) {
    setDraft(query);
    runQuery(query);
  }

  function handleRun() {
    runQuery(draft);
  }

  /** A slider was moved: the same screen with another number, so columns and picks stay. */
  function handleSlide(query: string) {
    setDraft(query);
    setError(null);
    updateUrl({ q: query, page: null });
  }

  function handleAiRun(query: string) {
    setDraft(query);
    setLastAiQuery(query);
    runQuery(query);
  }

  /** "0 matches, ask AI to loosen it" — a resume on the same parked proposal, not a new message. */
  function handleAiLoosen() {
    setShowAiPanel(true);
    agent.sendText("That query matched 0 companies — please loosen the thresholds and propose again.");
  }

  function handlePageChange(nextPage: number) {
    updateUrl({ page: nextPage });
  }

  function handleSave() {
    const result = compileScreen(draft);
    if (!result.ok) {
      setError(result.error);
      toast.error("Fix the query before saving");
      return;
    }
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error("Give this screen a name first");
      return;
    }
    const now = new Date().toISOString();
    const id = screenId ?? crypto.randomUUID();
    const existing = loadScreens().find((s) => s.id === id);
    const saved: SavedScreen = {
      id,
      name: trimmedName,
      query: draft,
      in: writeChoice(choice).in ?? undefined,
      only: writeChoice(choice).only ?? undefined,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      // If the draft was just run (qParam reflects it) and this is the
      // first save, credit that run rather than showing "Never run".
      lastRunAt: existing?.lastRunAt ?? (qParam === draft ? now : undefined),
    };
    upsertScreen(saved);
    setScreenId(id);
    updateUrl({ screen: id });
    toast.success(`Saved "${trimmedName}"`);
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy link");
    }
  }

  function handleColumnChange(keys: string[]) {
    setCustomColumnKeys(keys);
    updateUrl({ cols: keys });
  }

  function replaceRange(start: number, end: number, text: string) {
    setDraft((prev) => prev.slice(0, start) + text + prev.slice(end));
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

  return (
    <>
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 md:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{screenId ? "Edit Screen" : "Create Screen"}</h1>
        <p className="text-sm text-muted-foreground">
          Write a condition using metric names, comparisons, and AND/OR — then run it against the market.
        </p>
      </div>

      <IndustryFilter choice={choice} used={executedMetricKeys} onChoose={handleChoose} onCondition={(condition) => runInstead(withCondition(draft, condition))} onIdea={(query) => { runInstead(query); results.current?.scrollIntoView({ behavior: "smooth" }); }} />

      {/*
        A plain native input, not the shared `Input` (base-ui Field.Control) —
        that component's internal controlled-value sync loops under rapid
        successive onChange dispatches on a bare text field (reproduced via
        fast programmatic typing; the pre-existing numeric `Input` usage in
        return-calculator.tsx doesn't hit it, likely because a native
        type="number" input coalesces rapid keystrokes differently).
      */}
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Screen name, e.g. Quality compounders"
        className="h-8 w-full max-w-full rounded-lg border border-input bg-transparent px-2.5 py-1 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30 sm:max-w-xs"
      />

      <QueryEditor
        ref={textareaRef}
        value={draft}
        onChange={(v) => {
          setDraft(v);
          setError(null);
        }}
        onCursorChange={setCursor}
        hasError={!!error}
      />

      {error && <p className="text-xs text-destructive">{error.message}</p>}

      <ContextualHint tokens={tokens} cursor={cursor} onPickMetric={handlePickMetric} />

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={handleRun}>
          <PlayIcon />
          Run
        </Button>
        <Button size="sm" variant="outline" onClick={handleSave}>
          <SaveIcon />
          Save
        </Button>
        {qParam && (
          <Button size="sm" variant="ghost" onClick={handleCopyLink}>
            <LinkIcon />
            Copy link
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setShowAiPanel((v) => !v)} aria-expanded={showAiPanel}>
          <SparklesIcon />
          Ask AI
          <ChevronDownIcon className={showAiPanel ? "rotate-180 transition-transform" : "transition-transform"} />
        </Button>
      </div>

      {showAiPanel && (
        <AiChatPanel
          items={agent.items}
          status={agent.status}
          busy={agent.busy}
          sendText={agent.sendText}
          pickOption={agent.pickOption}
          retry={agent.retry}
          reset={agent.reset}
          onRun={handleAiRun}
        />
      )}

      <div className="rounded-lg border bg-card p-4">
        <ReferenceChips onInsert={insertAtCursor} />
      </div>
    </div>

    <div ref={results} className={view === "table" ? "mx-auto max-w-5xl scroll-mt-20 space-y-4 px-4 pb-10 md:px-6" : "mx-auto max-w-[100rem] scroll-mt-20 space-y-4 px-4 pb-10 md:px-6"}>
      {qParam && (
        // Stays in view beside the charts, so another industry is one click away while looking at them.
        <div className={cn("flex flex-wrap items-center gap-3", view !== "table" && "z-30 -mx-4 bg-background/95 px-4 py-2 backdrop-blur md:sticky md:top-16 md:-mx-6 md:px-6")}>
          <Tabs value={view} onValueChange={(v) => updateUrl({ view: v as string })}>
            <TabsList>
              {Object.entries(VIEWS).map(([key, label]) => <TabsTrigger key={key} value={key}>{label}</TabsTrigger>)}
            </TabsList>
          </Tabs>
          <IndustryPicker choice={choice} onChoose={handleChoose} />
          <Button size="sm" variant="outline" className="sm:ml-auto" nativeButton={false} render={<Link href={analyseLink({ q: qParam, ...writeChoice(choice), screen: screenId })} />}>
            <MicroscopeIcon />
            Analyse these companies
          </Button>
        </div>
      )}
      {qParam && view !== "table" && absent && <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">{absent}</p>}
      {qParam && view !== "table" ? (
        <ExploreView key={choiceQuery(choice)} query={qParam} choice={choice} mode={view as ExploreMode} columns={columns} onQuery={handleSlide} />
      ) : (
        <ScreenResults
          query={qParam}
          choice={choice}
          page={page}
          onPageChange={handlePageChange}
          columnKeys={columnKeys}
          onColumnChange={handleColumnChange}
          defaultColumnKeys={defaultColumnKeys}
          aiAssist={qParam !== null && qParam === lastAiQuery && !agent.busy ? handleAiLoosen : null}
        />
      )}
    </div>
    </>
  );
}
