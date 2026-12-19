import { ChevronDownIcon } from "lucide-react";
import type { ScoreCategory } from "@/lib/equity/types";
import { categoryState } from "@/lib/equity/view";
import { cn } from "@/lib/utils";

const bar = (score: number) => (score >= 65 ? "bg-gain" : score >= 45 ? "bg-amber-500" : "bg-loss");

/** One of the nine categories. It opens to the signals behind its score, or to what was missing. */
export function CategoryCard({ category, sourceLabel }: { category: ScoreCategory; sourceLabel: (path: string, section: string) => string }) {
  const scored = categoryState(category) === "scored";
  return (
    <details className="glass group rounded-2xl border print:break-inside-avoid">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{category.label}</p>
          <p className="text-xs text-muted-foreground">Counts for {category.weight} of 100</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            {scored && <div className={cn("h-full rounded-full", bar(category.score!))} style={{ width: `${category.score}%` }} />}
          </div>
        </div>
        <p className={cn("w-16 text-right tabular-nums", scored ? "text-2xl font-bold" : "text-sm text-muted-foreground")}>
          {scored ? category.score : "Not scored"}
        </p>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 print:hidden" aria-hidden />
      </summary>
      <div className="space-y-3 border-t px-4 py-3 text-sm">
        {category.signals.length > 0 && (
          <ul className="space-y-2">
            {category.signals.map((signal, i) => (
              <li key={i} className="grid grid-cols-[1fr_auto] gap-x-3">
                <span>
                  <span className="font-medium">{signal.label}</span>: {signal.value}
                  {signal.by === "ai" && <span className="ml-1 rounded bg-muted px-1 text-xs text-muted-foreground">AI rating</span>}
                  {signal.comparedWith && <span className="block text-xs text-muted-foreground">Compared with {signal.comparedWith}</span>}
                  <span className="block text-xs text-muted-foreground">
                    {signal.citations.map((c) => sourceLabel(c.filePath, c.sectionId)).join("; ")}
                  </span>
                </span>
                <span className="tabular-nums text-muted-foreground">{signal.points}/100</span>
              </li>
            ))}
          </ul>
        )}
        {category.missing.length > 0 && (
          <p className="text-muted-foreground">
            {scored ? "Left out" : "Nothing to score from"}: {category.missing.join("; ")}.
          </p>
        )}
        {!category.signals.length && !category.missing.length && <p className="text-muted-foreground">No signals.</p>}
      </div>
    </details>
  );
}
