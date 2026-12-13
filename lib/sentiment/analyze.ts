// No database or AI imports here: everything outside arrives through `AnalyzeDeps`.
import type { fetchNumbers } from "./fetch-numbers";
import { scoreNumbers } from "./numbers";
import { QUESTIONS } from "./questions";
import { scoreReport } from "./score";
import type { Report, ResearchInput, ResearchResult } from "./types";

export interface AnalyzeDeps {
  findCompany(symbol: string): Promise<{ id: string; symbol: string; name: string; exchange: string } | null>;
  fetchNumbers: typeof fetchNumbers;
  research?: (input: ResearchInput) => Promise<ResearchResult>;
  save(companyId: string, report: Report): Promise<void>;
}

export async function analyzeStock(symbol: string, deps: AnalyzeDeps): Promise<Report> {
  const wanted = symbol.toUpperCase();
  const company = await deps.findCompany(wanted);
  if (!company) {
    throw new Error(`${wanted} is not in the company list. Open /company/${wanted} in the app once, then retry.`);
  }

  const numbers = await deps.fetchNumbers(company.symbol, company.exchange);
  if (!numbers) throw new Error(`No market data for ${company.symbol} from Yahoo Finance.`);

  const ticker = company.symbol.includes(".")
    ? company.symbol
    : `${company.symbol}.${company.exchange.toUpperCase() === "BSE" ? "BO" : "NS"}`;
  const fromNumbers = scoreNumbers(numbers, ticker);

  const now = new Date();
  const research = await deps.research?.({
    companyName: company.name,
    symbol: company.symbol,
    exchange: company.exchange,
    today: now.toISOString().slice(0, 10),
    numbers: { ...numbers },
  });

  const questions = research ? QUESTIONS : QUESTIONS.filter((q) => q.pillar === "reality");
  const sources = [fromNumbers.source, ...(research?.sources ?? [])];
  // The AI may not answer the numbers questions; those belong to the code.
  const researched = (research?.answers ?? []).filter(
    (a) => !fromNumbers.answers.some((n) => n.questionId === a.questionId)
  );

  const result = scoreReport({
    questions,
    answers: [...fromNumbers.answers, ...researched],
    redFlags: research?.redFlags ?? [],
    sources,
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
    trace: research?.trace,
  };

  await deps.save(company.id, report);
  return report;
}
