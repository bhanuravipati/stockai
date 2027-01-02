import assert from "node:assert/strict";
import test from "node:test";
import { getPeerColumn } from "../peer-columns";
import type { PeerMetrics } from "../yfinance";
import { readBoard } from "./board";
import { keysOf } from "./city";
import { boardOf, choiceQuery, EVERYONE, FAMILIES, industriesIn, leadOf, linesOf, nameOf, readChoice, SHARED, sidesOf, watchOf, withCondition, withFamily, withIndustry, writeChoice } from "./families";
import { familyFigures } from "./family-figures";
import { compileScreen } from "./index";

test("an industry belongs to one family only", () => {
  const all = FAMILIES.flatMap((f) => f.industries);
  assert.equal(new Set(all).size, all.length);
  assert.equal(new Set(FAMILIES.map((f) => f.key)).size, FAMILIES.length);
});

test("everything a family names exists, and its ready screens run", () => {
  for (const f of FAMILIES) {
    for (const key of [...f.watch, ...f.map, f.tall ?? "revenue", ...linesOf(f), ...sidesOf(f).map((s) => s.key), ...keysOf(f.ideas)]) assert.ok(getPeerColumn(key), `${f.key}: ${key}`);
    assert.equal(f.watch.length, 5, f.key);
    assert.equal(sidesOf(f).length, 6);
    assert.equal(new Set(f.ideas.map((i) => i.id)).size, f.ideas.length);
    for (const i of f.ideas) assert.ok(compileScreen(i.query).ok, `${f.key}: ${i.query}`);
    assert.equal(readBoard(boardOf(f))!.length, 8, f.key);
    if (f.money) for (const key of [...f.watch, ...f.map, ...keysOf(f.ideas)]) assert.ok(!["roce", "operatingMargin", "interestCover", "debtToEquity"].includes(key), `${f.key} has no ${key}`);
  }
});

test("the choice survives the address, and what is not known is left out", () => {
  const choice = readChoice("metals,nonsense,banks,metals", "Steel|Copper|Lodging");
  assert.deepEqual([choice.families.map((f) => f.key), choice.only], [["metals", "banks"], ["Steel", "Copper"]]);
  assert.deepEqual(writeChoice(choice), { in: "metals,banks", only: "Steel|Copper" });
  assert.equal(choiceQuery(choice), "&in=metals%2Cbanks&only=Steel%7CCopper");
  assert.deepEqual([...industriesIn(choice)!], ["Steel", "Copper", "Banks - Regional", "Banks - Diversified"]);
  assert.equal(nameOf(choice), "Steel, Copper and Banks");
  assert.deepEqual([industriesIn(readChoice(null, "Steel")), choiceQuery(readChoice(null, null))], [null, ""]);
});

test("a click chooses, adds, narrows and lets go", () => {
  const nobody = readChoice(null, null);
  const of = (key: string) => FAMILIES.find((f) => f.key === key)!;
  const metals = withFamily(nobody, of("metals"), false);
  assert.deepEqual(writeChoice(metals), { in: "metals", only: null });
  assert.deepEqual(writeChoice(withFamily(metals, of("banks"), false)), { in: "banks", only: null });
  assert.deepEqual(writeChoice(withFamily(metals, of("banks"), true)), { in: "metals,banks", only: null });
  assert.deepEqual(writeChoice(withFamily(metals, of("metals"), false)), { in: null, only: null });
  // An industry found by search brings its family along, and a second click widens to all of it.
  const steel = withIndustry(nobody, "Steel", false);
  assert.deepEqual(writeChoice(steel), { in: "metals", only: "Steel" });
  assert.deepEqual(writeChoice(withIndustry(steel, "Steel", false)), { in: "metals", only: null });
  assert.deepEqual(writeChoice(withIndustry(readChoice("banks", null), "Steel", true)), { in: "banks,metals", only: "Steel" });
  assert.deepEqual(writeChoice(withFamily(steel, of("banks"), false)), { in: "banks", only: null });
  assert.equal(withIndustry(steel, "No such industry", false), steel);
});

test("the page is laid out by one family, or by several judged alike", () => {
  const lead = (keys: string) => leadOf(readChoice(keys, null))?.key ?? null;
  assert.deepEqual([lead("it"), lead("banks,lenders"), lead("banks,it"), lead("")], ["it", "banks", null, null]);
  assert.equal(watchOf(readChoice("banks,it", null)), SHARED);
});

test("a condition is added to the whole screen", () => {
  assert.equal(withCondition("", "ROE > 5"), "ROE > 5");
  assert.equal(withCondition(EVERYONE, "ROE > 5"), "ROE > 5");
  assert.equal(withCondition("ROA > 1", "ROE > 5"), "ROA > 1 AND ROE > 5");
  assert.equal(withCondition("ROA > 1 or ROE > 9", "ROE > 5"), "(ROA > 1 or ROE > 9) AND ROE > 5");
  assert.ok(compileScreen(EVERYONE).ok);
});

test("a family's middle company, and what nobody in it has", () => {
  const row = (symbol: string, industry: string, more: object) => ({ symbol, industry, ...more }) as unknown as PeerMetrics;
  const { all, families } = familyFigures([row("A", "Banks - Regional", { roe: 0.1 }), row("B", "Banks - Regional", { roe: 0.3 }), row("C", "Banks - Regional", { roe: 0.2 }), row("D", "Steel", { roe: 0.5, roce: 0.4 })]);
  assert.deepEqual([families.banks.count, families.banks.industries, families.banks.middle.roe], [3, { "Banks - Regional": 3 }, 20]);
  assert.ok(families.banks.silent.includes("roce") && !families.metals.silent.includes("roce") && !families.banks.silent.includes("roe"));
  assert.deepEqual([all.count, families.power.count, families.power.middle], [4, 0, {}]);
});
