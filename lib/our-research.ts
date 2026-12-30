/** The figures of the public Research page. Each comes from a file in agents/picks/evals; change them together. */

/** `was` and `now`: whether the search gave the reader the right line, before and after the last change. */
export interface Question { id: string; company: string; kind: string; unseen: boolean; question: string; line: string; was: boolean; now: boolean }

type Asked = { id: string; symbol: string; kind: string; split: string; question: string; line: string };
type Result = { questions: { id: string; shown: boolean }[] };

const KIND: Record<string, string> = { annual_report: "Annual report", transcript: "Call transcript", presentation: "Results slides" };
const MOST = 160;

export function questionsFrom(asked: Asked[], before: Result, after: Result): Question[] {
  const [was, now] = [before, after].map((r) => new Map(r.questions.map((q) => [q.id, q.shown])));
  return asked.map((q) => ({
    id: q.id, company: q.symbol, kind: KIND[q.kind] ?? q.kind, unseen: q.split !== "tune", question: q.question,
    line: q.line.length > MOST ? `${q.line.slice(0, MOST).replace(/\s+\S*$/, "")}…` : q.line,
    was: was.get(q.id) ?? false, now: now.get(q.id) ?? false,
  }));
}

export const outcome = (q: Question) => (!q.now ? "missed" : q.was ? "found" : "gained");
export const share = (part: number, all: number) => Math.round((100 * part) / all);

/** EXPERIMENTS.md, "Earlier results: the document reader alone": months-1, the 30 held-back questions. */
export const READER = { right: 26, of: 30 };
/** EXPERIMENTS.md, Experiments 1 and 2 together: IIFL Finance, CDSL and Groww, 18 answers each. Cost in dollars a report. */
export const REPORTS = [
  { name: "Small model in every role", note: "What the product runs today", right: 34, flawed: 14, wrong: 1, blank: 5, cost: 0.17 },
  { name: "Larger model in the deciding roles", note: "Being considered", right: 43, flawed: 8, wrong: 1, blank: 2, cost: 0.64 },
] as const;
/** evals/why.py: failed answers that could be compared with a good one, and those whose evidence had been collected. */
export const FAILED = { all: 85, hadThePage: 72 };
