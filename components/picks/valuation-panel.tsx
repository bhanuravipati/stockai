import { CheckIcon, MinusIcon, XIcon } from "lucide-react";
import { growthSummary } from "@/lib/picks/growth";
import type { GrowthCheck, InvestorCheck, ValuationFacts } from "@/lib/picks/score-types";
import { basisOf, gapText, leadersNote, rupees, valuation, valuationSentence, VIEW_LABELS, whyPrice } from "@/lib/picks/valuation";
import { cn } from "@/lib/utils";

const INVESTORS: Record<InvestorCheck["id"], string> = { graham: "Benjamin Graham", lynch: "Peter Lynch", buffett: "Warren Buffett" };
const GROWTH: Record<GrowthCheck["id"], string> = {
  sales: "Sales growth", profit: "Profit growth", speed: "Growth speeding up", capital: "Return on capital", price: "Price against growth",
};
/** Name, scale and price in one line; on a phone the scale goes under the other two. */
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 sm:grid-cols-[13.5rem_minmax(0,1fr)_11rem]";
const CELL = "px-1.5 py-2 first:pl-3 last:pr-3 sm:px-3";
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

function Outcome({ pass }: { pass: InvestorCheck["pass"] }) {
  const [Icon, word, tone] = pass === null ? [MinusIcon, "Not used", "text-muted-foreground"] : pass ? [CheckIcon, "Pass", "text-gain"] : [XIcon, "Fail", "text-loss"];
  return <span className={cn("flex shrink-0 items-center gap-1 font-medium", tone)}><Icon className="size-3.5" aria-hidden="true" />{word}</span>;
}

function Checks<Id extends string>({ checks, names, className }: { checks: { id: Id; pass: boolean | null; reason: string }[]; names: Record<Id, string>; className?: string }) {
  return (
    <ul className={cn("rounded-md border text-xs", className)}>
      {checks.map((check) => (
        <li key={check.id} className="space-y-0.5 px-3 py-2">
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium">{names[check.id]}</span>
            <Outcome pass={check.pass} />
          </div>
          <p className="break-words text-muted-foreground">{check.reason}</p>
        </li>
      ))}
    </ul>
  );
}

/** One fair price on the shared scale, joined to today's price by a line. The words beside it say the same. */
function Spread({ price, now, max }: { price: number; now: number; max: number }) {
  const at = (n: number) => (n / max) * 100;
  const tone = price > now ? "bg-gain" : "bg-loss";
  return (
    <div aria-hidden="true" className="relative h-4">
      <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
      <div className={cn("absolute top-1/2 h-1 -translate-y-1/2 opacity-50", tone)} style={{ left: `${at(Math.min(price, now))}%`, width: `${at(Math.abs(price - now))}%` }} />
      <div className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: `${at(now)}%` }} />
      <div className={cn("absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card", tone)} style={{ left: `${at(price)}%` }} />
    </div>
  );
}

