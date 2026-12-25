import { CheckIcon, MinusIcon, XIcon } from "lucide-react";
import type { InvestorCheck, ValuationFacts } from "@/lib/picks/score-types";
import { gapText, rupees, valuation, valuationSentence, VIEW_LABELS } from "@/lib/picks/valuation";
import { cn } from "@/lib/utils";

const INVESTORS: Record<InvestorCheck["id"], string> = { graham: "Benjamin Graham", lynch: "Peter Lynch", buffett: "Warren Buffett" };
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

function Outcome({ pass }: { pass: InvestorCheck["pass"] }) {
  const [Icon, word, tone] = pass === null ? [MinusIcon, "Not used", "text-muted-foreground"] : pass ? [CheckIcon, "Pass", "text-gain"] : [XIcon, "Fail", "text-loss"];
  return <span className={cn("flex w-20 shrink-0 items-center gap-1 font-medium", tone)}><Icon className="size-3.5" aria-hidden="true" />{word}</span>;
}

/** Is the price fair, by how much not, and what that rests on. */
export function ValuationPanel({ facts }: { facts: ValuationFacts | undefined }) {
  const { onlyPeers } = valuation(facts);
  return (
    <section aria-labelledby="valuation-heading" className="space-y-4 rounded-lg border bg-card p-4 sm:p-5">
      <div className="space-y-1.5">
        <h2 id="valuation-heading" className="text-base font-semibold">Is the price fair?</h2>
        <p className="text-sm break-words">{valuationSentence(facts)}</p>
        {facts && (
          <p className="text-xs text-muted-foreground">
            An estimate, not a forecast: the price may never get there. {onlyPeers && "Only compared with similar companies. "}Price from {day.format(new Date(facts.pricedAt))}.
          </p>
        )}
      </div>

      {facts && (
        <>
          {facts.views.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">What each way of looking says</h3>
              <ul className="divide-y rounded-md border text-sm">
                {facts.views.map((view) => (
                  <li key={view.id} className="space-y-0.5 px-3 py-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-medium">{VIEW_LABELS[view.id]}</span>
                      <span className="tabular-nums"><span className="font-semibold">{rupees(view.price)}</span> <span className="text-xs text-muted-foreground">{gapText(view.price / facts.price - 1)}</span></span>
                    </div>
                    <p className="text-xs text-muted-foreground break-words">
                      {view.basis}
                      {view.id === "business" && facts.cashRange && ` At 14% it would be ${rupees(facts.cashRange.low)}, at 12% ${rupees(facts.cashRange.high)}.`}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {facts.assumes && <p className="text-sm break-words"><span className="font-medium">What the price assumes:</span> {facts.assumes}</p>}

          {facts.leaders.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Top companies of its industry</h3>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr><th className="px-3 py-2 font-medium">Company</th><th className="px-3 py-2 text-right font-medium">P/E</th><th className="px-3 py-2 text-right font-medium">EV/EBITDA</th><th className="px-3 py-2 text-right font-medium">Beside the others</th></tr>
                  </thead>
                  <tbody className="divide-y border-t">
                    {facts.leaders.map((l) => (
                      <tr key={l.symbol}>
                        <td className="px-3 py-2 break-words">{l.name}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{l.forwardPe?.toFixed(1) ?? "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{l.evToEbitda?.toFixed(1) ?? "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{l.gap === null ? "—" : gapText(l.gap)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground">Ranked on quality, growth and safety. The last column compares only the companies in this table, so it is not a full valuation.</p>
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Famous investors&apos; rules</h3>
            <ul className="space-y-1.5 text-xs">
              {facts.checks.map((check) => (
                <li key={check.id} className="flex items-start gap-3">
                  <Outcome pass={check.pass} />
                  <p className="min-w-0 break-words"><span className="font-medium">{INVESTORS[check.id]}:</span> <span className="text-muted-foreground">{check.reason}</span></p>
                </li>
              ))}
            </ul>
          </div>

          {facts.analystTarget && <p className="text-xs text-muted-foreground">Analysts&apos; average 12-month target: {rupees(facts.analystTarget)}. That is their view, not ours.</p>}
        </>
      )}
    </section>
  );
}
