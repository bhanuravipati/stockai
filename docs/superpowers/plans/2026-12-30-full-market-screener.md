# Full-market screener and search: plan

**Goal.** Screens cover every Indian company worth Rs 500 Cr or more (at least the 2,000 largest), search finds every listed company, figures refresh by themselves, and both feel instant.

**Measured first (30 Dec 2026).** Yahoo's whole Indian list: 8,682 rows, 35 pages, 4 s, prices and market value on every row; 4,835 distinct companies with a market value, 1,965 above Rs 500 Cr. Company details: 400 of 400 in 7.5 s at 25 at a time. Quarterly growth: 250 in 26 s, 98% answered.

## Decisions

- **One list call feeds everything**: search, choice of companies and prices. Only details and quarterly growth need a call per company.
- **Who is in**: market value >= Rs 500 Cr, and never fewer than the 2,000 largest.
- **One company, one row**: NSE preferred. When the two exchanges give different share counts, the larger is used: LIC's NSE count (632 Cr) is from before a bonus, its BSE count (1,265 Cr) is not. When only the prices differ, the BSE one is stale. Same ticker but another name and another value is another company; the BSE one keeps its `.BO`.
- **New table `Listing`** for search: symbol, ticker, name, previous name, exchange, sector, market value. `Company` stays as it is: a row is made when a company is first opened, now with the right exchange.
- **Served from memory**: both lists are kept in the server for a minute, then reloaded behind the scenes. No request waits for Yahoo.
- **Refresh by the market clock**, from timestamps in the database, so a restart loses nothing: prices every 15 minutes while the market is open; details and growth once after each close. Run by a timer in a long-running server, by a daily Vercel job when hosted, and by a visit if both were missed.
- **A failed fetch never overwrites a good figure**, and a short list from Yahoo stops the refresh before anything is removed.
- **Fair prices must not move** because the list grew: a company among the 500 largest is still compared with the 500 largest. Smaller ones use the whole list.
- **Lenders keep an empty quarterly sales growth**: Yahoo gives their income after interest cost, which this app never calls sales.

## Tasks

1. `lib/market-clock.ts`: `lastClose`, `fullDue`, `quotesDue`, with tests.
2. `lib/listings.ts`: `pickCompanies`, `screenerCompanies`, `searchListings` (pure), with tests.
3. `lib/yfinance.ts`: `fetchMarketListing`, quarterly growth fix; remove the 500 path.
4. `Listing` model and migration, applied alone.
5. `lib/screener-universe.ts`: refresh on the new list, `refreshIfDue`, cached reads.
6. Routes: screen, funnel, search, `/api/cron/refresh`; `instrumentation.ts`; `vercel.json`.
7. Company page: exchange, name and sector from `Listing`.
8. Pages: search box and results wording, smoother paging.
9. Real refresh, then check counts, speed and the pages in the browser; tests, types, lint, build.
