/** What a health check looks at. The agent gets its questions from here, so there is one list. */
export type SegmentId = "news" | "future" | "macro" | "industry" | "peers" | "fundamentals";

export interface Segment {
  id: SegmentId;
  label: string;
  weight: number;
  /** Now and next, or the record so far. */
  half: "now" | "record";
  asks: string;
}

export const SEGMENTS: Segment[] = [
  { id: "news", label: "News", weight: 20, half: "now", asks: "What is happening at the company right now?" },
  { id: "future", label: "Plans and order book", weight: 20, half: "now", asks: "What is the company building for the years ahead?" },
  { id: "macro", label: "Economy", weight: 15, half: "now", asks: "Do India and the world help or hurt it today?" },
  { id: "industry", label: "Industry outlook", weight: 15, half: "now", asks: "Is its industry heading the right way?" },
  { id: "peers", label: "Strength against peers", weight: 15, half: "record", asks: "Does it do better than its competitors?" },
  { id: "fundamentals", label: "Fundamentals", weight: 15, half: "record", asks: "How strong are the figures so far?" },
];

export interface AgentQuestion {
  id: string;
  segment: SegmentId;
  label: string;
  text: string;
}

/** Answered by the agents from the web. Every one is phrased so that yes is good for the shareholder. */
export const AGENT_QUESTIONS: AgentQuestion[] = [
  { id: "latest_results", segment: "news", label: "Latest results", text: "Were the most recent quarterly results, and what management said with them, good news compared with a year earlier and with expectations?" },
  { id: "news_flow", segment: "news", label: "Recent news", text: "Taken together, has the company's own news over the last 90 days been good for shareholders?" },
  { id: "current_driver", segment: "news", label: "What drives it now", text: "Is something specific under way now (a contract, launch, price rise, approval, deal, capacity coming on line) that should lift profit in the next year?" },
  { id: "clean_record", segment: "news", label: "Disputes and conduct", text: "Is the company free of serious current trouble with regulators, courts, auditors, lenders or its own management?" },

  { id: "order_book", segment: "future", label: "Order book or pipeline", text: "Is the pipeline of future revenue growing? Use whichever fits the business: order book and order wins, deal wins, loan and deposit growth, pre-sales, new stores, new products. Give its size, and against annual sales if stated." },
  { id: "expansion", segment: "future", label: "Expansion", text: "Is the company adding capacity, markets or acquisitions that are funded and on schedule?" },
  { id: "vision", segment: "future", label: "Long-term vision", text: "Does the company have a concrete long-term plan aimed at something customers will need more of in five years?" },
  { id: "guidance", segment: "future", label: "Targets and delivery", text: "Has management given clear targets for the coming year or more, and has it met its past ones?" },

  { id: "world", segment: "macro", label: "World", text: "Do current world conditions that matter to this company (trade and tariffs, conflicts, commodity prices, the dollar, demand abroad) help it?" },
  { id: "india", segment: "macro", label: "India", text: "Do current conditions in India that matter to this company (growth, inflation, interest rates, spending, the rupee, monsoon) help it?" },
  { id: "policy", segment: "macro", label: "Government policy", text: "Do current government policy, regulation, taxes and public spending help this company?" },

  { id: "demand", segment: "industry", label: "Demand", text: "Is demand in the company's industry growing now?" },
  { id: "competition", segment: "industry", label: "Competition", text: "Is competition in the industry manageable, with prices and margins holding up?" },
  { id: "industry_future", segment: "industry", label: "Next three to five years", text: "Is the industry expected to grow well over the next three to five years, without being displaced by new technology?" },
];

export const NOW_SEGMENTS = SEGMENTS.filter((s) => s.half === "now").map((s) => s.id);
