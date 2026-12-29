// No database or AI imports here: everything outside arrives through `CheckDeps`.
import type { AgentInput, OnProgress } from "./agent";
import type { CompanyFigures } from "./fetch-figures";
import { scoreHealth } from "./score";
import { AGENT_QUESTIONS } from "./segments";
import type { AgentOutput, HealthReport, Item } from "./types";

export interface CheckDeps {
  fetchFigures(symbol: string, exchange: string, name: string): Promise<CompanyFigures | null>;
  runAgent(input: AgentInput, onProgress?: OnProgress): Promise<AgentOutput>;
  today(): string;
}

/** One company's health check, from figures to finished report. */
export async function checkHealth(
  company: { symbol: string; name: string; exchange: string },
  deps: CheckDeps,
  onProgress?: OnProgress
): Promise<HealthReport> {
  onProgress?.("figures", "working");
  const data = await deps.fetchFigures(company.symbol, company.exchange, company.name);
  if (!data) throw new Error(`Yahoo Finance has no price for ${company.symbol}.`);
  onProgress?.("figures", "done");

  const found = await deps.runAgent(
    {
      companyName: company.name,
      symbol: company.symbol,
      exchange: company.exchange,
      sector: data.sector,
      industry: data.industry,
      today: deps.today(),
      questions: AGENT_QUESTIONS,
      evidence: data.items.filter((i) => i.score !== null).map((i) => ({ id: i.id, text: `${i.label}: ${i.text}` })),
      headlines: data.headlines,
    },
    onProgress
  );

  const answers = new Map(found.answers.map((a) => [a.questionId, a]));
  const researched: Item[] = AGENT_QUESTIONS.map((q) => {
    const a = answers.get(q.id);
    const settled = !!a && a.score !== null && a.sourceIds.length > 0;
    return {
      id: q.id,
      segment: q.segment,
      label: q.label,
      text: settled ? a.reason : "No page was found that settles this.",
      score: settled ? a.score : null,
      sourceIds: settled ? a.sourceIds : [],
    };
  });
  const ticker = company.symbol.includes(".") ? company.symbol : `${company.symbol}.${company.exchange === "BSE" ? "BO" : "NS"}`;

  const report: HealthReport = {
    ...scoreHealth([...researched, ...data.items], found.redFlags),
    symbol: company.symbol,
    companyName: company.name,
    exchange: company.exchange,
    sector: data.sector,
    industry: data.industry,
    createdAt: new Date().toISOString(),
    price: data.price,
    marketCap: data.marketCap,
    events: found.events,
    redFlags: found.redFlags,
    narrative: found.narrative,
    figures: data.figures,
    sources: [...found.sources, { id: "yahoo", url: `https://finance.yahoo.com/quote/${encodeURIComponent(ticker)}`, title: "Yahoo Finance" }],
    gaps: found.gaps,
    removedByReview: found.removedByReview,
    model: found.model,
    usage: found.usage,
  };
  return report;
}
