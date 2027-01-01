# Towers: who is cheap, and by whose idea

**Why.** "Undervalued" has no single meaning. The person picks an investor's idea, or makes their own, and sees at once who fits it and why.

**Measured first (2,000 companies, ten measures of cheap).** 709 are in the cheapest tenth by at least one, none by all ten. 120 of the 183 lowest P/Es carry a warning. So: a choice of ideas, and warnings beside them.

## Approaches
1. **Towers (chosen):** one block for each thing that counts, so the ranking and its reason are one picture.
2. Bargain map (cheap against healthy): shows traps best, not the reason.
3. Weighing scale: easiest, but for few companies. Built next, opened from a tower (below).

## Rules
- A block's height is its weight times how the company stands among those on the screen. With a limit: over half when it is met (bright), under half when not (dark). A full tower is 100.
- A loss or no growth counts as last, never as cheap. Under 70% of the weight known: no tower.
- Lenders are asked their own questions (`FOR_LENDERS`). Greenblatt leaves out finance and utilities, Smith finance.
- Warnings never change a tower; they can be left out with one tick.
- The mix is in the link (`style`, `mix=key:weight`), 0 to 3, six blocks at most.
- Nothing here moves our own score or fair price.

## One-off profits
Selling land or shares can fill a year's profit, and a company then looks cheap, growing and good at once. Such companies were first by five of the ten ideas. When over a third of last year's profit before tax came from outside the business, `lib/screener/own-profit.ts` gives the Towers and the scale the figures with only the rest: P/E and what is made from it, EV/EBIT, growth, PEG, return on equity and capital, interest cover. In a three-year average one year is corrected, as only last year's part is known. All from outside counts like a loss. EV/EBITDA, cash, sales and book figures are not made from this profit and stay. Finance companies are left alone, and lose the warning: interest and gains are their business.

## The weighing scale
Click a tower. Left: ₹100 of price. Right: what it gets, as the plain average of up to five measures, each in ₹ for each ₹100:
- **Profit** and **what it owns:** ₹100 at its industry's usual P/E and P/B.
- **Future cash:** `worthGap` (DCF at 13% a year; for lenders from book value and ROE).
- **Growth:** Lynch's rule, a fair P/E equals growth plus dividend.
- **Its usual price:** ₹100 at its own usual P/E.

A loss, no growth or owing more than it owns weighs nothing; when over a third of the profit came from outside the business, only the business's own part is weighed in the three measures made from profit (found on Vodafone Idea, whose one-off gain gave a P/E of 2.9); an unknown figure is left out. Each counts at most ₹250, at least two are needed, and within ₹10 the scale is "about level". When the measures are far apart (three times, and over ₹100) the page says not to lean on the total. Any measure can be taken off (`off` in the link).

## The ideas and their sources
| Idea | From | Ours |
|---|---|---|
| Graham | The Intelligent Investor, tests for a careful investor: P/E 15 on three years, P/B 1.5, current ratio 2, profits, dividends, growth of a third in ten years | Four years instead of ten |
| Buffett | 1987 letter (a study: ROE over 20%, never under 15%); little debt (1986 letter) | Limits for debt and cash; DCF at 13% a year |
| Lynch | Growth plus dividend over P/E: 1 poor, 1.5 fine, 2 good; growth 20-25%; debt under 25% of equity | Growth of the past three years |
| Greenblatt | EBIT over enterprise value, and return on capital | Our ROCE has a wider base |
| Neff | P/E 40-60% of the market's, total return twice the market's, growth over 7% | Dividend above 0, three years of free cash |
| Dreman | Cheapest fifth by P/E, price to cash flow, P/B, dividend | |
| Smith | The figures in the Fundsmith letters, no limits | Weights |
| Agrawal | Motilal Oswal wealth studies: ROE over 15%, PEG under 1 | Past growth; 15% growth; worst year |
| Mukherjea | ROCE over 15% and sales growth over 10% every year for ten; lenders ROE and loans 15% | Four and three years |

**How sure.** Many source pages could not be opened, so most rules come from summaries of them, not the books themselves. Check against the books before they are used in marketing. Left out, as they gave no numbers: Fisher, Munger, Kedia.

**Photos.** The user asked for them. Free ones were found for three: Buffett (Mark Hirschey, CC BY-SA 2.0), Graham (public domain in the US, photographer unknown, not confirmed for India) and Neff (Bill Cramer/Wonderful Machine, CC BY-SA 4.0), all from Wikimedia Commons, only cropped and made smaller. The others have initials. The credit is shown with the photo. A licence does not cover a person's own right to their face and name, which Indian courts protect in commercial use: ask a lawyer before launch. `SHOW_PHOTOS` turns them all off.

New metrics, usable everywhere: `growthForPrice`, `worthGap` (both made when read).
