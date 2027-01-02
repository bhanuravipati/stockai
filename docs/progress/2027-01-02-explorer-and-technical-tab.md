# Progress: the Explorer's map and the Technical tab

Written on 2 January 2027. It covers one working session: what was asked, what was built, what was decided and why, what was checked, and what is left. Nothing in here spends AI credit.

## In short

| Asked for | State | Where to see it |
|---|---|---|
| Set the app up on this computer | Done | `http://localhost:3000` |
| Make the Explorer's map friendlier, with zoom | Done | `/screens/new`, Explorer, Map |
| An industry filter inside the pictures | Done | Beside the chart tabs on `/screens/new` |
| Touchpad zoom, and zoom out until both axes start at zero | Done; a real touchpad not tested | Same map |
| Map looked frozen after selecting | Fixed | Same map |
| Technical analysis of any company | Done | `/company/RELIANCE/technical` |
| Save the work on a new branch | Saved on this computer | Branch `feature/technical-tab` |
| Push that branch to GitHub | **Not done: needs a GitHub sign-in** | See "To do next" |

Last full check: 671 of 671 web tests, the type check and the lint of the new parts pass.

## 1. Set-up on this computer

- Installed what the app needs: the Node packages, Python 3.13 with the agents' own environments, and Docker for the database.
- The database runs in Docker on port 5433. Start the app with `npm run dev:local`, then open `http://localhost:3000`. Use `localhost`, not `127.0.0.1`.
- `.env` holds no keys, so paid AI research stays off.

## 2. The Explorer's map

**What a person can do now**
- Zoom with the plus and minus buttons, a double-click, a pinch, or Ctrl and the wheel. The plain wheel still scrolls the page.
- Zoom out past the first view until both axes show zero and every company stands at its own figure. **All values** goes there at once; **Reset** goes back.
- Choose whether dragging selects companies or moves the map.
- Find a company by name: the map goes to it and it glows.
- Zoom to the companies picked, and see the middle company on each axis, with plain words in the corners.

**The "frozen" fault.** After a selection, the companies left out could no longer be used, and there was no clear way back. Now faded companies can still be pointed at and opened, a box that holds nobody changes nothing, and a click on an empty spot, Escape or **Clear selection** lets go.

**Industry filter.** A small menu beside the chart tabs, in view over the Explorer, My board and the 3D market. It is the same choice as the filter above the list, so the two can never disagree.

Design notes: `docs/superpowers/specs/2027-01-02-map-zoom-design.md` and `2026-12-30-industry-filter-design.md`.

## 3. The Technical tab

Agreed for people who hold for **weeks to months**, not for same-day trading. Design note: `docs/superpowers/specs/2027-01-02-technical-tab-design.md`.

**What is on the page**
- **Verdict:** very bearish, bearish, neutral, bullish or very bullish, with the four things behind it in plain words: trend, strength, volume, momentum.
- **Signals:** 36 fixed rules. A click marks one on the chart and says what it is, which price would undo it, when it came before on this share, and what followed it on Indian shares.
- **Chart:** candles or a line, by day, week or month; averages, Bollinger bands, support and resistance, volume, RSI and MACD.
- **Session strip:** prices and volume of the day under the pointer, with that volume against the usual.
- **Tools:** measuring scale (price, percent, days, shares traded), trend line, ray, price level, channel, Fibonacci, box, brush and note; undo, delete, clear, full screen and save as a picture. Drawings stay in the browser, one set for each company.
- A company with too few prices says "Too new to judge"; its chart and tools still work.

**How the verdict is made**
1. Trend and strength decide it.
2. Volume on the same side, together with a full trend, makes it "very".
3. Momentum, candles and patterns are shown but never counted, because they gave no dependable gain.

### What measuring showed

401 companies, 2018 to 2026, none of them used while the rules were chosen. Bought at the next day's opening price, held 60 trading days, and compared with the average share over the same days.

