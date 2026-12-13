import { format } from "date-fns";
import { PolarBar, SourceLinks, Step } from "@/components/sentiment/parts";
import type { HistoryRow } from "@/components/sentiment/walkthrough";
import { gainLossBg, gainLossText } from "@/lib/colors";
import { formatINR } from "@/lib/format";
import { PILLARS } from "@/lib/sentiment/questions";
import type { Answer, Report, Source } from "@/lib/sentiment/types";
import { contributions, scalePosition, signed, VERDICT_LABEL, VERDICT_SIGN } from "@/lib/sentiment/view";

// Widths follow the score ranges of each verdict.
const BANDS = [
  { label: "Strong bearish", width: 25.5 },
  { label: "Bearish", width: 17.5 },
  { label: "Neutral", width: 14.5 },
  { label: "Bullish", width: 17.5 },
  { label: "Strong bullish", width: 25 },
];

function Scale({ score }: { score: number }) {
  return (
    <div role="img" aria-label={`Score ${signed(score)} on a scale from -100 to +100`}>
      <div className="relative">
        <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
          {BANDS.map((b, i) => (
            <span
              key={b.label}
              className={["bg-loss/70", "bg-loss/35", "bg-muted", "bg-gain/35", "bg-gain/70"][i]}
              style={{ width: `${b.width}%` }}
            />
          ))}
        </div>
        <span
          className="absolute -top-1 h-5 w-1 -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card"
          style={{ left: `${scalePosition(score)}%` }}
        />
      </div>
      <div className="mt-1 flex text-[10px] text-muted-foreground">
        {BANDS.map((b) => (
          <span key={b.label} className="text-center" style={{ width: `${b.width}%` }}>
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Reasons({ title, reasons, sources, tone }: { title: string; reasons: Answer[]; sources: Source[]; tone: number }) {
  return (
    <div>
      <h4 className={`mb-2 text-sm font-semibold ${gainLossText(tone)}`}>{title}</h4>
      {reasons.length === 0 ? (
        <p className="text-sm text-muted-foreground">None found in the evidence.</p>
      ) : (
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          {reasons.map((r) => (
            <li key={r.questionId}>
              {r.reason}
              <SourceLinks ids={r.sourceIds} sources={sources} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function VerdictStep({ report, history }: { report: Report; history: HistoryRow[] }) {
  const answered = report.answers.filter((a) => a.score !== null).length;
  return (
    <Step id="verdict" title="The verdict" aside={`${answered} of ${report.answers.length} questions answered`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className={`rounded-md px-3 py-1 text-xl font-bold ${gainLossBg(VERDICT_SIGN[report.verdict])}`}>
          {VERDICT_LABEL[report.verdict]}
        </span>
        {report.score !== null && <span className="font-semibold">Score {signed(report.score)} of 100</span>}
        <span className="text-sm text-muted-foreground">Confidence: {report.confidence.toLowerCase()}</span>
      </div>
      {report.score !== null ? (
        <div className="mt-4">
          <Scale score={report.score} />
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          Fewer than half the questions could be answered, so there is no score. The steps above show what was found.
        </p>
      )}
      {report.cappedByRedFlag && <p className="mt-3 text-sm">Held at Neutral because of a red flag.</p>}

      {report.score !== null && (
        <>
          <h4 className="mt-6 mb-2 text-sm font-semibold">What each area added or took away</h4>
          <ul className="space-y-1">
            {contributions(report.pillars).map((part) => (
              <li key={part.id} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="min-w-48 flex-1">{PILLARS.find((p) => p.id === part.id)!.label}</span>
                <PolarBar value={part.points} max={50} />
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Reasons title="Top reasons for" reasons={report.topFor} sources={report.sources} tone={1} />
        <Reasons title="Top reasons against" reasons={report.topAgainst} sources={report.sources} tone={-1} />
      </div>

      {!!report.removedByReview && (
        <p className="mt-4 text-sm text-muted-foreground">
          {report.removedByReview} {report.removedByReview === 1 ? "claim was" : "claims were"} removed because the cited page did
          not support {report.removedByReview === 1 ? "it" : "them"}.
        </p>
      )}

      {report.changeTriggers.length > 0 && (
        <>
          <h4 className="mt-6 mb-2 text-sm font-semibold">What would change this</h4>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {report.changeTriggers.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </>
      )}

      <h4 className="mt-6 mb-2 text-sm font-semibold">Past verdicts</h4>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th className="py-1 pr-4 font-medium">Date</th>
              <th className="py-1 pr-4 font-medium">Verdict</th>
              <th className="py-1 pr-4 font-medium">Score</th>
              <th className="py-1 font-medium">Share price then</th>
            </tr>
          </thead>
          <tbody>
            {history.map((h) => (
              <tr key={h.createdAt} className="border-t">
                <td className="py-2 pr-4">{format(new Date(h.createdAt), "MMM d, yyyy HH:mm")}</td>
                <td className="py-2 pr-4">{VERDICT_LABEL[h.verdict]}</td>
                <td className="py-2 pr-4 tabular-nums">{h.score === null ? "—" : signed(h.score)}</td>
                <td className="py-2 tabular-nums">{h.priceAtVerdict === null ? "—" : formatINR(h.priceAtVerdict)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Step>
  );
}
