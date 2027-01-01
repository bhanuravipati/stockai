import assert from "node:assert/strict";
import { test } from "node:test";
import { buildIndex, pickCompanies, screened, searchListings, type Listing, type MarketRow } from "./listings";

const row = (symbol: string, longName: string, cr: number, more: Partial<MarketRow> = {}): MarketRow => ({ symbol, longName, marketCap: cr * 1e7, ...more });
const symbols = (rows: MarketRow[]) => pickCompanies(rows).map((c) => c.listing.symbol);

test("the two listings of a company are one, read from the NSE", () => {
  const [only, ...rest] = pickCompanies([row("TCS.BO", "Tata Consultancy Services Limited", 901), row("TCS.NS", "Tata Consultancy Services Limited", 900)]);
  assert.equal(rest.length, 0);
  assert.deepEqual([only.listing.symbol, only.listing.yahooTicker, only.listing.exchange], ["TCS", "TCS.NS", "NSE"]);
});

test("after a bonus the exchange with the new share count is read, under the NSE symbol", () => {
  const [lic] = pickCompanies([
    row("LICI.NS", "Life Insurance Corporation of India", 255403, { sharesOutstanding: 632.5e7 }),
    row("LICI.BO", "Life Insurance Corporation of India", 510427, { sharesOutstanding: 1265e7 }),
  ]);
  assert.deepEqual([lic.listing.yahooTicker, lic.listing.exchange, lic.listing.marketCap], ["LICI.BO", "NSE", 510427e7]);
});

test("a stale BSE price does not win", () => {
  const [sbc] = pickCompanies([row("SBC.BO", "SBC Exports Limited", 3636, { sharesOutstanding: 47.6e7 }), row("SBC.NS", "SBC Exports Limited", 2987, { sharesOutstanding: 47.6e7 })]);
  assert.equal(sbc.listing.yahooTicker, "SBC.NS");
});

test("two companies with one ticker both stay", () => {
  assert.deepEqual(symbols([row("FOCUS.BO", "Focus Business Solution Limited", 232), row("FOCUS.NS", "Focus Lighting and Fixtures Limited", 354)]), ["FOCUS", "FOCUS.BO"]);
});

test("a numbered BSE ticker joins its NSE company by name; rights, unnamed and unvalued rows are left out", () => {
  assert.deepEqual(
    symbols([row("RELIANCE.NS", "Reliance Industries Limited", 900), row("500325.BO", "Reliance Industries Ltd", 901), row("ABC-RE.NS", "ABC Rights", 5), row("X.NS", "", 5), { symbol: "Y.NS", longName: "Y" }]),
    ["RELIANCE"],
  );
});

test("everyone over Rs 500 Cr is screened, and at least the 2,000 largest", () => {
  const some = (n: number, cr: number) => Array.from({ length: n }, (_, i) => ({ listing: { symbol: `S${i}`, marketCap: cr * 1e7 } as Listing }));
  assert.equal(screened(some(2300, 500)).length, 2300);
  assert.equal(screened(some(2300, 499)).length, 2000);
  assert.equal(screened(some(12, 1)).length, 12);
});

const index = buildIndex(
  pickCompanies([
    row("TCS.NS", "Tata Consultancy Services Limited", 900), row("TATASTEEL.NS", "Tata Steel Limited", 200), row("TATAINVEST.NS", "Tata Investment Corporation Limited", 50),
    row("ETERNAL.NS", "Eternal Limited", 380, { prevName: "Zomato Limited" }), row("LT.NS", "Larsen & Toubro Limited", 500), row("LTF.NS", "L&T Finance Limited", 60),
    row("M&M.NS", "Mahindra & Mahindra Limited", 450), row("RELIANCE.NS", "Reliance Industries Limited", 1900), row("RPOWER.NS", "Reliance Power Limited", 20),
  ]).map((c) => c.listing),
);
const found = (q: string) => searchListings(index, q).map((l) => l.symbol);

test("search finds a group by name, largest first", () => assert.deepEqual(found("tata"), ["TCS", "TATASTEEL", "TATAINVEST"]));
test("search finds a renamed company by its old name", () => assert.deepEqual(found("zomato"), ["ETERNAL"]));
test("an exact symbol comes first, whatever its size", () => {
  assert.equal(found("lt")[0], "LT");
  assert.equal(found("rpower")[0], "RPOWER");
  assert.equal(found("TCS.NS")[0], "TCS");
});
test("punctuation and word order do not matter", () => {
  assert.equal(found("m&m")[0], "M&M");
  assert.equal(found("larsen toubro")[0], "LT");
  assert.deepEqual(found("l&t"), ["LT", "LTF"]);
  assert.equal(found("steel tata")[0], "TATASTEEL");
});
test("a misspelling still finds the company, and nonsense finds nothing", () => {
  assert.equal(found("relianse")[0], "RELIANCE");
  assert.deepEqual(found("qqqqzzzz"), []);
  assert.deepEqual(found("  &  "), []);
});
