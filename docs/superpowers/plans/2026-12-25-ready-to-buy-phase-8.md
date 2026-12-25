# Ready to Buy, Phase 8: track record

Spec: `../specs/2026-12-22-ready-to-buy-design.md`, section 17. No AI spending.

**Goal:** a page that sets every saved report beside the Nifty 30, 90, 180 and 365 days later, by verdict, including the failures.

**Rules**

- It judges the verdict and score **given on the day**, saved with the report. Today's rules, which the other lists use, would be hindsight.
- Measured from the first close on or after the report's day (Indian time) on which both the share and the Nifty traded. A reader could not have bought earlier.
- Measured to the last close on or before the due day, and only once that day is over. Both ends come from one split-adjusted price series, so the price saved with the report is not used.
- A result that cannot be worked out says "No price". It is counted and shown, never dropped, as failed companies stop trading.
- "Too early to judge" until 50 reports are at least 90 days old. Results still appear as they fall due.
- Prices are fetched only for companies with a result due.
- Dividends are left out of both sides. No prediction and no advice.

**Tasks**

- [x] `lib/picks/track-record.ts` (pure): `outcome`, `trackRecord`. Test: `track-record.test.ts`, with a hand-worked example.
- [x] `lib/picks/track-store.ts` (database and Yahoo) and `GET /api/picks/track-record`, this computer only.
- [x] `/ready-to-buy/track-record`, with a link beside Recent runs. Checked in a browser on the real reports and on made-up older ones, at desktop and phone width.
- [ ] Look: design session.
