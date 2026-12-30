import assert from "node:assert/strict";
import test from "node:test";
import type { Flow } from "../money-flow";
import { FAMILIES } from "../screener/families";
import { coinsOf, fits, said, swing, tradesIn, usualOf } from "./follow";
import { allPlaybooks, playbook, playbookOf, specialIndustries, stopsFor, wordFor } from "./playbooks";

const flow = (more: Partial<Flow> = {}): Flow => ({ year: 26, earned: 100, running: 60, wear: 10, interest: 10, tax: 5, kept: 15, badLoans: null, other: 0, bank: false, ...more });
const power = playbook("green")!;

test("every industry has a playbook, with a stop that matters on its own path", () => {
  const known = new Set(FAMILIES.flatMap((f) => f.industries));
  for (const f of FAMILIES) for (const i of f.industries) assert.ok(playbookOf(i)?.why, i);
  for (const i of specialIndustries()) assert.ok(known.has(i), i);
  for (const p of allPlaybooks()) {
    assert.ok(stopsFor(p).includes(p.look), p.key);
    for (const text of [p.why, p.value, p.from, ...stopsFor(p).map((s) => wordFor(p, s))]) assert.ok(text && !/\d%|₹/.test(text), `${p.key}: no unsourced number`);
  }
  assert.deepEqual([playbookOf("Solar"), playbookOf("Utilities - Renewable"), playbookOf("Insurance Brokers"), playbookOf("Nonsense")].map((p) => p?.key), ["solar", "green", "markets", undefined]);
});

test("coins are whole, add up to 100, and show a loss on top", () => {
  const total = (f: Flow) => Object.values(coinsOf(f, power)).reduce((a, b) => a + b, 0);
  assert.equal(total(flow({ running: 60.4, wear: 9.9, tax: 4.7, kept: 15 })), 100);
  const loss = flow({ running: 92, kept: -12, tax: 0, wear: 10, interest: 10 });
  assert.deepEqual([total(loss), coinsOf(loss, power).kept], [112, 0]);
});

test("it says what sets a company apart, against the usual one", () => {
  const usual = usualOf([1, 2, 3, 4, 5].map(() => flow()), power);
  assert.equal(usualOf([flow()], power).kept, undefined);
  assert.equal(said(flow({ interest: 48, running: 9, wear: 27, kept: 16, tax: 0 }), usual, power, "A"), "A keeps ₹16 of every ₹100; the usual company here keeps ₹15. The biggest difference is “Upkeep and staff”: ₹51 less than usual.");
  assert.match(said(flow({ kept: -11, running: 86 }), usual, power, "B"), /^B spent ₹111 for every ₹100 that came in, a loss of ₹11; .*“Upkeep and staff”: ₹26 more/);
  assert.match(said(flow({ other: 57 }), usual, power, "C"), /₹57 of its ₹100 did not come from its own trade/);
});

test("a lender whose interest is hidden is not set beside the others", () => {
  assert.equal(fits(flow(), playbook("lenders")!), false);
  const c = (symbol: string, industry: string) => ({ symbol, name: symbol, industry });
  assert.deepEqual(tradesIn([c("A", "Solar"), c("B", "Solar"), c("C", "Credit Services"), c("D", "Steel"), c("E", "Steel")], { A: [flow()], B: [flow()], C: [flow()], D: [flow()] }).map((t) => [t.book.key, t.count]), [["solar", 2], ["metals", 1]]);
  assert.deepEqual([swing([flow(), flow()]), swing([flow({ kept: 2, year: 24 }), flow({ kept: 9, year: 25 }), flow({ kept: 5 })])?.best.year], [null, 25]);
});
