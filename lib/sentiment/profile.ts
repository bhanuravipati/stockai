/** When a saved company profile and question plan can be used again. */
import { QUESTIONS_VERSION } from "./questions";
import type { CompanyProfile, QuestionPlan } from "./types";

const MAX_AGE_DAYS = 90;

export interface SavedProfile {
  profile: CompanyProfile;
  plan: QuestionPlan;
  version: number;
  questionsVersion: number;
  sector: string | null;
  industry: string | null;
  builtAt: string;
}

export function reusable(
  saved: SavedProfile | null,
  facts: { sector?: string; industry?: string },
  now: Date,
  refresh: boolean
): boolean {
  if (!saved || refresh || saved.questionsVersion !== QUESTIONS_VERSION) return false;
  if (now.getTime() - new Date(saved.builtAt).getTime() >= MAX_AGE_DAYS * 86_400_000) return false;
  // Yahoo sometimes returns nothing; that is missing data, not a change.
  if (facts.sector && facts.sector !== saved.sector) return false;
  if (facts.industry && facts.industry !== saved.industry) return false;
  return true;
}
