import type { Band } from "@/lib/equity/view";

export type Tone = "good" | "mid" | "bad" | "none";

/** Colour classes by tone. They are written out so Tailwind can see them. */
export const TONE = {
  good: { text: "text-r-good", bg: "bg-r-good", soft: "bg-r-good/12 text-r-good", ring: "ring-r-good/40", var: "var(--r-good)" },
  mid: { text: "text-r-mid", bg: "bg-r-mid", soft: "bg-r-mid/15 text-r-mid", ring: "ring-r-mid/40", var: "var(--r-mid)" },
  bad: { text: "text-r-bad", bg: "bg-r-bad", soft: "bg-r-bad/12 text-r-bad", ring: "ring-r-bad/40", var: "var(--r-bad)" },
  none: { text: "text-r-soft", bg: "bg-r-soft", soft: "bg-r-soft/12 text-r-soft", ring: "ring-r-soft/30", var: "var(--r-soft)" },
} as const;

/** 65 and up is good, 45 to 64 is middling, below 45 is weak: the same cut-offs as the bands. */
export const toneOfScore = (score: number | null): Tone => (score === null ? "none" : score >= 65 ? "good" : score >= 45 ? "mid" : "bad");

export const toneOfBand = (band: Band): Tone =>
  band === "closer_look" ? "good" : band === "mixed" ? "mid" : band === "be_careful" ? "bad" : "none";
