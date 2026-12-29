import { test } from "node:test";
import assert from "node:assert/strict";
import { newsWithNameFallback, type NewsDeps } from "./company-news";

const article = (title: string) => ({ title, link: `https://news.example.com/${title}`, source: "Mint", publishedAt: "2026-12-01T00:00:00.000Z" });

function deps(over: Partial<NewsDeps> = {}) {
  const calls: string[] = [];
  const d: NewsDeps = {
    getCompanyNews: async () => (calls.push("ticker"), []),
    searchNews: async (q) => (calls.push(`search:${q}`), [article("Tata Consultancy Services posts results")]),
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
  assert.deepEqual(out.map((a) => a.title), ["Tata Consultancy Services posts results"]);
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

test("name-search results are kept only when the headline names the company", async () => {
  const { d } = deps({
    searchNews: async () => [
      article("HDFC Bank (HDB) Just Flashed Golden Cross Signal"),
      article("Asian Equities Traded in the US as American Depositary Receipts Rise"),
      article("hdfc bank q3 net profit rises 12%"),
      article("HDFCBANK shares slip after results"),
      article("HDFC Life names new chief executive"),
    ],
  });
  const out = await newsWithNameFallback(d, { symbol: "HDFCBANK", exchange: "NSE", name: "HDFC Bank Limited", limit: 15 });
  assert.deepEqual(out.map((a) => a.title), [
    "HDFC Bank (HDB) Just Flashed Golden Cross Signal",
    "hdfc bank q3 net profit rises 12%",
    "HDFCBANK shares slip after results",
  ]);
});

test("a symbol inside another word does not count as naming the company", async () => {
  const { d } = deps({ searchNews: async () => [article("ITCSoft wins contract"), article("TCS wins contract")] });
  const out = await newsWithNameFallback(d, { symbol: "TCS", exchange: "NSE", name: "Tata Consultancy Services Limited", limit: 15 });
  assert.deepEqual(out.map((a) => a.title), ["TCS wins contract"]);
});

test("name search asks Yahoo for enough candidates to survive the filter", async () => {
  const asked: number[] = [];
  const { d } = deps({ searchNews: async (_q, n = 0) => (asked.push(n), [article("Wipro wins deal")]) });
  await newsWithNameFallback(d, { symbol: "WIPRO", exchange: "NSE", name: "Wipro Limited", limit: 15 });
  assert.deepEqual(asked, [50]);
});

test("when Yahoo returns nothing for the larger request, the normal-size request is tried", async () => {
  const asked: number[] = [];
  const { d } = deps({
    searchNews: async (_q, n = 0) => (asked.push(n), n === 50 ? [] : [article("Infosys signs AI deal")]),
  });
  const out = await newsWithNameFallback(d, { symbol: "INFY", exchange: "NSE", name: "Infosys Limited", limit: 15 });
  assert.deepEqual(asked, [50, 15]);
  assert.deepEqual(out.map((a) => a.title), ["Infosys signs AI deal"]);
});

