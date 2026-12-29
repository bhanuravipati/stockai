import assert from "node:assert/strict";
import { test } from "node:test";
import type { PeerFetchResult } from "@/lib/yfinance";
import { rankUniverse } from "./rank";

const DEFAULT_SECTOR = "Technology";
const DEFAULT_INDUSTRY = "Software";

function makeRow(
  symbol: string,
  overrides: Partial<PeerFetchResult> = {}
): PeerFetchResult {
  return {
    symbol,
    name: symbol,
    sector: DEFAULT_SECTOR,
    industry: DEFAULT_INDUSTRY,
    ...overrides,
  };
}

const near = (actual: number | null, expected: number, eps = 1e-9) => {
  assert.notEqual(actual, null, `expected ${expected}, got null`);
  assert.ok(
    Math.abs((actual as number) - expected) < eps,
    `expected ${expected}, got ${actual}`
  );
};

test("five companies in one industry with only roe score 0, 25, 50, 75, 100", () => {
  const rows = [0.1, 0.2, 0.3, 0.4, 0.5].map((roe, i) =>
    makeRow(`S${i}`, { roe })
  );
  const ranked = rankUniverse(rows);
  assert.deepEqual(
    ranked.map((r) => r.company.symbol),
    ["S0", "S1", "S2", "S3", "S4"]
  );
  const expected = [0, 25, 50, 75, 100];
  ranked.forEach((r, i) => {
    near(r.score, expected[i]);
    near(r.parts.quality, expected[i]);
    assert.equal(r.parts.growth, null);
    assert.equal(r.parts.value, null);
    assert.equal(r.parts.safety, null);
    assert.equal(r.known, 1);
    assert.equal(r.financial, false);
    assert.equal(r.usesSector, false);
  });
});

test("five equal roe values give every company a score of 50", () => {
  const rows = Array.from({ length: 5 }, (_, i) =>
    makeRow(`E${i}`, { roe: 0.2 })
  );
  const ranked = rankUniverse(rows);
  for (const r of ranked) {
    near(r.score, 50);
    near(r.parts.quality, 50);
    assert.equal(r.usesSector, false);
  }
});

test("lower debtToEquity beats higher debtToEquity (10 scores 100, 200 scores 0)", () => {
  const rows = [10, 50, 100, 150, 200].map((debtToEquity, i) =>
    makeRow(`D${i}`, { debtToEquity })
  );
  const ranked = rankUniverse(rows);
  near(ranked[0].parts.safety, 100);
  near(ranked[4].parts.safety, 0);
  near(ranked[2].parts.safety, 50);
  near(ranked[0].score, 100);
  near(ranked[4].score, 0);
});

test("negative or zero peRatio and priceToBook are treated as missing", () => {
  const rows = [
    makeRow("NEG", { peRatio: -5 }),
    makeRow("ZERO_PE", { peRatio: 0, priceToBook: 0 }),
    makeRow("V1", { peRatio: 10 }),
    makeRow("V2", { peRatio: 15 }),
    makeRow("V3", { peRatio: 20 }),
    makeRow("V4", { peRatio: 25 }),
    makeRow("V5", { peRatio: 30 }),
  ];
  const ranked = rankUniverse(rows);
  const neg = ranked.find((r) => r.company.symbol === "NEG")!;
  assert.equal(neg.parts.value, null);
  assert.equal(neg.score, null);
  assert.equal(neg.known, 0);

  const zero = ranked.find((r) => r.company.symbol === "ZERO_PE")!;
  assert.equal(zero.parts.value, null);
  assert.equal(zero.score, null);
  assert.equal(zero.known, 0);

  // V1..V5 still form a 5-company industry group (NEG and ZERO_PE excluded)
  const v1 = ranked.find((r) => r.company.symbol === "V1")!;
  const v5 = ranked.find((r) => r.company.symbol === "V5")!;
  near(v1.parts.value, 100);
  near(v5.parts.value, 0);
  assert.equal(v1.usesSector, false);
});

test("industry with 2 companies inside a sector of 6 falls back to sector and sets usesSector", () => {
  const rows = [
    makeRow("A1", { industry: "SmallInd", roe: 0.1 }),
    makeRow("A2", { industry: "SmallInd", roe: 0.6 }),
    makeRow("B1", { industry: "OtherInd", roe: 0.2 }),
    makeRow("B2", { industry: "OtherInd", roe: 0.3 }),
    makeRow("B3", { industry: "OtherInd", roe: 0.4 }),
    makeRow("B4", { industry: "OtherInd", roe: 0.5 }),
  ];
  const ranked = rankUniverse(rows);
  const a1 = ranked.find((r) => r.company.symbol === "A1")!;
  const a2 = ranked.find((r) => r.company.symbol === "A2")!;
  assert.equal(a1.usesSector, true);
  assert.equal(a2.usesSector, true);
  near(a1.parts.quality, 0);
  near(a2.parts.quality, 100);

  // B1..B4 have only 4 in OtherInd, so they also fall back to sector (6 total)
  const b1 = ranked.find((r) => r.company.symbol === "B1")!;
  assert.equal(b1.usesSector, true);
  near(b1.parts.quality, 20);
});

