import assert from "node:assert/strict";
import test from "node:test";
import { getPeerColumn } from "@/lib/peer-columns";
import { cornerText } from "./corners";
import { scaleOf } from "./shapes";
import { around, between, CLOSEST, edgeValue, findByName, HOME, isHome, isWidest, longAxis, middleOf, moved, reachOf, shownAt, ticksIn, zoomed, type Span } from "./zoom";

const near = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) <= by * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const plain = [...Array.from({ length: 200 }, (_, i) => 5 + i / 4), -400, 900, 5000];
const wide = [...Array.from({ length: 200 }, (_, i) => 1.05 ** i), -30, 0, 9e6];
const axes = [plain, wide].map((values) => ({ values, axis: longAxis(scaleOf(values), values) }));
const width = ([a, b]: Span) => b - a;

test("a place and its value are each other's way back, also beyond the ends", () => {
  assert.deepEqual(axes.map((a) => a.axis.log), [false, true]);
  for (const { axis, values } of axes) {
    for (const v of values) near(axis.value(axis.place(v)), v, 1e-6);
    const places = [...values].sort((a, b) => a - b).map(axis.place);
    assert.ok(places.every((p, i) => !i || p >= places[i - 1]), "a larger value never stands lower");
  }
});

test("on the first view every company stands where it always did", () => {
  for (const { values, axis } of axes) for (const v of values) near(shownAt(axis, axis.place(v), HOME.x), scaleOf(values).place(v));
});

test("the widest view holds zero and everybody, each at its own figure", () => {
  for (const { values, axis } of axes) {
    for (const v of [0, ...values]) {
      const p = axis.place(v);
      assert.ok(p > axis.full[0] && p < axis.full[1]);
      near(shownAt(axis, p, axis.full), p);
    }
    const ticks = ticksIn(axis, axis.full, 8);
    assert.ok(ticks.includes(0), `${ticks}`);
    assert.ok(ticks.at(-1)! > axis.high, `${ticks}`);
  }
  // Zero belongs to the axis though nobody is near it.
  const prices = Array.from({ length: 50 }, (_, i) => 500 + i);
  const axis = longAxis(scaleOf(prices), prices);
  assert.equal(ticksIn(axis, axis.full, 8)[0], 0);
});

test("zooming out passes the first view, and both sides reach their widest together", () => {
  const [x, y] = [axes[0].axis, axes[1].axis];
  const reach = reachOf(x, y);
  let view = { x: [0.3, 0.5] as Span, y: [0.6, 0.8] as Span };
  const out = (by: number) => { view = { x: zoomed(x, view.x, by, 0.9, reach), y: zoomed(y, view.y, by, 0.2, reach) }; };
  out(0.2);
  assert.ok(isHome(view), JSON.stringify(view));
  for (let i = 0; i < 200 && !isWidest(view, x, y); i++) {
    out(0.9);
    const part = (axis: typeof x, span: Span) => Math.log(width(span)) / Math.log(width(axis.full));
    near(part(x, view.x), part(y, view.y), 1e-3);
  }
  assert.ok(isWidest(view, x, y));
  // And back in: neither side is close while the other is still far out.
  while (width(view.x) > 1.01) out(1.1);
  assert.ok(width(view.y) < 1.2 && width(view.y) > 0.8);
});

test("what is under the pointer stays there", () => {
  const { axis } = axes[0];
  for (const at of [0.2, 0.5, 0.8]) for (const [by, span] of [[2, [0.2, 0.7]], [0.7, [0, 1]]] as [number, Span][]) {
    const next = zoomed(axis, span, by, at);
    near(next[0] + at * width(next), span[0] + at * width(span));
  }
});

test("zoom and moves stay on the map", () => {
  for (const { axis } of axes) {
    near(width(zoomed(axis, [0.4, 0.5], 1e6)), CLOSEST);
    zoomed(axis, [0.4, 0.5], 1e-9).forEach((p, i) => near(p, axis.full[i]));
    for (const by of [-1e6, 1e6]) { const [a, b] = moved(axis, [0.4, 0.6], by); assert.ok(a >= axis.full[0] - 1e-9 && b <= axis.full[1] + 1e-9); near(b - a, 0.2); }
  }
});

