import assert from "node:assert/strict";
import { test } from "node:test";
import { between, CHALLENGER, CLAIM, CLAIMS, COLOUR, EXAMPLE_SCORE, FACTS, newBlock, place, SCENES, SEATS, TALK } from "./facts";

const all = (scene: number, t: number) => Array.from({ length: FACTS }, (_, i) => ({ ...place(scene, i, t, newBlock()) }));

test("every block stands inside the picture in every scene, at any time", () => {
  SCENES.forEach((name, scene) => {
    for (const t of [0, 3.3, 47]) for (const b of all(scene, t)) {
      assert.ok(Object.values(b).every(Number.isFinite), name);
      assert.ok(Math.abs(b.x) <= 3 && (b.y >= -4.6 && b.y <= 2.6) && Math.abs(b.z) <= 1.6, `${name}: ${b.x}, ${b.y}, ${b.z}`);
      assert.ok(b.sx >= 0 && b.sy >= 0 && b.mix >= 0 && b.mix <= 1, name);
    }
  });
});

test("the price has rising and falling candles, and most blocks are in it", () => {
  const colours = all(0, 0).map((b) => b.from);
  assert.ok(colours.filter((c) => c === COLOUR.gain).length > 150);
  assert.ok(colours.filter((c) => c === COLOUR.loss).length > 60);
});

test("a claim is lit on the page only when it is there", () => {
  CLAIMS.forEach((claim, c) => {
    const lit = all(4, c * CLAIM.all + CLAIM.done + 1).filter((b) => b.to === COLOUR.gain).length;
    assert.equal(lit > 0, claim.row !== null, claim.says);
  });
  assert.ok(CLAIMS.some((c) => c.row === null) && CLAIMS.some((c) => c.row !== null));
});

test("everyone at the table speaks, and the challenger is answered", () => {
  assert.equal(new Set(TALK.map((l) => l.who)).size, SEATS.length);
  TALK.forEach((line, i) => { if (line.who === CHALLENGER) assert.notEqual(TALK[i + 1].who, CHALLENGER); });
});

test("the ring is filled to the example score", () => {
  assert.equal(all(5, 0).filter((b) => b.from === COLOUR.gain).length, EXAMPLE_SCORE * 9);
});

test("a scene holds before and after its blocks move", () => {
  assert.deepEqual(between(0), { scene: 0, t: 0 });
  assert.equal(between(2.1).t, 0);
  assert.equal(between(2.9).t, 1);
  assert.deepEqual(between(99), { scene: SCENES.length - 2, t: 1 });
  assert.deepEqual(between(-1), { scene: 0, t: 0 });
});
