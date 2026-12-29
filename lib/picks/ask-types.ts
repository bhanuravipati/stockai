/** Questions to the documents of a finished run. The agent's side is agents/picks/picks_agent/chat.py. */
import { z } from "zod";

export const MAX_QUESTION = 500;
/** Earlier exchanges sent along, so that "and last year?" means something. */
export const MAX_HISTORY = 3;
const MAX_ANSWER = 2000;

const Quote = z.object({ pageId: z.string(), title: z.string(), kind: z.string(), text: z.string() });
const AskedPart = z.object({
  question: z.string(),
  /** quotes: the wording could not be proved, so only the printed lines are shown. */
  status: z.enum(["answered", "part", "quotes", "none", "failed"]),
  answer: z.string(),
  quotes: z.array(Quote),
  missing: z.string(),
  notes: z.array(z.string()),
  /** The phrases that were searched for, offered for an exact search. */
  words: z.array(z.string()).default([]),
});
export const AskReply = z.object({
  /** Said in place of answers when the documents are not the place for this question, or beside them when only part of it is. */
  message: z.string().nullable(),
  /** Parts of the question there was no room for. */
  leftOut: z.array(z.string()),
  companies: z.array(z.object({ symbol: z.string(), name: z.string(), parts: z.array(AskedPart) })),
});
export type AskQuote = z.infer<typeof Quote>;
export type AskPart = z.infer<typeof AskedPart>;
export type AskReply = z.infer<typeof AskReply>;

export const Exchange = z.object({ id: z.string(), question: z.string(), reply: AskReply });
export type Exchange = z.infer<typeof Exchange>;

export const AskRequest = z.object({
  question: z.string().trim().min(1).max(MAX_QUESTION),
  companies: z.array(z.string()).min(1).max(10),
  history: z.array(z.object({ question: z.string().max(MAX_QUESTION), answer: z.string().max(MAX_ANSWER) })).max(MAX_HISTORY),
});
export type AskRequest = z.infer<typeof AskRequest>;

export interface AskableCompany { symbol: string; name: string; pages: number }
export interface AskAccess { enabled: boolean; companies: AskableCompany[] }
export interface DocumentPage { title: string; kind: string; text: string }

export const history = (exchanges: Exchange[]): AskRequest["history"] =>
  exchanges.slice(-MAX_HISTORY).map(({ question, reply }) => ({
    question,
    answer: [
      ...reply.companies.map((c) => `${c.symbol}: ${c.parts.map((p) => p.answer || "not found").join(" ")}`),
      ...(reply.message ? [reply.message] : []),
    ].join("\n").slice(0, MAX_ANSWER),
  }));

const KINDS: Record<string, string> = {
  annual_report: "Annual report", transcript: "Call transcript", presentation: "Presentation", shareholding: "Shareholding",
};

/** "cdsl_annual.pdf, FY26, page 142" is "Annual report, FY26, page 142" to a person. */
export function sourceLabel({ title, kind }: { title: string; kind: string }): string {
  const rest = title.match(/\.[a-z]{3,4}, (.+)$/i)?.[1];
  return rest ? `${KINDS[kind] ?? "Document"}, ${rest}` : title;
}

/** The page cut around the quote, whose line breaks and dashes may differ. Null when it cannot be placed. */
export function markQuote(text: string, quote: string): [string, string, string] | null {
  const words = quote.match(/[\p{L}\p{N}]+/gu);
  if (!words) return null;
  const found = new RegExp(words.join("[^\\p{L}\\p{N}]+"), "iu").exec(text);
  return found && [text.slice(0, found.index), found[0], text.slice(found.index + found[0].length)];
}
