import assert from "node:assert/strict";
import test from "node:test";
import { workedOut } from "../company-metrics";
import { getPeerColumn } from "../peer-columns";
import type { Explored } from "./explore";
import { CHOICES, flagsOf, MOST_BLOCKS, readMix, STYLES, styleOf, towers, valueKeys, writeMix } from "./value";

const make = (symbol: string, more: object = {}) => ({ symbol, name: symbol, sector: "Industrials", industry: "Steel", netIncome: 1, ...more }) as unknown as Explored;
const bank = (symbol: string, more: object = {}) => make(symbol, { sector: "Financial Services", industry: "Banks - Regional", ...more });
const names = (list: { company: Explored }[]) => list.map((t) => t.company.symbol);
const near = (a: number | undefined, b: number) => assert.ok(Math.abs(a! - b) < 1e-6, `${a} is not ${b}`);

test("every style and every choice reads metrics we have, and fits a tower", () => {
  for (const key of [...STYLES.flatMap((s) => valueKeys(s.blocks)), ...CHOICES.flatMap((c) => c.keys)]) assert.ok(getPeerColumn(key), key);
  for (const s of STYLES) assert.ok(s.blocks.length <= MOST_BLOCKS && s.blocks.every((b) => b.weight >= 1 && b.weight <= 3), s.id);
  assert.equal(new Set(STYLES.map((s) => s.id)).size, STYLES.length);
});

test("the cheaper one is taller, and its weight decides how much that counts", () => {
  const cheap = make("CHEAP", { peRatio: 8, roe: 0.05 });
  const good = make("GOOD", { peRatio: 30, roe: 0.3 });
  assert.deepEqual(names(towers([good, cheap], [{ key: "peRatio", weight: 3 }, { key: "roe", weight: 1 }])), ["CHEAP", "GOOD"]);
  assert.deepEqual(names(towers([good, cheap], [{ key: "peRatio", weight: 1 }, { key: "roe", weight: 3 }])), ["GOOD", "CHEAP"]);
  const [first] = towers([good, cheap], [{ key: "peRatio", weight: 3 }, { key: "roe", weight: 0 }]);
  near(first.total, 100);
  assert.equal(first.parts.length, 1);
});

test("whoever meets a limit stands above whoever does not, and a full tower is 100", () => {
  const list = towers([10, 14, 16, 40].map((pe) => make(`P${pe}`, { peRatio: pe })), [{ key: "peRatio", weight: 2, wants: { under: 15 } }]);
  assert.deepEqual(list.map((t) => t.parts[0].meets), [true, true, false, false]);
  assert.ok(list[1].total > 50 && list[2].total < 50);
  near(list[0].total, 100);
  assert.equal(list[0].parts[0].wants, "under 15.00");
});

test("a loss is not a low P/E, and is not a missing figure either", () => {
  const [a, b] = towers([make("LOSS", { netIncome: -5, peRatio: -3 }), make("DEAR", { peRatio: 90 })], [{ key: "peRatio", weight: 1, wants: { under: 15 } }]);
  assert.deepEqual([a.company.symbol, b.company.symbol, b.total, b.parts[0].value, b.missing], ["DEAR", "LOSS", 0, null, []]);
  assert.equal(towers([make("SHRINKS", { epsGrowth3y: -0.1 })], [{ key: "pegReal", weight: 1 }])[0].total, 0);
});

test("no tower is built on too little, and what is missing is said", () => {
  const blocks = [{ key: "peRatio", weight: 3 }, { key: "roe", weight: 1 }];
  assert.equal(towers([make("A", { roe: 0.2 })], blocks).length, 0);
  assert.deepEqual(towers([make("A", { peRatio: 10 })], blocks)[0].missing, ["roe"]);
});

test("a lender is asked its own questions, and never about debt", () => {
  const b = bank("BANK", { debtToEquity: 900, lowestRoe4y: 0.16, loanGrowth1y: 0.12, lowestSalesGrowth3y: 0.3 });
  const [t] = towers([b, bank("OTHER", { lowestRoe4y: 0.1, loanGrowth1y: 0.2 })], styleOf("mukherjea").blocks).filter((x) => x.company === b);
  assert.deepEqual(t.parts.map((p) => [p.key, p.meets]), [["lowestRoe4y", true], ["loanGrowth1y", false]]);
  assert.deepEqual(flagsOf(b), []);
  assert.ok(flagsOf(make("X", { debtToEquity: 200 })).length === 1);
  assert.equal(towers([b], styleOf("greenblatt").blocks, styleOf("greenblatt")).length, 0);
});

test("limits set against the others: the cheapest fifth, and so many times the middle", () => {
  const ten = Array.from({ length: 10 }, (_, i) => make(`C${i}`, { peRatio: 10 + i * 2 }));
  const meet = (wants: { best: number } | { times: number }) => names(towers(ten, [{ key: "peRatio", weight: 1, wants }]).filter((t) => t.parts[0].meets));
  assert.deepEqual(meet({ best: 0.2 }), ["C0", "C1"]);
  assert.deepEqual(meet({ times: 0.6 }), ["C0", "C1"].filter((_, i) => 10 + i * 2 < 12));
});

test("a mix goes into the link and back, and nonsense gives the style itself", () => {
  const style = styleOf("graham");
  const mine = [{ key: "peAverage3y", weight: 0, wants: style.blocks[0].wants }, { key: "roce", weight: 3, wants: undefined }];
  assert.deepEqual(readMix(writeMix(mine), style), mine);
  for (const bad of [null, "", "price:2", "roe:9", "roe:0", "__proto__:1"]) assert.equal(readMix(bad, style), style.blocks);
  assert.equal(styleOf("nobody").id, "balanced");
});

test("the two metrics made for this: growth for the price, and what the business is worth", () => {
  const base = { symbol: "A", name: "A", sector: "Industrials", industry: "Steel", price: 100, peRatio: 10, marketCap: 1000 };
  near(workedOut({ ...base, epsGrowth3y: 0.18, dividendYield: 0.02 }).growthForPrice, 2);
  near(workedOut({ ...base, epsGrowth3y: 0.18 }).growthForPrice, 1.8);
  assert.equal(workedOut({ ...base, epsGrowth3y: -0.1, dividendYield: 0.02 }).growthForPrice, undefined);
  // ₹5 of steady cash growing 6% for ever, wanted return 13%: 5 × 1.06 / 0.07.
  const steady = { ...base, fcf3y: 50, positiveFcfYears: 4 };
  near(workedOut({ ...steady, salesGrowth3y: 0.06, epsGrowth3y: 0.06 }).worthGap, (0.05 * 1.06) / 0.07 - 1);
  assert.ok(workedOut({ ...steady, salesGrowth3y: 0.15, epsGrowth3y: 0.2 }).worthGap! > workedOut({ ...steady, salesGrowth3y: 0.05, epsGrowth3y: 0.2 }).worthGap!);
  assert.equal(workedOut({ ...steady, positiveFcfYears: 2 }).worthGap, undefined);
  near(workedOut({ ...base, sector: "Financial Services", industry: "Banks - Regional", bookValue: 50, roe: 0.13 }).worthGap, -0.5);
});
