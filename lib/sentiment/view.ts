/** What the sentiment screens draw. No React here, so it can be tested. */
import type { Verdict } from "./types";

export const VERDICT_LABEL: Record<Verdict, string> = {
  STRONG_BULLISH: "Strong bullish",
  BULLISH: "Bullish",
  NEUTRAL: "Neutral",
  BEARISH: "Bearish",
  STRONG_BEARISH: "Strong bearish",
  NOT_ENOUGH_DATA: "Not enough data",
};

export const VERDICT_SIGN: Record<Verdict, number> = {
  STRONG_BULLISH: 1,
  BULLISH: 1,
  NEUTRAL: 0,
  BEARISH: -1,
  STRONG_BEARISH: -1,
  NOT_ENOUGH_DATA: 0,
};

export const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export const DISCLAIMER = "Research information, not investment advice. The accuracy of these verdicts has not been proven.";
