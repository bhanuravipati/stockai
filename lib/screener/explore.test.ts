import assert from "node:assert/strict";
import { test } from "node:test";
import { compileScreen } from "./evaluator";
import { conditionsOf, funnel, pack, readPicked, unpack, withValue, writePicked } from "./explore";
import { metricsOf, readBoard, STARTER, writeBoard } from "./board";
import { bins, grouped, scaleOf, standing, treemap } from "./shapes";

const read = (query: string) => { const c = compileScreen(query); assert.ok(c.ok, query); return conditionsOf(c.plan.ast, query); };
const row = (symbol: string, roe: number, peRatio?: number) => ({ symbol, name: symbol, roe, peRatio, sector: "Energy", industry: "Coal" });

test("conditions are taken apart, and those with one metric and one number get a slider", () => {
  const query = "Sector = 'Energy' AND ROE > 15 AND 20 >= PE Ratio AND (ROA > 5 OR ROCE > -3) AND Net Income > Total Debt AND ROA > -2";
  const all = read(query.replace("PE Ratio", "P/E Ratio"));
  assert.deepEqual(all.map((c) => c.slider && [c.slider.column.key, c.slider.op, c.slider.value]), [["roe", ">", 15], ["peRatio", "<=", 20], null, null, ["roa", ">", -2]]);
  assert.equal(all[0].text, "ROE > 15");
});

test("a slider changes its own number and nothing else", () => {
  const query = "ROE > 15 AND ROA > -2 AND ROCE > 15";
  const [, roa, roce] = read(query);
  assert.equal(withValue(query, roce.slider!, 22.5), "ROE > 15 AND ROA > -2 AND ROCE > 22.5");
  assert.equal(withValue(query, roa.slider!, -7), "ROE > 15 AND ROA > -7 AND ROCE > 15");
});

test("the funnel, and who misses by one condition only", () => {
  const rows = [row("A", 0.2, 10), row("B", 0.1, 10), row("C", 0.2, 30), row("D", 0.1, 30), row("E", 0.2)];
  const conditions = read("ROE > 15 AND P/E Ratio < 20");
  assert.deepEqual(funnel(rows, conditions).map((s) => [s.left, s.onlyThis]), [[3, 1], [1, 2]]);
});

test("companies come through the wire as they were", () => {
  const rows = [row("A", 0.123456789, 10), row("E", 0.2)];
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack(rows, ["roe", "peRatio"])))), [rows[0], { symbol: "E", name: "E", roe: 0.2, sector: "Energy", industry: "Coal" }]);
});

test("what is picked survives the address, and nonsense is dropped", () => {
  const picked = { ranges: { peRatio: [5, 20] as [number, number], roce: [-3.5, 40] as [number, number] }, industries: ["Oil & Gas", "Steel"] };
  assert.deepEqual(readPicked(writePicked(picked)), picked);
  assert.deepEqual(readPicked("nope:1~2,peRatio:x~3,roe:9~1;"), { ranges: { roe: [1, 9] }, industries: [] });
});

test("the board survives the address, and an unreadable chart is left out", () => {
  const board = readBoard(STARTER)!;
  assert.equal(board.length, 8);
  assert.deepEqual([board.at(-1)!.kind, metricsOf(board.at(-1)!)], ["book", ["bookValueGrowth3y"]]);
  assert.equal(writeBoard(board), STARTER);
  assert.deepEqual(readBoard("map:8x2:peRatio,spread:5x1:roe,constructor:4x1,top:4x2:roe")!.map((c) => c.kind), ["top"]);
  assert.deepEqual(readBoard(""), []);
});

test("one extreme company does not squeeze the axis, and a wide spread gets an axis that multiplies", () => {
  const plain = scaleOf([...Array.from({ length: 100 }, (_, i) => i), 1e9]);
  assert.ok(plain.high < 100 && !plain.log && plain.place(1e9) === 1);
  const wide = scaleOf(Array.from({ length: 100 }, (_, i) => 10 ** (i / 20)));
  assert.ok(wide.log && Math.abs(wide.value(wide.place(50)) - 50) < 1e-6 && wide.ticks.length <= 6);
  assert.equal(bins([1, 2, 3, 3], scaleOf([0, 4]), 4).reduce((a, b) => a + b), 4);
  assert.ok(Number.isFinite(scaleOf([]).place(3)) && scaleOf([7, 7]).place(7) === 0.5);
});

test("a treemap fills its space, each tile by its size", () => {
  const sizes = [6, 6, 4, 3, 2, 2, 1];
  const tiles = treemap(sizes, { x: 0, y: 0, w: 60, h: 40 });
  tiles.forEach((t, i) => assert.ok(Math.abs(t.w * t.h - sizes[i] * 100) < 1e-6));
  assert.ok(tiles.every((t) => t.x >= 0 && t.y >= 0 && t.x + t.w <= 60 + 1e-6 && t.y + t.h <= 40 + 1e-6));
  assert.deepEqual(treemap([0, 0], { x: 0, y: 0, w: 5, h: 5 }).map((t) => t.w), [0, 0]);
});

test("standing among the others, and groups", () => {
  assert.deepEqual([standing(5, [1, 3, 5]), standing(1, [1, 3, 5]), standing(1, [1, 3, 5], true), standing(3, [3, 3, 3])], [1, 0, 1, 0.5]);
  assert.deepEqual(grouped([["a", 1], ["b", 5], ["a", 2]] as [string, number][], (x) => x[0], (x) => x[1]).map((g) => [g.name, g.size]), [["b", 5], ["a", 3]]);
});
