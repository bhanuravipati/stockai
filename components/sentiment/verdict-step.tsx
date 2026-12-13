import { format } from "date-fns";
import { PolarBar, SourceLinks, Step } from "@/components/sentiment/parts";
import type { HistoryRow } from "@/components/sentiment/walkthrough";
import { gainLossBg, gainLossText } from "@/lib/colors";
import { formatINR } from "@/lib/format";
import type { Answer, Report, Source } from "@/lib/sentiment/types";
import { scalePosition, scoreBreakdown, signed, VERDICT_LABEL, VERDICT_SIGN } from "@/lib/sentiment/view";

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

function Reasons({ title, reasons, sources, tone }: { title: string; reasons: Answer[]; sources: Source[]; tone: 1 | -1 }) {
  return (
    <div className={`rounded-xl border p-4 ${tone > 0 ? "border-gain/30 bg-gain/5" : "border-loss/30 bg-loss/5"}`}>
      <h4 className={`mb-3 text-sm font-semibold ${gainLossText(tone)}`}>{title}</h4>
      {reasons.length === 0 ? (
        <p className="text-sm text-muted-foreground">None found in the evidence.</p>
      ) : (
        <ul className="space-y-3">
          {reasons.map((r) => (
            <li key={r.questionId} className="flex gap-3 rounded-lg bg-card p-3 text-sm shadow-xs">
              <span
                className={`flex h-6 min-w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold tabular-nums ${gainLossBg(r.score)}`}
              >
                {r.score === null ? "—" : signed(r.score)}
              </span>
              <span>
                {r.reason}
                <SourceLinks ids={r.sourceIds} sources={sources} />
              </span>
            </li>
          ))}
        </ul>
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
        {report.score !== null && <span className="font-semibold">Score {signed(report.score)} on a scale from −100 to +100</span>}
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
          <h4 className="mt-6 mb-2 text-sm font-semibold">How the score is worked out</h4>
          <p className="mb-3 text-sm text-muted-foreground">
            Each question is answered from −2 (bad for shareholders) to +2 (good). An area&apos;s score is the average of
            its answers times 50, so it also runs from −100 to +100. The overall score weights the areas as shown and adds
            up their points. +15 to +49 is Bullish, +50 and above Strong bullish, −14 to +14 Neutral.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="py-1 pr-4 font-medium">Area</th>
                  <th className="py-1 pr-4 text-right font-medium">Area score</th>
                  <th className="py-1 pr-4 text-right font-medium">Weight</th>
                  <th className="py-1 pr-4 text-right font-medium">Points</th>
                  <th className="py-1 font-medium" />
                </tr>
              </thead>
              <tbody>
                {scoreBreakdown(report.pillars).map((row) => (
                  <tr key={row.id} className="border-t">
                    <td className="py-2 pr-4">{row.label}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{signed(row.score)}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{Math.round(row.weight)}%</td>
                    <td className="py-2 pr-4 text-right font-semibold tabular-nums">{signed(row.points)}</td>
                    <td className="py-2">
                      <PolarBar value={row.points} max={50} />
                    </td>
                  </tr>
                ))}
                <tr className="border-t font-semibold">
                  <td className="py-2 pr-4">Overall score</td>
                  <td className="py-2 pr-4" />
                  <td className="py-2 pr-4" />
                  <td className="py-2 pr-4 text-right tabular-nums">{signed(report.score)}</td>
                  <td className="py-2" />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            Confidence is high when at least 80% of the questions are answered and the areas do not pull in very different
            directions. It drops a step when more than a third of the researched reasons had to be shortened to what their
            pages support.
          </p>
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

      {!!report.trimmedByReview?.length && (
        <p className="mt-2 text-sm text-muted-foreground">
          {report.trimmedByReview.length} {report.trimmedByReview.length === 1 ? "reason was" : "reasons were"} shortened to
          the part the cited page supports.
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
