/** How one point of the report is cut up for reading: a first sentence to lead with, and the figures inside it. */

const ABBREVIATIONS = /(?:\b(?:vs|e\.g|i\.e|etc|approx|ltd|pvt|co|inc|no|rs|mr|ms|dr|st)|\b[A-Z])\.$/i;

/** The first sentence, and everything after it. */
export function splitPoint(text: string): { lead: string; rest: string } {
  const body = text.trim();
  let depth = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && /[.!?]/.test(ch) && /\s/.test(body[i + 1] ?? "")) {
      const head = body.slice(0, i + 1);
      if (ch === "." && ABBREVIATIONS.test(head.split(/\s+/).pop() ?? "")) continue;
      return { lead: body.slice(0, i + 1), rest: body.slice(i + 1).trim() };
    }
  }
  return { lead: body, rest: "" };
}

const AMOUNT = String.raw`(?:INR|₹|Rs\.?)\s?(?:Mn|Cr|Bn)?\s?-?\d[\d,]*(?:\.\d+)?(?:\s?(?:Mn|Cr|Bn|crore|million|billion)\b)?`;
const RATIO = String.raw`-?\d[\d,]*(?:\.\d+)?\s?(?:%|x\b|times\b)`;
const FIGURE = new RegExp(`${AMOUNT}|${RATIO}`, "g");

export interface Segment {
  text: string;
  figure: boolean;
}

/** The text in order, with each amount, percentage or multiple marked as a figure. */
export function figuresIn(text: string): Segment[] {
  const parts: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(FIGURE)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), figure: false });
    parts.push({ text: m[0], figure: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), figure: false });
  return parts;
}
