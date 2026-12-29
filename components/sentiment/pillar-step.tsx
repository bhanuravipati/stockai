import { PolarBar, SourceLinks, Step } from "@/components/sentiment/parts";
import type { StepId } from "@/lib/sentiment/progress";
import type { PillarId, Question, Report } from "@/lib/sentiment/types";
import { questionsFor } from "@/lib/sentiment/view";

/** One row per question; open it for the reason and its sources. */
export function QuestionRows({ report, questions }: { report: Report; questions: Question[] }) {
  return (
    <ul className="divide-y">
      {questions.map((q) => {
        const a = report.answers.find((x) => x.questionId === q.id);
        const answered = !!a && a.score !== null;
        return (
          <li key={q.id}>
            <details className="group py-2">
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="min-w-48 flex-1 group-open:font-medium">{q.text}</span>
                <PolarBar value={answered ? a.score : null} max={2} />
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">
                {answered ? a.reason : "No evidence found."}
                {answered && <SourceLinks ids={a.sourceIds} sources={report.sources} />}
              </p>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

export function PillarStep({ report, id, pillar, title }: { report: Report; id: StepId; pillar: PillarId; title: string }) {
  const result = report.pillars.find((p) => p.id === pillar);
  if (!report.researchIncluded || !result) {
    return (
      <Step id={id} title={title}>
        <p className="text-sm text-muted-foreground">Not researched for this report.</p>
      </Step>
    );
  }
  return (
    <Step id={id} title={title} aside={`${result.answered} of ${result.total} answered`}>
      <div className="mb-2 flex items-center gap-3 text-sm">
        <span className="text-muted-foreground">Area score, -100 to +100</span>
        <PolarBar value={result.score} max={100} />
      </div>
      <QuestionRows report={report} questions={questionsFor(report).filter((q) => q.pillar === pillar)} />
    </Step>
  );
}
