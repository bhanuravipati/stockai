import { test } from "node:test";
import assert from "node:assert/strict";
import { newsWithNameFallback, type NewsDeps } from "./company-news";

const article = (title: string) => ({ title, link: `https://news.example.com/${title}`, source: "Mint", publishedAt: "2026-12-01T00:00:00.000Z" });

function deps(over: Partial<NewsDeps> = {}) {
  const calls: string[] = [];
  const d: NewsDeps = {
    getCompanyNews: async () => (calls.push("ticker"), []),
    searchNews: async (q) => (calls.push(`search:${q}`), [article("by name")]),
    getCompanyInfo: async () => (calls.push("info"), { name: "Tata Consultancy Services Limited" }),
    ...over,
  };
  return { d, calls };
}

test("ticker news is used when Yahoo has some", async () => {
  const { d, calls } = deps({ getCompanyNews: async () => [article("by ticker")] });
  const out = await newsWithNameFallback(d, { symbol: "TCS", exchange: "NSE", name: "Tata Consultancy Services Ltd", limit: 5 });
  assert.deepEqual(out.map((a) => a.title), ["by ticker"]);
  assert.deepEqual(calls, []);
});

test("no ticker news: search by the stored name, without Limited/Ltd", async () => {
  const { d, calls } = deps();
  const out = await newsWithNameFallback(d, { symbol: "TCS", exchange: "NSE", name: "Tata Consultancy Services Ltd.", limit: 5 });
  assert.deepEqual(out.map((a) => a.title), ["by name"]);
  assert.deepEqual(calls, ["ticker", "search:Tata Consultancy Services"]);
});

test("no stored name: Yahoo's company name is used", async () => {
  const { d, calls } = deps();
  await newsWithNameFallback(d, { symbol: "TCS", exchange: "NSE", limit: 5 });
  assert.deepEqual(calls, ["ticker", "info", "search:Tata Consultancy Services"]);
});

test("no name anywhere: empty, never a search on the bare symbol", async () => {
  const { d, calls } = deps();
  d.getCompanyInfo = async () => (calls.push("info"), null);
  const out = await newsWithNameFallback(d, { symbol: "TCS", exchange: "NSE", limit: 5 });
  assert.deepEqual(out, []);
  assert.deepEqual(calls, ["ticker", "info"]);
});
