/** The one list of questions the research team answers. Each is phrased so that yes is good for shareholders. */
import { AGENT_QUESTIONS } from "@/lib/portfolio/segments";
import type { Domain, RunInput } from "./types";

const DOMAIN_OF: Record<string, Domain> = { news: "news", future: "growth", macro: "impact", industry: "impact" };

export const PICK_QUESTIONS: RunInput["questions"] = [
  { id: "cash_backed", domain: "business", text: "Over recent years, has reported profit turned into operating cash?" },
  { id: "management_delivery", domain: "business", text: "Has management done what it said it would in earlier calls and reports?" },
  { id: "governance", domain: "business", text: "Are the audit report, related-party dealings and promoter pledges free of serious concerns?" },
  { id: "advantage", domain: "business", text: "Does the company have an edge that rivals would find hard to copy, shown by facts?" },
  ...AGENT_QUESTIONS.map((q) => ({ id: q.id, domain: DOMAIN_OF[q.segment], text: q.text })),
];
