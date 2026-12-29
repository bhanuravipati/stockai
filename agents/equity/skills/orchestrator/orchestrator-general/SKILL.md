---
name: orchestrator-general
description: Plan research on any company that is not a lender, in any sector, including insurers, real-estate trusts, conglomerates and companies that fit no sector.
version: 1.0.0
tags: [planning, sectors]
---

# Planning research on any other company

## 1. Start with the universal metrics

Revenue growth, operating margin, net margin, return on equity, debt to equity, operating cash flow against net profit, P/E, EV/EBITDA. Drop those the sector reference says are misleading.

## 2. Open the one reference that fits

| Business | File |
|---|---|
| Software, IT and business-process services | `references/it-services.md` |
| Medicines, hospitals, diagnostics | `references/pharma.md` |
| Packaged goods, food, retail, durables | `references/consumer.md` |
| Vehicles and parts | `references/auto.md` |
| Oil, gas, metals, cement, chemicals | `references/energy-materials.md` |
| Telephone and data networks | `references/telecom.md` |
| Property developers and real-estate trusts | `references/real-estate-reit.md` |
| Power, roads, ports, capital goods, construction | `references/utilities-infrastructure.md` |
| Apps, marketplaces, delivery, payments | `references/internet-platform.md` |
| Life, general and health insurance | `references/insurance.md` |

Set `family` to the file's name without `.md`. Choose 8 to 12 metrics in all. `company_type` is `insurer` for insurers and `general` for everything else.

## 3. If nothing fits

Set `family` to `other`. Use the universal metrics, ask the fundamental analyst to find the measures the company itself highlights in its presentation or annual report, and use those. Do not force a company into a sector. This covers brokers, exchanges, asset managers, media, agriculture, shipping and others.

## 4. If it is several businesses

For a conglomerate, set `family` to the largest segment. Name the main segments in the questions, and take two or three metrics for each from the references. Ask which segment earns the profit and which uses the capital.

## 5. Check the choice

- A company making losses: P/E means nothing. Use revenue growth, margin trend, cash used and cash left.
- A cyclical company: one year's P/E misleads at the top or bottom of a cycle. Ask for several years.
- No documents: ask only what the statements, ratios, peers, market data and news can answer.

## Questions worth asking

- **Fundamentals:** What drives growth: price, volume or acquisitions? Is margin change lasting? Does profit turn into cash? How does valuation compare with peers of similar growth and return?
- **Macro:** Which two or three outside forces move this company's revenue and costs most?
- **Industry:** Is demand for what it sells rising or slowing, and why? Is any rule change for this industry pending? Is competition getting harder? Are similar companies seeing the same?
- **Sentiment:** What has management committed to, and for when? Was earlier guidance met? What does it avoid?
