import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadExchanges, saveExchanges } from "./ask-store";

const store = new Map<string, string>();
const browser = () => {
  (globalThis as Record<string, unknown>).window = {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
  };
};
afterEach(() => { delete (globalThis as Record<string, unknown>).window; store.clear(); });
const exchange = (n: number) => ({ id: String(n), question: `q${n}`, reply: { message: "no", leftOut: [], companies: [] } });

test("each run keeps its own chat, the newest thirty, until it is cleared", () => {
  browser();
  saveExchanges("a", Array.from({ length: 35 }, (_, n) => exchange(n)));
  assert.deepEqual([loadExchanges("a").length, loadExchanges("a")[0].question, loadExchanges("b").length], [30, "q5", 0]);
  saveExchanges("a", []);
  assert.equal(store.size, 0);
});

test("broken or old data starts empty instead of breaking the page", () => {
  browser();
  store.set("nebulion:ask:a", "{");
  assert.deepEqual(loadExchanges("a"), []);
  store.set("nebulion:ask:a", JSON.stringify([{ question: "old" }, exchange(1)]));
  assert.deepEqual(loadExchanges("a").map((e) => e.question), ["q1"]);
});

test("nothing happens on the server", () => assert.deepEqual(loadExchanges("a"), []));
