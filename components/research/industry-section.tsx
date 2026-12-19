import { ArrowDownRightIcon, ArrowRightIcon, ArrowUpRightIcon } from "lucide-react";
import { Points } from "@/components/research/points";
import { Refs } from "@/components/research/refs";
import type { IndustryOutlook } from "@/lib/equity/types";
import { TONE, type Tone } from "./tone";

const OUTLOOK: Record<IndustryOutlook["outlook"], { label: string; tone: Tone }> = {
  positive: { label: "Positive", tone: "good" },
  neutral: { label: "Neutral", tone: "mid" },
  negative: { label: "Negative", tone: "bad" },
  not_clear: { label: "Not clear", tone: "none" },
};
const STAGES = ["recovery", "expansion", "peak", "slowdown"] as const;
const STAGE_LABEL = { recovery: "Recovery", expansion: "Expansion", peak: "Peak", slowdown: "Slowdown" } as const;
const TOPICS = [
  { key: "demand", label: "Demand" },
  { key: "regulation", label: "Regulation and policy" },
  { key: "competition", label: "Competition" },
  { key: "peerTrends", label: "Peer trends" },
] as const;
const DRIVER = {
  tailwind: { label: "Tailwind", tone: "good", icon: ArrowUpRightIcon },
  neutral: { label: "Neutral", tone: "none", icon: ArrowRightIcon },
  headwind: { label: "Headwind", tone: "bad", icon: ArrowDownRightIcon },
} as const;

/** Where the company's industry stands. It is shown for context; only its drivers reach the score, through Economy. */
export function IndustrySection({ outlook, numbers }: { outlook: IndustryOutlook; numbers: Map<string, number> }) {
  const view = OUTLOOK[outlook.outlook];
  const topics = TOPICS.filter((t) => outlook[t.key].length > 0);
  return (
    <div className="space-y-5">
      <div className="grid gap-6 rounded-2xl border border-r-line bg-r-raised p-6 lg:grid-cols-[16rem_1fr]">
        <div className="space-y-5">
          <div>
            <p className="text-xs text-r-soft">{outlook.industry}</p>
            <p className={`font-display text-3xl font-semibold ${TONE[view.tone].text}`}>{view.label}</p>
          </div>
          <div>
            <p className="mb-2 text-xs text-r-soft">Stage of the cycle{outlook.cycleStage === "not_clear" && ": not clear"}</p>
            <ol className="grid grid-cols-4 gap-1">
              {STAGES.map((stage) => {
                const here = stage === outlook.cycleStage;
                return (
                  <li key={stage} aria-current={here ? "step" : undefined} className="min-w-0">
                    <span className={`block h-1.5 rounded-full ${here ? "bg-r-accent" : "bg-r-line"}`} aria-hidden />
                    <span className={`mt-1 block text-[10px] ${here ? "font-semibold text-r-ink" : "text-r-soft"}`}>{STAGE_LABEL[stage]}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
        <Points items={outlook.summary} numbers={numbers} style="numbered" />
      </div>

      {topics.length > 0 && (
        <div className="grid items-start gap-5 md:grid-cols-2">
          {topics.map((topic) => (
            <div key={topic.key} className="space-y-3 rounded-2xl border border-r-line bg-r-raised p-5 print:break-inside-avoid">
              <h3 className="font-semibold text-r-ink">{topic.label}</h3>
              <Points items={outlook[topic.key]} numbers={numbers} style="numbered" />
            </div>
          ))}
        </div>
      )}

      {outlook.drivers.length > 0 && (
        <ul className="divide-y divide-r-line rounded-2xl border border-r-line bg-r-raised">
          {outlook.drivers.map((driver, i) => {
            const { label, tone, icon: Icon } = DRIVER[driver.direction];
            return (
              <li key={i} className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-4">
                <span className={`inline-flex h-6 w-24 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium ${TONE[tone].soft}`}>
                  <Icon className="size-3.5" aria-hidden /> {label}
                </span>
                <div className="min-w-0 text-[15px] leading-relaxed text-r-ink">
                  <p><span className="font-medium">{driver.name}.</span> {driver.transmission}</p>
                  <Refs cites={driver.citations} numbers={numbers} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {outlook.gaps.length > 0 && <p className="text-sm text-r-soft">Not known: {outlook.gaps.map((g) => g.replace(/\.$/, "")).join("; ")}.</p>}
    </div>
  );
}
