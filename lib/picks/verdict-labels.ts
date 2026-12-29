/** The one place verdict labels and colours live, so they can be changed quickly. */
import type { EvidenceStrength, Verdict } from "./score-types";

export interface VerdictStyle {
  label: string;
  /** Semantic background + text classes; never used without the label word beside it. */
  badgeClass: string;
}

export const VERDICT_STYLES: Record<Verdict, VerdictStyle> = {
  top_pick: {
    label: "Top pick",
    badgeClass: "border-gain/30 bg-gain/10 text-gain",
  },
  wait: {
    label: "Wait",
    badgeClass: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  skip: {
    label: "Skip",
    badgeClass: "border-loss/30 bg-loss/10 text-loss",
  },
  not_enough_data: {
    label: "Not enough data",
    badgeClass: "border-border bg-muted text-muted-foreground",
  },
};

export const EVIDENCE_LABELS: Record<EvidenceStrength, string> = {
  strong: "Strong",
  partial: "Partial",
  thin: "Thin",
};
