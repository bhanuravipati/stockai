# Ready to Buy, Phase 2: technicals

Spec: `../specs/2026-12-22-ready-to-buy-design.md`, section 8. No AI. Types: `lib/picks/types.ts` (`PriceBar`, `Signal`, `Series`, `Technicals`).

## Global constraints
No git commands that change anything. Do not read `.env`. No installs. Edit only the files listed for your task. Tests first. No network or database in tests. Missing is not zero. Colour never carries meaning alone. Pages work on a phone.

## Task 1: the calculations (agy)
Create `lib/picks/technicals.ts` and `technicals.test.ts`.

`export function rsi(closes: number[], period = 14): number | null`
`export function analyse(daily: PriceBar[], today: Date): Technicals` (`daily` is oldest first)

- Weeks start on Monday. A week or month bar: first open, highest high, lowest low, last close, summed volume, dated by its last trading day.
- A week is unfinished when it contains `today` and `today` is Monday to Friday. A month is unfinished when it contains `today`. Signals and weekly RSI ignore unfinished bars; chart series include them.
- Averages are simple: days 20, 50, 200; weeks 10, 40; months 10. Null until enough bars.
- RSI, Wilder: first averages are the plain mean of the first 14 gains and losses, then `(previous * 13 + current) / 14`. No losses is 100; no movement at all is 50. Fewer than 15 closes is null.
- Levels: in the last 250 daily bars, a swing low has a low below the 5 lows before it and not above the 5 after it (swing highs mirror this); both need 5 bars on each side. Sort all swing prices; a group starts at its lowest price and takes prices up to 2% above it. A group of 2 or more is a level at its mean. Support is the highest level below the last close, resistance the lowest above it.
- Signals (in this order: longTrend, averageCross, weeklyTrend, monthlyTrend, momentum, room):
  - longTrend, % of price against the 200-day average: above 10 is +2; 2 to 10 is +1; -2 up to 2 is 0; -10 up to -2 is -1; below -10 is -2. (-2 gives 0, 2 gives +1, 10 gives +1.)
  - averageCross, % of 50-day against 200-day: the same bands with 5 and 1 in place of 10 and 2.
  - weeklyTrend: last finished weekly close against the 40-week average. "Rising" or "falling" compares that average with its value 4 weeks before. At or above and rising +2; at or above, flat or falling +1; below, flat or rising -1; below and falling -2.
  - monthlyTrend: last finished monthly close at or above the 10-month average +1, else -1.
  - momentum, daily RSI: above 70 is 0; 50 to 70 is +1; 40 up to 50 is 0; 30 up to 40 is -1; below 30 is -2. Above 70 the sentence says it "has risen fast, may pause".
  - room, `(resistance - price) / (price - support)`: 3 or more +2; 1.5 up to 3 is +1; 0.75 up to 1.5 is 0; 0.4 up to 0.75 is -1; below 0.4 is -2. Only support present: +1. Only resistance present: -1. Neither: null.
- Score: `round(50 + 25 * mean of non-null points)`. 60 or more bullish, 40 or less bearish, else neutral.
- Fewer than 200 daily bars: `enoughHistory` false, `score` and `outlook` null, `signals` empty. Series, price and asOf are still filled. No bars at all: everything null or empty.
- Series: day keeps the last 250 points, week the last 156, month all. `names`: `["20-day","50-day","200-day"]`, `["10-week","40-week"]`, `["10-month"]`. Averages are worked out before trimming.
- Sentences are plain English with no advice words (buy, sell).

Tests: every band limit above on both sides, a hand-worked RSI, resampling across a month and a week boundary, an unfinished week left out, a two-touch level and a one-touch non-level, 199 and 200 bars.

## Task 2: route and chart (Claude Code)
`app/api/picks/technicals/route.ts` (`?symbol=`, six years from `getPriceHistory`, NSE listing first through `lib/picks/history.ts` because Yahoo's BSE history is often a few weeks), `components/picks/technicals-panel.tsx`, and a panel for each company in `review-step.tsx`.
