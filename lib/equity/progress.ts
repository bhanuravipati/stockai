import { parseStepLine } from "@/lib/agents/progress";

/** The steps of a research run, as the agent names them and the page shows them. */
export const RESEARCH_STEPS = ["documents", "plan", "fundamentals", "macro", "industry", "sentiment", "verify", "report"] as const;

export type ResearchStep = (typeof RESEARCH_STEPS)[number];

export const parseStep = (line: string) => parseStepLine(line, RESEARCH_STEPS);
