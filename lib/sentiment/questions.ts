import type { Pack, PackId, PillarId, Question } from "./types";

export const PILLARS: { id: PillarId; label: string; weight: number }[] = [
  { id: "macro", label: "Macro and policy", weight: 15 },
  { id: "edge", label: "Competitive edge", weight: 25 },
  { id: "execution", label: "Plans, management and market interest", weight: 25 },
  { id: "reality", label: "Financial health", weight: 15 },
  { id: "valuation", label: "Valuation", weight: 20 },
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
    ["revenue_growth", "Is revenue growing?"],
    ["profit_growth", "Is profit growing?"],
    ["cash_conversion", "Does the business turn its earnings into spare cash?"],
    ["debt_level", "Is debt at a safe level?"],
    ["price_trend", "Is the share price trending up?"],
    ["analyst_view", "What do analysts recommend?"],
  ],
  // How famous investors' rules of thumb see the price. The first seven are worked out from figures.
  valuation: [
    ["valuation", "Is the share price reasonable compared with peers?"],
    ["graham_value", "Is the price below what Graham's formula says the shares are worth?"],
    ["lynch_value", "Is the price low for its growth and dividend, as Peter Lynch measured it?"],
    ["buffett_quality", "Is it a business Buffett would like: a high return on equity with little debt?"],
    ["owner_yield", "Does the price give a cash return above government bonds?"],
    ["growth_upside", "Is the price below what analysts expect it to be worth?"],
    ["own_history", "Is the price low compared with its own usual P/E?"],
    ["premium_justified", "Does its edge justify paying more than these value rules suggest?"],
    ["margin_of_safety", "Is there a margin of safety if growth disappoints?"],
  ],
};

export const QUESTIONS: Question[] = PILLARS.flatMap((p) =>
  BY_PILLAR[p.id].map(([id, text]) => ({ id, pillar: p.id, text }))
);

/** Raise when the core list or a pack changes, so saved question plans are rebuilt. */
export const QUESTIONS_VERSION = 3;

const pack = (rows: [string, PillarId, string][], switchesOff: string[] = []): Pack => ({
  adds: rows.map(([id, pillar, text]) => ({ id, pillar, text })),
  switchesOff,
});

export const PACKS: Record<PackId, Pack> = {
  lender: pack(
    [
      ["margin_trend", "reality", "Is the lending margin (NIM) holding up or improving?"],
      ["loan_deposit_growth", "reality", "Are loans and deposits growing steadily?"],
      ["bad_loans", "reality", "Are bad loans low and falling?"],
      ["capital_adequacy", "reality", "Is capital comfortably above the regulatory minimum?"],
      ["pb_value", "valuation", "Is the price-to-book fair for its return on equity?"],
    ],
    ["revenue_growth", "cash_conversion", "debt_level", "owner_yield"]
  ),
  it_services: pack([
    ["deal_wins", "execution", "Are large deal wins strong and rising?"],
    ["headcount_attrition", "execution", "Are hiring and staff turnover at healthy levels?"],
    ["ai_effect", "edge", "Does AI help more than hurt its existing revenue?"],
  ]),
  pharma: pack([
    ["regulator_findings", "execution", "Is it clear of serious findings by drug regulators such as the USFDA?"],
    ["product_pipeline", "edge", "Is the pipeline of new products strong?"],
  ]),
  government: pack([
    ["policy_control", "macro", "Is it free of government price or policy control that hurts shareholders?"],
    ["dividend_stake_sale", "execution", "Do dividend and stake-sale plans favour shareholders?"],
  ]),
};

/** Questions answered from Yahoo figures by code; the AI never answers these. */
export const BY_CODE = new Set([
  ...BY_PILLAR.reality.map(([id]) => id),
  "valuation",
  "graham_value",
  "lynch_value",
  "buffett_quality",
  "owner_yield",
  "growth_upside",
  "own_history",
  "pb_value",
]);

