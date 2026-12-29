/** A small made-up report in the shape the research agent returns. For tests only. */
const cite = { filePath: "/docs/ratios/key_ratios.json", sectionId: "roe", excerpt: "latest: 21" };

const category = (id: string, label: string, weight: number, score: number | null, over = {}) => ({
  id, label, weight, score,
  signals: score === null ? [] : [{ label: `${label} signal`, value: "21%", comparedWith: "15% or more is good", points: score, by: "rule", citations: [cite] }],
  missing: score === null ? [`evidence for ${label.toLowerCase()}`] : [],
  ...over,
});

export const sample = () => ({
  symbol: "ALPHA", companyName: "Alpha Industries Limited", exchange: "NSE", asOf: "2026-12-19",
  stance: "neutral", confidence: "low",
  executiveSummary: [{ text: "Return on equity is 21%.", citations: [cite] }],
  thesisFor: [{ text: "It earns well.", citations: [cite] }],
  thesisAgainst: [{ text: "Growth is slowing.", citations: [cite] }],
  expectNext: [{ text: "Management plans a new plant in FY28.", citations: [cite] }],
  whatWouldChange: ["Two quarters of rising margins."],
  classification: { sector: "Industrials", industry: "Machinery", companyType: "general", family: "other", reason: "Makes machines." },
  metrics: [{ name: "Return on equity", value: 21, unit: "%", period: "latest", formulaUsed: "reported", citation: cite, inputCitations: [], basis: "not_applicable", entity: null }],
  drivers: [{ name: "Interest rates", direction: "tailwind", transmission: "Cheaper loans.", citations: [cite] }],
  guidance: [{ statement: "We will open a plant.", period: "FY28", speaker: "The chair", quarter: "Q2 FY27", citations: [cite] }],
  contradictions: [{ between: ["macro", "sentiment"], description: "Demand is falling but growth is promised.", resolved: false, resolution: "Next quarter." }],
  notCovered: ["Not among the documents: annual report."],
  sources: [{ filePath: cite.filePath, sectionId: "roe", title: "Yahoo Finance: key ratios", url: "https://finance.yahoo.com/quote/ALPHA.NS/", period: "latest" }],
  verificationStatus: "partial", disclaimer: "Not advice.", model: "a-model",
  usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, seconds: 2 },
  score: {
    overall: 58, band: "mixed", evidence: "partial", coverage: 85,
    categories: [
      category("valuation", "Undervalued", 25, 60), category("fundamentals", "Fundamentals and EPS", 20, 67), category("growth", "Future growth", 15, 26),
      category("resilience", "Resilience", 10, 88), category("management", "Management", 10, null), category("shareholding", "Shareholding", 5, 66),
      category("products", "Products and services", 5, null), category("economy", "Economy", 5, 50), category("analysts", "Analyst ratings", 5, 52),
    ],
    warnings: [{ text: "Bad loans rose.", cap: 60, citations: [cite] }], notes: [],
  } as Record<string, unknown> | null,
});
