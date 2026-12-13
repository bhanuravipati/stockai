import { differenceInDays } from "date-fns";
import { CompanyStep } from "@/components/sentiment/company-step";
import { NumbersStep } from "@/components/sentiment/numbers-step";
import { SourceLinks } from "@/components/sentiment/parts";
import { PillarStep } from "@/components/sentiment/pillar-step";
import { StepList } from "@/components/sentiment/step-list";
import { VerdictStep } from "@/components/sentiment/verdict-step";
import { gainLossBg } from "@/lib/colors";
import { STEP_IDS, type StepId, type StepState } from "@/lib/sentiment/progress";
import type { Report, Verdict } from "@/lib/sentiment/types";
import { DISCLAIMER, signed, VERDICT_LABEL, VERDICT_SIGN } from "@/lib/sentiment/view";

export interface HistoryRow {
  createdAt: string;
  verdict: Verdict;
  score: number | null;
  priceAtVerdict: number | null;
}

const ALL_DONE = Object.fromEntries(STEP_IDS.map((id) => [id, "done"])) as Record<StepId, StepState>;

/** How a saved report reached its verdict, step by step. */
export function Walkthrough({ report, history }: { report: Report; history: HistoryRow[] }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
        <span className={`rounded-md px-3 py-1 text-lg font-bold ${gainLossBg(VERDICT_SIGN[report.verdict])}`}>
          {VERDICT_LABEL[report.verdict]}
        </span>
        {report.score !== null && <span className="font-semibold">Score {signed(report.score)} (−100 to +100)</span>}
        <span className="text-sm text-muted-foreground">Confidence: {report.confidence.toLowerCase()}</span>
        <a href="#step-verdict" className="ml-auto text-sm text-primary hover:underline">
          See why
        </a>
        {!report.researchIncluded && (
          <p className="w-full text-sm text-muted-foreground">
            Based on financials only; policy, competition and management not yet researched.
          </p>
        )}
        {differenceInDays(new Date(), new Date(report.createdAt)) > 30 && (
          <p className="w-full text-sm text-muted-foreground">This report may be out of date.</p>
        )}
      </div>

      {report.redFlags.length > 0 && (
        <section className="rounded-lg border border-red-500/50 bg-red-500/10 p-4">
          <h3 className="mb-2 font-semibold">Red flags</h3>
          <ul className="space-y-1 text-sm">
            {report.redFlags.map((f) => (
              <li key={`${f.type}-${f.detail}`}>
                {f.detail}
                <SourceLinks ids={f.sourceIds} sources={report.sources} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[11rem_minmax(0,1fr)]">
        <nav aria-label="Steps of the analysis" className="lg:sticky lg:top-20 lg:self-start">
          <StepList steps={ALL_DONE} linked />
        </nav>
        <div className="space-y-4">
          <CompanyStep report={report} />
          <NumbersStep report={report} />
          <PillarStep report={report} id="outlook" pillar="macro" title="Outlook: policy and economy" />
          <PillarStep report={report} id="strengths" pillar="edge" title="Strengths and competition" />
          <PillarStep report={report} id="management" pillar="execution" title="Plans, management and interest" />
          <VerdictStep report={report} history={history} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{DISCLAIMER}</p>
    </div>
  );
}
