# Technical tab

**Asked for:** a technical analysis of any company from fixed rules (trend, moving averages, RSI, MACD, support and resistance, breakouts, patterns, volume), with very bullish to very bearish verdicts, each signal shown on the chart by a click, and drawing and measuring tools like TradingView's. Fast and clear for a retail investor, not overcomplicated. Agreed on 2 January 2027, for people who hold for **weeks to months**.

## What the person sees (`/company/[symbol]/technical`)
- **Verdict** in five steps, with the four things behind it: trend, strength, momentum, volume.
- **Chart:** candles and volume by day, week or month; averages, Bollinger bands, RSI and MACD to switch on; support and resistance.
- **Session strip:** the day under the pointer, with its volume against the usual.
- **Tools:** trend line, ray, level, channel, Fibonacci, box, brush, note, and a scale that measures price, percent, days and volume. Drawings stay in this browser, one set per company.
- **Signals:** every rule, those on now first. A click marks it on the chart and says what it is, what would undo it, how it went before on this share, and how often it worked on Indian shares.

## Rules
- No AI. Everything is worked out from Yahoo's daily prices; a day still trading is drawn but never judged.
- Each rule is written once, for the bullish side. The bearish one is the same rule on prices turned upside down, so the two can never drift apart (`lib/technical/rules.ts`).
- **Trend and strength decide the verdict. Volume on the same side makes it "very". Momentum, candles and patterns never move it**, as they showed no dependable gain when measured.
- A rule's past result comes only from `lib/technical/record.json`, written by `npx tsx scripts/measure-signals.ts`. It is called ahead or behind only when that is steady; otherwise "no clear result".
- Words describe the chart. Never "buy", "sell" or a target price: that may need a SEBI registration, and a lawyer should look at the page before it goes live.
- Ready to Buy's own trend score (`lib/picks/technicals.ts`) is unchanged. Both use the same RSI and the same support and resistance.

## How the record is measured
About 500 companies, none of them used while the rules were chosen. Bought at the next day's opening price, held 20 or 60 trading days, set against the average of all of them over the same days. Only days with ₹2 Cr or more of trading and a price that could move. The same signal counts once in 20 days. Not covered: costs, tax, and companies no longer listed.

## Ways considered
1. **TradingView's full chart.** Most complete, but only for registered companies on public pages, and its code may not sit in a public repository.
2. **TradingView Lightweight Charts.** Free, but every drawing tool and indicator would have to be built.
3. **KLineChart (chosen).** Free (Apache 2.0), with drawing tools, touch and panes built in. We add the measuring scale and the box.

## Not in this
Same-day trading (needs a live feed), scanning the whole market from Screens (next), triangles, flags and cups, alerts.
