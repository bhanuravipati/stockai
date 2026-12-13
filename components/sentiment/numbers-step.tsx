import { PolarBar, SourceLinks, Step } from "@/components/sentiment/parts";
import { QuestionRows } from "@/components/sentiment/pillar-step";
import type { Report } from "@/lib/sentiment/types";
import { figureRows, questionsWithoutFigures } from "@/lib/sentiment/view";

export function NumbersStep({ report }: { report: Report }) {
  const rows = report.numbers ? figureRows(report.numbers, report.answers) : [];
  const others = questionsWithoutFigures(report);
  const result = report.pillars.find((p) => p.id === "reality");

  return (
    <Step id="numbers" title="The numbers" aside={result && `${result.answered} of ${result.total} answered`}>
      {!report.numbers && <p className="mb-2 text-sm text-muted-foreground">The figures were not recorded for this report.</p>}
      {rows.length > 0 && (
        <ul className="divide-y">
          {rows.map((row) => {
            const reason = report.answers.find((a) => a.questionId === row.id);
            return (
              <li key={row.id} className="py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="min-w-44 flex-1">{row.label}</span>
                  <span className="font-semibold tabular-nums">{row.value}</span>
                  {row.against && <span className="text-muted-foreground">{row.against}</span>}
                  <PolarBar value={row.score} max={2} />
                </div>
                {reason?.reason && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {reason.reason}
                    <SourceLinks ids={reason.sourceIds} sources={report.sources} />
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {others.length > 0 && <QuestionRows report={report} questions={others} />}
    </Step>
  );
}