| Verdict | Times seen | Against the average share | Beat it | Steady enough? |
|---|---|---|---|---|
| Very bullish | 5,068 | +1.2% | 45% | **Yes** |
| Bullish | 4,182 | +1.2% | 45% | **Yes** |
| Neutral | 6,469 | -0.5% | 41% | No clear result |
| Bearish | 4,955 | -1.7% | 39% | **Yes** |
| Very bearish | 1,254 | 0% | 45% | No clear result |
| Any share on any day | 21,928 | 0% | 42% | To compare with |

**What this means**
- The edges are small. The tab helps to read a chart; it does not foretell prices.
- "Very" did no better than the plain verdict. The rules were not changed after seeing this, and the page shows it.
- Four signals were followed by the opposite of what their name suggests: back above the 200-day average, RSI back over 30, RSI back under 70, and the shooting star.
- Not covered: costs, tax, and companies that have since left the exchange, which may flatter the results.

<details>
<summary>All 36 signals</summary>

| Signal | Kind | Side | Times seen | Against the average share, 3 months later | Beat it | Steady enough? |
|---|---|---|---|---|---|---|
| Clear uptrend | trend | bullish | 9,292 | +1.2% | 45% | **Yes** |
| Clear downtrend | trend | bearish | 5,863 | -1.3% | 40% | **Yes** |
| Golden cross | trend | bullish | 1,305 | +0.1% | 44% | No clear result |
| Death cross | trend | bearish | 1,257 | -0.9% | 41% | **Yes** |
| Back above the 200-day average | trend | bullish | 3,853 | -1% | 39% | **Yes** |
| Fell below the 200-day average | trend | bearish | 3,971 | -0.9% | 40% | **Yes** |
| Near its 52-week high | strength | bullish | 7,738 | +1.4% | 46% | **Yes** |
| Near its 52-week low | strength | bearish | 4,173 | -1.1% | 41% | No clear result |
| New 52-week high | strength | bullish | 2,908 | +1.2% | 45% | No clear result |
| New 52-week low | strength | bearish | 1,354 | -0.5% | 43% | No clear result |
| Beating the Nifty | strength | bullish | 11,762 | +0.8% | 43% | No clear result |
| Behind the Nifty | strength | bearish | 11,389 | -0.8% | 41% | **Yes** |
| Breaks through resistance | breakout | bullish | 5,056 | -0.4% | 42% | No clear result |
| Breaks below support | breakout | bearish | 2,502 | -1.4% | 40% | **Yes** |
| Wakes up, and rises | breakout | bullish | 1,744 | -0.3% | 42% | No clear result |
| Wakes up, and falls | breakout | bearish | 1,833 | -0.6% | 42% | No clear result |
| More volume on rising days | volume | bullish | 14,788 | +0.1% | 42% | No clear result |
| More volume on falling days | volume | bearish | 5,029 | -0.2% | 43% | No clear result |
| Big rise on very heavy volume | volume | bullish | 6,925 | -0.4% | 41% | No clear result |
| Big fall on very heavy volume | volume | bearish | 2,683 | +0.1% | 42% | No clear result |
| MACD turns up | momentum | bullish | 11,815 | -0.2% | 42% | No clear result |
| MACD turns down | momentum | bearish | 11,962 | +0.1% | 43% | No clear result |
| RSI back over 30 | momentum | bullish | 3,471 | -1.1% | 41% | **Yes** |
| RSI back under 70 | momentum | bearish | 4,874 | +0.8% | 43% | **Yes** |
| Falls are losing force | momentum | bullish | 1,372 | -1.3% | 40% | No clear result |
| Rises are losing force | momentum | bearish | 2,042 | +1% | 42% | No clear result |
| Double bottom | pattern | bullish | 2,774 | -0.2% | 43% | No clear result |
| Double top | pattern | bearish | 2,481 | -1.3% | 40% | No clear result |
| Inverse head and shoulders | pattern | bullish | 1,308 | -0.7% | 43% | No clear result |
| Head and shoulders | pattern | bearish | 1,401 | -1.3% | 40% | No clear result |
| Bullish engulfing candle | candle | bullish | 6,513 | +0.1% | 43% | No clear result |
| Bearish engulfing candle | candle | bearish | 10,015 | +0.1% | 43% | No clear result |
| Hammer candle | candle | bullish | 1,853 | +0.7% | 44% | No clear result |
| Shooting star candle | candle | bearish | 2,653 | +0.9% | 44% | **Yes** |
| Morning star candles | candle | bullish | 1,515 | -0.1% | 42% | No clear result |
| Evening star candles | candle | bearish | 1,592 | -0.3% | 41% | No clear result |

