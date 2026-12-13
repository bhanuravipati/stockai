import { VERDICT_LABEL } from "@/lib/sentiment/view";
import type { Report, Verdict } from "@/lib/sentiment/types";

export interface HistoryRow {
  createdAt: string;
  verdict: Verdict;
  score: number | null;
  priceAtVerdict: number | null;
}

export function Walkthrough({ report }: { report: Report; history: HistoryRow[] }) {
  return <p className="rounded-lg border bg-card p-6">{VERDICT_LABEL[report.verdict]}</p>;
}