test("on the way from one view to another, both ends are met", () => {
  const [from, to] = [HOME, { x: axes[0].axis.full, y: [0.2, 0.3] as Span }];
  for (const [t, view] of [[0, from], [1, to]] as const) { const got = between(from, to, t); got.x.forEach((p, i) => near(p, view.x[i])); got.y.forEach((p, i) => near(p, view.y[i])); }
  near(width(between(from, to, 0.5).x), Math.sqrt(width(to.x)));
});

test("a window around picks holds them all", () => {
  const { axis } = axes[0];
  for (const places of [[0.3, 0.42, 0.5], [0.5], [0.2, axis.place(5000)]]) {
    const [a, b] = around(axis, places);
    for (const p of places) { const s = shownAt(axis, p, [a, b]); assert.ok(s > a && s < b); }
  }
  assert.deepEqual(around(axis, []), [0, 1]);
});

test("a box takes the figures it covers", () => {
  for (const { axis } of axes) {
    assert.equal(edgeValue(axis, HOME.x, 0, "low"), -1e15);
    assert.equal(edgeValue(axis, HOME.x, 1, "high"), 1e15);
    assert.equal(edgeValue(axis, axis.full, axis.full[1], "high"), 1e15);
    near(edgeValue(axis, HOME.x, 0.5, "low"), axis.value(0.5));
    // Anywhere else an edge is a figure like any other, and agrees with where companies are drawn.
    for (const span of [[0.75, 1.05], [0.3, 1.1], [-0.04, 1.04]] as Span[]) for (const raw of [0.9, 1.1]) near(edgeValue(axis, span, shownAt(axis, raw, span), "high"), axis.value(raw), 1e-5);
  }
});

test("closer means finer figures, all of them in view and apart", () => {
  for (const { axis } of axes) for (const span of [HOME.x, [0.4, 0.6], [0.5, 0.5 + CLOSEST], [0.9, 1.25], [-0.3, 0.1], axis.full] as Span[]) {
    const ticks = ticksIn(axis, span, 7);
    assert.ok(ticks.length >= 2 && ticks.length <= 12, `${span}: ${ticks}`);
    const places = ticks.map(axis.place);
    places.forEach((p, i) => { assert.ok(p >= span[0] - 1e-6 && p <= span[1] + 1e-6, `${ticks[i]}`); assert.ok(!i || p - places[i - 1] > width(span) * 0.05); });
  }
});

test("figures on an even axis stay evenly stepped", () => {
  const values = Array.from({ length: 101 }, (_, i) => i / 2);
  const ticks = ticksIn(longAxis(scaleOf(values), values), [0.03, 0.8]);
  const steps = ticks.slice(1).map((t, i) => t - ticks[i]);
  assert.ok(ticks.length >= 3 && steps.every((s) => Math.abs(s - steps[0]) < 1e-9), `${ticks}`);
});

test("the middle company, and finding one by name", () => {
  assert.equal(middleOf([5, 1, 3]), 3);
  assert.equal(middleOf([4, 1, 2, 3]), 2.5);
  assert.equal(middleOf([]), null);
  const list = [{ symbol: "AAB", name: "Great Bee Works" }, { symbol: "BEE", name: "Some Company" }, { symbol: "XYZ", name: "Beeline" }, { symbol: "ZZZ", name: "Other" }];
  assert.deepEqual(findByName(list, " bee ").map((c) => c.symbol), ["BEE", "XYZ", "AAB"]);
  assert.deepEqual(findByName(list, " "), []);
});

test("corners speak plainly, and name the metrics when both are of one kind", () => {
  const of = (key: string) => getPeerColumn(key)!;
  assert.equal(cornerText(of("peRatio"), of("roce"), false, true), "Cheaper, earns more");
  assert.equal(cornerText(of("debtToEquity"), of("salesGrowth3y"), true, false), "More debt, grows slower");
  assert.equal(cornerText(of("peRatio"), of("priceToBook"), false, true), "Lower P/E Ratio, higher P/B Ratio");
  assert.equal(cornerText(of("inventoryDays"), of("roce"), true, true), `Higher ${of("inventoryDays").label}, earns more`);
});