</details>

"Steady enough" needs at least 100 cases, a clear result quarter by quarter, and both halves of the years agreeing. The figures come from `lib/technical/record.json`. Measure again, free, with `npx tsx --env-file=.env scripts/measure-signals.ts`.

## 4. Decisions, and why

| Decision | Why |
|---|---|
| KLineChart for the chart | Free, with drawing tools built in. TradingView's full chart is only for registered companies on public pages, and its free one has no drawing tools. The credit under the page must stay. |
| Each rule is written once, for the bullish side | The bearish one runs on prices turned upside down, so the two can never drift apart. |
| "Bullish" and "bearish", never "buy" or "sell" | Signals on single shares may need a SEBI registration. |
| Rules were not tuned on their results | Otherwise the record would flatter itself. |
| The newest day's missing close is filled only on this tab | Yahoo leaves it blank for hours; the other pages keep their figures. |
| Ready to Buy's own trend score is unchanged | So the two can sometimes differ. |

## 5. Faults found and fixed along the way

- The first measurement showed a false gain of about 10%. It came from shares locked at their daily limit, which nobody could have bought. Only shares that could be bought now count.
- A lopsided shape was called "head and shoulders". Its two sides must now be of similar length.
- A saved measurement read "0 candles, 0 shares" after reopening the page.
- Volume showed "NaN", and the session strip did not follow the pointer.
- The page would not scroll with the pointer over the chart.
- The names of support and resistance covered the newest candles and each other.
- Dates carried a meaningless "05:30".
- After a change between dark and light, the labels kept the old colours.
- "0% below its average" now reads "level with its average".

## 6. What was checked

**Automatic:** 671 web tests, types, and lint. `lib/yfinance.ts` has 10 older lint errors and two screen pages have one each; they were there before and were left alone.

**By hand in Chrome:** every drawing tool, undo, delete, clear, saving a picture, day, week and month, dark and light, phone width, a symbol with "&" (ARE&M), a company listed only on the BSE (LICI), and a very new one (JPL).

**Not tested**
- Pinching on a real touchpad or a phone.
- A production build (`npm run build`) of this work.
- The Python agents' tests: nothing of theirs was changed.

## 7. To do next

1. **Push the branch.** Run `git push -u origin feature/technical-tab` and sign in to GitHub with an account that may change this repository.
2. **Before going live:** have a lawyer look at the Technical tab against SEBI's rules, and make a production build.

**Ideas, not agreed yet**
- Scan the whole market for these signals from Screens.
- Zoom on the Heatmap as well.
- Correct `SETUP.md`: `main` is no longer behind.

## 8. Where things are

| What | Where |
|---|---|
| The page and the chart | `components/technical/` |
| Rules, verdict, drawings, measured results | `lib/technical/` |
| The measuring script | `scripts/measure-signals.ts` |
| The data for the page | `app/api/companies/[symbol]/technical/route.ts` |
| The map, its buttons and the industry menu | `components/screener/explore/`, `components/screener/industry-picker.tsx` |
| The sums behind the zoom | `lib/screener/zoom.ts`, `corners.ts`, `explore.ts` |
| Short guides for the next session | `CLAUDE.md`, `README.md` |

**Commits on `feature/technical-tab`**
- `3500ac5`: zoom on the Explorer's map, and an industry filter in every picture
- `1af6494`: the Technical tab