test("Financial Services company leaves safety null, uses roa in quality, and caps known at 6", () => {
  const baseFin = {
    sector: "Financial Services",
    industry: "Lenders",
  };
  const rows = [
    makeRow("F0", {
      ...baseFin,
      roe: 0.1,
      roa: 0.05,
      operatingMargin: 0.9,
      revenueGrowth: 0.1,
      earningsGrowth: 0.1,
      peRatio: 10,
      priceToBook: 1,
      debtToEquity: 500,
      freeCashFlow: 100,
      marketCap: 1000,
    }),
    makeRow("F1", { ...baseFin, roe: 0.2, roa: 0.01 }),
    makeRow("F2", { ...baseFin, roe: 0.3, roa: 0.02 }),
    makeRow("F3", { ...baseFin, roe: 0.4, roa: 0.03 }),
    makeRow("F4", { ...baseFin, roe: 0.5, roa: 0.04 }),
  ];
  const ranked = rankUniverse(rows);
  const f0 = ranked[0];
  assert.equal(f0.financial, true);
  assert.equal(f0.parts.safety, null);
  assert.equal(f0.known, 6);
  // roe 0.1 is lowest (0 pts), roa 0.05 is highest (100 pts) -> quality = 50
  near(f0.parts.quality, 50);
  assert.equal(f0.usesSector, false);
});

test("company with no figures has score null and known 0", () => {
  const rows = [
    makeRow("EMPTY"),
    makeRow("A", { roe: 0.1 }),
    makeRow("B", { roe: 0.2 }),
    makeRow("C", { roe: 0.3 }),
    makeRow("D", { roe: 0.4 }),
    makeRow("E", { roe: 0.5 }),
  ];
  const ranked = rankUniverse(rows);
  const empty = ranked[0];
  assert.equal(empty.score, null);
  assert.equal(empty.known, 0);
  assert.deepEqual(empty.parts, {
    quality: null,
    growth: null,
    value: null,
    safety: null,
  });
  assert.equal(empty.usesSector, false);
});

test("a missing part does not pull the score toward zero", () => {
  const rows = [0.1, 0.2, 0.3, 0.4, 0.5].map((v, i) =>
    makeRow(`P${i}`, {
      roe: v,
      operatingMargin: v,
      revenueGrowth: v,
      earningsGrowth: v,
      // value and safety completely missing
    })
  );
  const ranked = rankUniverse(rows);
  // Top row gets 100 on quality (35) and 100 on growth (25) -> weighted mean is 100, not 60
  near(ranked[4].parts.quality, 100);
  near(ranked[4].parts.growth, 100);
  assert.equal(ranked[4].parts.value, null);
  assert.equal(ranked[4].parts.safety, null);
  near(ranked[4].score, 100);
  // Middle row gets 50 on both -> 50
  near(ranked[2].score, 50);
});

test("weighted mean scales across non-null parts using 35/25/25/15 weights", () => {
  const rows = [
    makeRow("W0", { roe: 0.5, debtToEquity: 200 }), // quality 100, safety 0
    makeRow("W1", { roe: 0.1, debtToEquity: 10 }),
    makeRow("W2", { roe: 0.2, debtToEquity: 50 }),
    makeRow("W3", { roe: 0.3, debtToEquity: 100 }),
    makeRow("W4", { roe: 0.4, debtToEquity: 150 }),
  ];
  const ranked = rankUniverse(rows);
  // (100 * 35 + 0 * 15) / (35 + 15) = 70
  near(ranked[0].score, 70);
  // (0 * 35 + 100 * 15) / (35 + 15) = 30
  near(ranked[1].score, 30);
});

test("freeCashFlow / marketCap is missing when marketCap is missing or zero", () => {
  const rows = [
    makeRow("NOMC", { freeCashFlow: 100 }),
    makeRow("ZEROMC", { freeCashFlow: 100, marketCap: 0 }),
    makeRow("C1", { freeCashFlow: 10, marketCap: 100 }),
    makeRow("C2", { freeCashFlow: 20, marketCap: 100 }),
    makeRow("C3", { freeCashFlow: 30, marketCap: 100 }),
    makeRow("C4", { freeCashFlow: 40, marketCap: 100 }),
    makeRow("C5", { freeCashFlow: 50, marketCap: 100 }),
  ];
  const ranked = rankUniverse(rows);
  assert.equal(ranked[0].known, 0);
  assert.equal(ranked[0].parts.safety, null);
  assert.equal(ranked[1].known, 0);
  assert.equal(ranked[1].parts.safety, null);
  near(ranked[2].parts.safety, 0);
  near(ranked[6].parts.safety, 100);
});

test("figure with fewer than 5 in industry and no sector earns no points but still counts in known", () => {
  const rows = [
    makeRow("X1", { sector: undefined, industry: "Tiny", roe: 0.1 }),
    makeRow("X2", { sector: undefined, industry: "Tiny", roe: 0.2 }),
  ];
  const ranked = rankUniverse(rows);
  for (const r of ranked) {
    assert.equal(r.known, 1);
    assert.equal(r.score, null);
    assert.equal(r.parts.quality, null);
    assert.equal(r.usesSector, false);
  }
});

test("company with no industry compares within sector and sets usesSector", () => {
  const rows = [
    makeRow("NOIND", { industry: undefined, roe: 0.5 }),
    makeRow("S1", { industry: "IndA", roe: 0.1 }),
    makeRow("S2", { industry: "IndA", roe: 0.2 }),
    makeRow("S3", { industry: "IndA", roe: 0.3 }),
    makeRow("S4", { industry: "IndA", roe: 0.4 }),
  ];
  const ranked = rankUniverse(rows);
  const noInd = ranked[0];
  assert.equal(noInd.usesSector, true);
  near(noInd.parts.quality, 100);
});

test("negative debtToEquity means negative net worth, so it is not counted as low debt", () => {
  const rows = [-40, 10, 50, 100, 150, 200].map((debtToEquity, i) => makeRow(`N${i}`, { debtToEquity }));
  const ranked = rankUniverse(rows);
  assert.equal(ranked[0].parts.safety, null);
  assert.equal(ranked[0].known, 0);
  near(ranked[1].parts.safety, 100);
});
