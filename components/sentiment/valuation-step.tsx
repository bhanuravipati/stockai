import { PolarBar, SourceLinks, Step } from "@/components/sentiment/parts";
import { Dial } from "@/components/sentiment/dial";
import type { Report } from "@/lib/sentiment/types";
import { BY_CODE } from "@/lib/sentiment/questions";
import { signed, toneChip, valuationRows, type ValuationRow } from "@/lib/sentiment/view";
import { cn } from "@/lib/utils";
import { TiltCard } from "@/components/visual/tilt-card";

function Lens({ row, report }: { row: ValuationRow; report: Report }) {
  const fromAI = !BY_CODE.has(row.id);
  return (
    <li className={cn(row.score === null && "opacity-70")}>
      <TiltCard max={4} className="depth flex h-full flex-col gap-2 rounded-xl border bg-background/40 p-4">
      <div className="flex items-start justify-between gap-3">
        <span className={cn("font-medium", fromAI && "text-sm")}>{row.name}</span>
        <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold", toneChip(row.score))}>
          {row.word}
          {row.score !== null && <span className="ml-1 tabular-nums">{signed(row.score)}</span>}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        {row.reason || "No evidence found."}
        {fromAI && row.reason && <SourceLinks ids={row.sourceIds} sources={report.sources} />}
      </p>
      {row.score !== null && <PolarBar value={row.score} max={2} className="mt-auto" />}
      </TiltCard>
    </li>
  );
}

/** How famous investors' rules of thumb see today's price, plus the AI's two judgment questions. */
export function ValuationStep({ report }: { report: Report }) {
  const rows = valuationRows(report);
  const area = report.pillars.find((p) => p.id === "valuation");
  if (!rows.length || !area) {
    return (
      <Step id="valuation" title="Is the price right?">
        <p className="text-sm text-muted-foreground">Not part of this report: it was made before valuation had its own step.</p>
      </Step>
    );
  }
  const lenses = rows.filter((r) => BY_CODE.has(r.id));
  const judgments = rows.filter((r) => !BY_CODE.has(r.id));
  const count = (test: (s: ValuationRow["score"]) => boolean) => lenses.filter((r) => test(r.score)).length;

  return (
    <Step id="valuation" title="Is the price right?" aside={`${area.answered} of ${area.total} answered`}>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <Dial score={area.score} size="sm" label="Valuation area" />
        <div className="text-sm">
          <p className="font-medium">
            Area score {area.score === null ? "—" : signed(area.score)} <span className="text-muted-foreground">(−100 to +100)</span>
          </p>
          <p className="text-muted-foreground">
            {`${count((s) => s !== null && s > 0)} in favour · ${count((s) => s === 0)} neutral · ${count((s) => s !== null && s < 0)} against · ${count((s) => s === null)} not scored`}
          </p>
        </div>
      </div>

      <h4 className="mb-2 text-sm font-semibold">Through famous investors&apos; rules of thumb</h4>
      <ul className="grid gap-3 sm:grid-cols-2">
        {lenses.map((row) => (
          <Lens key={row.id} row={row} report={report} />
        ))}
      </ul>

      {judgments.length > 0 && (
        <>
          <h4 className="mt-6 mb-2 text-sm font-semibold">Judgment from the research</h4>
          <ul className="grid gap-3 sm:grid-cols-2">
            {judgments.map((row) => (
              <Lens key={row.id} row={row} report={report} />
            ))}
          </ul>
        </>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        Simplified rules of thumb from each investor&apos;s published approach, applied to Yahoo Finance figures. Not advice.
      </p>
    </Step>
  );
}
