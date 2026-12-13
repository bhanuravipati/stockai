// No database or AI imports here: everything outside arrives through `AnalyzeDeps`.
import type { fetchNumbers } from "./fetch-numbers";
import { scoreNumbers } from "./numbers";
import { reusable, type SavedProfile } from "./profile";
import type { OnProgress } from "./progress";
import { BY_CODE, QUESTIONS, QUESTIONS_VERSION } from "./questions";
import { scoreReport } from "./score";
import type { Report, ResearchInput, ResearchResult } from "./types";

export interface AnalyzeDeps {
  findCompany(symbol: string): Promise<{ id: string; symbol: string; name: string; exchange: string } | null>;
  fetchNumbers: typeof fetchNumbers;
  research?: (input: ResearchInput, onProgress?: OnProgress) => Promise<ResearchResult>;
  save(companyId: string, report: Report): Promise<void>;
  loadProfile(companyId: string): Promise<SavedProfile | null>;
  saveProfile(companyId: string, saved: SavedProfile): Promise<void>;
}

export async function analyzeStock(
  symbol: string,
  deps: AnalyzeDeps,
  { refresh = false, onProgress }: { refresh?: boolean; onProgress?: OnProgress } = {}
): Promise<Report> {
  const wanted = symbol.toUpperCase();
  const company = await deps.findCompany(wanted);
  if (!company) {
    throw new Error(`${wanted} is not in the company list. Open /company/${wanted} in the app once, then retry.`);
  }

  onProgress?.("numbers", "working");
  const numbers = await deps.fetchNumbers(company.symbol, company.exchange);
  if (!numbers) throw new Error(`No market data for ${company.symbol} from Yahoo Finance.`);

  const ticker = company.symbol.includes(".")
    ? company.symbol
    : `${company.symbol}.${company.exchange.toUpperCase() === "BSE" ? "BO" : "NS"}`;
  const fromNumbers = scoreNumbers(numbers, ticker);
  onProgress?.("numbers", "done");

  const now = new Date();
  const saved = deps.research ? await deps.loadProfile(company.id) : null;
  const reused = saved && reusable(saved, numbers, now, refresh) ? saved : null;
  // The agent takes a few seconds to start; show that the next step has begun.
  if (deps.research) onProgress?.("company", "working");
  const research = await deps.research?.(
    {
      companyName: company.name,
      symbol: company.symbol,
      exchange: company.exchange,
      today: now.toISOString().slice(0, 10),
      numbers: { ...numbers },
      facts: { sector: numbers.sector, industry: numbers.industry, marketCap: numbers.marketCap, price: numbers.price },
      saved: reused && { profile: reused.profile, plan: reused.plan },
    },
    onProgress
  );
  const version = reused ? reused.version : (saved?.version ?? 0) + 1;

  const questions = research?.questions ?? QUESTIONS.filter((q) => BY_CODE.has(q.id));
  const sources = [fromNumbers.source, ...(research?.sources ?? []), ...(research?.profile.sources ?? [])];
  // The AI may not answer the numbers questions; those belong to the code.
  const researched = (research?.answers ?? []).filter(
    (a) => !fromNumbers.answers.some((n) => n.questionId === a.questionId)
  );

  const result = scoreReport({
    questions,
    answers: [...fromNumbers.answers, ...researched],
    redFlags: research?.redFlags ?? [],
    sources,
    trimmed: research?.trimmedByReview,
  });

  const report: Report = {
    ...result,
    symbol: company.symbol,
    companyName: company.name,
    createdAt: now.toISOString(),
    researchIncluded: !!research,
    changeTriggers: research?.changeTriggers ?? [],
    sources,
    priceAtVerdict: numbers.price ?? null,
    model: research?.model ?? null,
    profile: research?.profile,
    questionPlan: research?.questionPlan,
    questions,
    listVersion: research && version,
    numbers,
    removedByReview: research?.removedByReview,
    trimmedByReview: research?.trimmedByReview,
    trace: research?.trace,
  };

  await deps.save(company.id, report);
  // Only after the report, so a failed run leaves nothing behind.
  if (research && !reused) {
    await deps.saveProfile(company.id, {
      profile: research.profile,
      plan: research.questionPlan,
      version,
      questionsVersion: QUESTIONS_VERSION,
      sector: numbers.sector ?? null,
      industry: numbers.industry ?? null,
      builtAt: now.toISOString(),
    });
  }
  onProgress?.("verdict", "done");
  return report;
}
