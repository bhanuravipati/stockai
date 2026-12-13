import type { PillarId, Question } from "./types";

export const PILLARS: { id: PillarId; label: string; weight: number }[] = [
  { id: "macro", label: "Macro and policy", weight: 20 },
  { id: "edge", label: "Competitive edge", weight: 30 },
  { id: "execution", label: "Plans, management and market interest", weight: 30 },
  { id: "reality", label: "Valuation and financials", weight: 20 },
];

// Every question is phrased so that +2 is good for the shareholder.
const BY_PILLAR: Record<PillarId, [string, string][]> = {
  macro: [
    ["policy_support", "Does government policy support this company's industry?"],
    ["political_signals", "Are political leaders signalling support that reaches this company?"],
    ["regulation", "Is regulation getting friendlier for this company?"],
    ["rates_currency", "Do interest rates, inflation and the rupee work in its favour?"],
    ["global_exposure", "Do global events (trade, tariffs, war, supply chains) help more than hurt it?"],
  ],
  edge: [
    ["pain_point", "Does it solve an urgent, expensive problem for its customers?"],
    ["unique_advantage", "Does it have a real advantage that competitors lack?"],
    ["advantage_scale", "Is that advantage large, visible in market share, pricing power or margins?"],
    ["hard_to_copy", "Would the advantage take years and heavy capital to copy?"],
    ["customer_adoption", "Are customers choosing it, with growth ahead of the industry?"],
    ["competitive_threats", "Is it safe from competitors and substitutes? (+2 means low threat)"],
    ["future_products", "Does the company build products or services the world will need in the future?"],
    ["concentration_risk", "Is it free of heavy dependence on one product, customer, supplier or person? (+2 means low risk)"],
  ],
  execution: [
    ["plan_delivery", "Do reported results match the company's current plans?"],
    ["past_targets", "Did it meet the targets it set two to three years ago?"],
    ["funding_capacity", "Can it fund its next phase of plans?"],
    ["management_record", "Does the leadership have a strong, clean track record?"],
    ["promoter_behaviour", "Are promoters holding or buying, with little or no share pledge?"],
    ["institutional_flows", "Are foreign (FII) and domestic (DII) institutions raising their holdings?"],
    ["strategic_interest", "Are large companies, well-known investors or analysts showing growing interest backed by substance, not hype?"],
  ],
  reality: [
    ["valuation", "Is the share price reasonable compared with peers?"],
    ["revenue_growth", "Is revenue growing?"],
    ["profit_growth", "Is profit growing?"],
    ["cash_conversion", "Does the business turn its earnings into spare cash?"],
    ["debt_level", "Is debt at a safe level?"],
    ["price_trend", "Is the share price trending up?"],
    ["analyst_view", "What do analysts recommend?"],
  ],
};

export const QUESTIONS: Question[] = PILLARS.flatMap((p) =>
  BY_PILLAR[p.id].map(([id, text]) => ({ id, pillar: p.id, text }))
);
