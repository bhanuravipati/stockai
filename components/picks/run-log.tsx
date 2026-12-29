"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowDownIcon, CheckIcon, FileTextIcon, GlobeIcon, MessageCircleQuestionIcon, PlayIcon, SparklesIcon, StickyNoteIcon, XIcon, type LucideIcon } from "lucide-react";
import type { LogKind } from "@/lib/picks/progress";
import type { RunView } from "@/lib/picks/run-view";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const KINDS: Record<LogKind, { icon: LucideIcon; tone: string }> = {
  step: { icon: PlayIcon, tone: "text-chart-1" },
  done: { icon: CheckIcon, tone: "text-gain-text" },
  fail: { icon: XIcon, tone: "text-destructive" },
  note: { icon: StickyNoteIcon, tone: "text-foreground" },
  search: { icon: GlobeIcon, tone: "text-chart-3" },
  read: { icon: FileTextIcon, tone: "text-chart-5" },
  ask: { icon: MessageCircleQuestionIcon, tone: "text-chart-7" },
  ai: { icon: SparklesIcon, tone: "text-muted-foreground" },
};

const LANE_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-5)", "var(--chart-7)", "var(--chart-8)", "var(--chart-6)"];
/** A company has one colour, in its lane and in the log. */
export const laneColor = (index: number) => LANE_COLORS[index % LANE_COLORS.length];

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Everything the run has done, newest at the bottom. */
export function RunLogPanel({ view }: { view: RunView }) {
  const [only, setOnly] = useState<string | null>(null);
  const [showAi, setShowAi] = useState(true);
  const [following, setFollowing] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const running = view.status === "running";
  const all = view.log ?? [];
  const lines = all.filter((l) => (!only || l.company === only) && (showAi || l.kind !== "ai"));
  const color = new Map(view.companies.map((c, i) => [c.symbol, laneColor(i)]));
  const newest = lines.at(-1)?.n;

  useLayoutEffect(() => {
    if (following && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [following, newest, only, showAi]);

  const chip = (on: boolean) =>
    cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs transition-colors", on ? "border-foreground/30 bg-foreground/10 text-foreground" : "text-muted-foreground hover:text-foreground");

  return (
    <section aria-labelledby="run-log" className="depth overflow-hidden rounded-2xl border bg-card">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3">
        <h2 id="run-log" className="flex items-center gap-2 text-sm font-semibold">
          {running && <span className="size-2 rounded-full bg-gain motion-safe:animate-pulse" aria-hidden />}
          {running ? "Live log" : "Log"}
        </h2>
        <div role="group" aria-label="Show in the log" className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
          <button type="button" aria-pressed={!only} onClick={() => setOnly(null)} className={chip(!only)}>All</button>
          {view.companies.map((c) => (
            <button key={c.symbol} type="button" title={c.name} aria-pressed={only === c.symbol} onClick={() => setOnly(only === c.symbol ? null : c.symbol)} className={chip(only === c.symbol)}>
              <span className="size-2 rounded-full" style={{ background: color.get(c.symbol) }} aria-hidden />
              {c.symbol}
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={showAi} onClick={() => setShowAi(!showAi)} className={chip(showAi)}>
          <SparklesIcon className="size-3" aria-hidden /> AI answers
        </button>
      </div>

      <div className="relative">
        <div
          ref={box}
          role="log"
          aria-live="off"
          aria-labelledby="run-log"
          tabIndex={0}
          onScroll={(e) => {
            const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
            setFollowing(scrollHeight - scrollTop - clientHeight < 24);
          }}
          className="h-96 overflow-y-auto bg-background/60 px-4 py-3 font-mono text-xs leading-5"
        >
          {lines.length === 0 ? (
            <p className="py-6 text-center font-sans text-sm text-muted-foreground">
              {all.length ? "Nothing here for this choice yet." : running ? "Waiting for the first line." : "No log was kept for this run."}
            </p>
          ) : (
            <ol>
              {lines.map((l) => {
                const { icon: Icon, tone } = KINDS[l.kind];
                return (
                  <li key={l.n} className="run-line grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-3 py-0.5 sm:grid-cols-[auto_6.5rem_auto_minmax(0,1fr)]">
                    <time dateTime={l.at} className="text-muted-foreground tabular-nums">{clock.format(new Date(l.at))}</time>
                    <span className="col-span-2 truncate font-semibold sm:col-span-1" style={{ color: l.company ? color.get(l.company) : undefined }}>{l.company ?? "All"}</span>
                    <Icon className={cn("mt-0.5 size-3.5 justify-self-end", tone)} aria-hidden />
                    <span className={cn("col-span-2 break-words sm:col-span-1", l.kind === "ai" ? "text-muted-foreground" : l.kind === "fail" ? "text-destructive" : "text-foreground")}>{l.text}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        {!following && lines.length > 0 && (
          <Button size="sm" onClick={() => setFollowing(true)} className="absolute right-6 bottom-4 rounded-full shadow-lg">
            <ArrowDownIcon /> Newest
          </Button>
        )}
      </div>
    </section>
  );
}