/** Is the price fair, by how much not, and what that rests on. */
export function ValuationPanel({ facts }: { facts: ValuationFacts | undefined }) {
  const { onlyPeers } = valuation(facts);
  const why = whyPrice(facts);
  // The scale starts at zero, so twice as far along is twice the price.
  const max = facts ? Math.max(facts.price, ...facts.views.map((v) => v.price)) * 1.04 : 1;
  const nowAt = facts ? (facts.price / max) * 100 : 0;
  return (
    <section aria-labelledby="valuation-heading" className="space-y-4 rounded-lg border bg-card p-4 sm:p-5">
      <div className="space-y-1.5">
        <h2 id="valuation-heading" className="text-base font-semibold">Is the price fair?</h2>
        <p className="text-sm font-medium break-words sm:text-base">{valuationSentence(facts)}</p>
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
              <div className="rounded-md border px-3">
                <div aria-hidden="true" className={cn(ROW, "pt-2")}>
                  <div className="relative col-span-2 h-4 text-xs font-medium sm:col-span-1 sm:col-start-2">
                    <span className="absolute whitespace-nowrap" style={nowAt > 50 ? { right: `${100 - nowAt}%` } : { left: `${nowAt}%` }}>Now {rupees(facts.price)}</span>
                  </div>
                </div>
                <ul className="divide-y text-sm">
                  {facts.views.map((view) => (
                    <li key={view.id} className={cn(ROW, "gap-y-1 py-2 sm:gap-y-0.5")}>
                      <span className="font-medium">{VIEW_LABELS[view.id]}{view.id === "business" && facts.cashRange && " (DCF)"}</span>
                      <span className="text-right tabular-nums sm:order-1">
                        <span className="font-semibold">{rupees(view.price)}</span> <span className="block text-xs text-muted-foreground sm:inline">{gapText(view.price / facts.price - 1)}</span>
                      </span>
                      <div className="col-span-2 sm:col-span-1"><Spread price={view.price} now={facts.price} max={max} /></div>
                      <p className="col-span-2 text-xs text-muted-foreground break-words sm:order-2 sm:col-span-3">
                        {basisOf(view, facts)}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {facts.businessNote && <p className="text-xs text-muted-foreground">{facts.businessNote}</p>}
          {leadersNote(facts) && <p className="text-xs text-muted-foreground">{leadersNote(facts)}</p>}

          {why.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Why the price looks this way</h3>
              {why.map((line) => <p key={line} className="text-sm break-words">{line}</p>)}
            </div>
          )}

          {why.length === 0 && facts.assumes && <p className="text-sm break-words"><span className="font-medium">What the price assumes:</span> {facts.assumes}</p>}

          <div className={cn("grid gap-x-6 gap-y-4", facts.leaders.length > 0 && "lg:grid-cols-[3fr_2fr]")}>
            {facts.leaders.length > 0 && (
              <div className="min-w-0 space-y-2">
                <h3 className="text-sm font-semibold">Top companies of its industry</h3>
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full text-xs sm:text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr><th className={cn(CELL, "font-medium")}>Company</th><th className={cn(CELL, "text-right font-medium")}>P/E</th><th className={cn(CELL, "text-right font-medium")}>EV/EBITDA</th><th className={cn(CELL, "text-right font-medium")}>Beside the others</th></tr>
                    </thead>
                    <tbody className="divide-y border-t">
                      {facts.leaders.map((l) => (
                        <tr key={l.symbol}>
                          <td className={cn(CELL, "break-words")}>{l.name}</td>
                          <td className={cn(CELL, "text-right tabular-nums")}>{l.forwardPe?.toFixed(1) ?? "—"}</td>
                          <td className={cn(CELL, "text-right tabular-nums")}>{l.evToEbitda?.toFixed(1) ?? "—"}</td>
                          <td className={cn(CELL, "text-right tabular-nums sm:whitespace-nowrap")}>{l.gap === null ? "—" : gapText(l.gap)}</td>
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
              <Checks checks={facts.checks} names={INVESTORS} className="divide-y" />
            </div>
          </div>

          {facts.growth && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h3 className="text-sm font-semibold">What growth investors look for</h3>
                <p className="text-sm font-medium">{growthSummary(facts.growth)}</p>
              </div>
              <Checks checks={facts.growth} names={GROWTH} className="grid gap-x-6 py-1 sm:grid-cols-2" />
              <p className="text-xs text-muted-foreground">Growth that came from buying other companies counts here too.</p>
            </div>
          )}

          <p className="text-xs text-muted-foreground">The rules of famous and growth investors are for your own judgement. They do not change the score or the fair price.</p>

          {facts.analystTarget && <p className="text-xs text-muted-foreground">Analysts&apos; average 12-month target: {rupees(facts.analystTarget)}. That is their view, not ours.</p>}
        </>
      )}
    </section>
  );
}
