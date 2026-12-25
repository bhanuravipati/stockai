/** Plain names for the ids a written point rests on. */
import { VIEW_LABELS } from "./valuation";
import { AGENT_QUESTIONS } from "@/lib/portfolio/segments";

const QUESTION_LABELS: Record<string, string> = {
  cash_backed: "Cash behind the profit",
  management_delivery: "Keeping promises",
  governance: "Governance",
  advantage: "Edge over rivals",
  crowd_mood: "Crowd mood",
  ...Object.fromEntries(AGENT_QUESTIONS.map((q) => [q.id, q.label])),
};

export const questionLabel = (q: { id: string; text: string }): string => QUESTION_LABELS[q.id] ?? q.text;

type Item = { id: string; text: string };

export function evidenceLabels(
  figures: Item[],
  questions: Item[],
  output: { objections: { id: string }[]; redFlags: { stage?: string | null }[] },
): Record<string, string> {
  return Object.fromEntries([
    ...Object.entries(VIEW_LABELS).map(([id, label]) => [`view_${id}`, label]),
    ["fair_price", "Fair price"], ["price_assumes", "What the price assumes"],
    ...figures.map((f) => [f.id, f.text.split(":")[0]]),
    ...questions.map((q) => [q.id, questionLabel(q)]),
    ...output.objections.map((o, i) => [o.id, `Objection ${i + 1}`]),
    ...output.redFlags.map((f, i) => [`flag_${i + 1}`, `${f.stage === "alleged" ? "Open allegation" : "Serious problem"} ${i + 1}`]),
  ]);
}
