"use client";

import { useState } from "react";
import { outcome, type Question } from "@/lib/our-research";
import { cn } from "@/lib/utils";

const LOOK = {
  found: { square: "bg-muted-foreground/45", says: "Found before and now" },
  gained: { square: "bg-chart-8", says: "Newly found" },
  missed: { square: "border-2 border-foreground/70", says: "Still missed" },
} as const;
const SHOW = [["all", "All questions"], ["unseen", "Companies kept apart"], ["missed", "Still missed"]] as const;

/** Every question of the search test is a square. Pick one to read it. */
export function QuestionBoard({ questions }: { questions: Question[] }) {
  const [show, setShow] = useState<(typeof SHOW)[number][0]>("all");
  const [picked, setPicked] = useState(() => questions.find((q) => outcome(q) === "gained") ?? questions[0]);
  const shown = questions.filter((q) => show === "all" || (show === "unseen" ? q.unseen : !q.now));
  const count = (kind: string) => shown.filter((q) => outcome(q) === kind).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {SHOW.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={show === key} onClick={() => setShow(key)}
            className="h-10 rounded-md border px-3.5 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background">
            {label}
          </button>
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-6 gap-y-1.5 text-sm">
        {Object.entries(LOOK).map(([kind, { square, says }]) => (
          <li key={kind} className="flex items-center gap-2">
            <span aria-hidden className={cn("size-3.5 rounded-[3px]", square)} />
            <span className="font-medium tabular-nums">{count(kind)}</span>
            <span className="text-muted-foreground">{says.toLowerCase()}</span>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(1.5rem,1fr))] gap-1">
        {shown.map((q) => (
          <button key={q.id} type="button" onClick={() => setPicked(q)} aria-pressed={picked.id === q.id} aria-label={`${LOOK[outcome(q)].says}: ${q.question}`}
            className={cn("aspect-square rounded-[4px] outline-none ring-offset-2 ring-offset-background hover:ring-2 hover:ring-foreground/40 focus-visible:ring-3 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-foreground", LOOK[outcome(q)].square)} />
        ))}
      </div>
      <div aria-live="polite" className="min-h-44 space-y-2 rounded-xl border bg-card p-5">
        <p className="text-sm text-muted-foreground">{picked.company}, {picked.kind.toLowerCase()}. {LOOK[outcome(picked)].says}.</p>
        <p className="text-lg font-medium text-pretty md:text-xl">{picked.question}</p>
        <p className="max-w-prose text-sm break-words text-muted-foreground">The line that answers it: “{picked.line}”</p>
      </div>
    </div>
  );
}
