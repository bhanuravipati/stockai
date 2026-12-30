# The 3D market: a city you can read

**Why.** The first city showed what the flat map already showed. A building should say what kind of business it is at a glance, so that a person finds companies worth a closer look. Comparisons only, never buy or sell advice.

**Approaches.** A, readable city (what a building means, price against peers, questions). B, street level beside rivals. C, time machine. Chosen: A and C. B overlaps with the company pages.

**Three views, one city.** Everyone keeps their place in all of them, so a building can be followed by eye.
- *The business*: height any metric (sales by default), lit windows = profit margin (all dark is a loss), cracks = debt above the owners' money (not for finance), crane = 15% or more of its plants still being built, sun or rain = price 8% from its 200-day average. Cranes and weather only from near.
- *Price against peers*: height = market value; the glass line is how tall it would be at its industry's usual P/E (kept between 0.3 and 2.2 times).
- *Over the years*: FY23 to now by sales, profit or market value, with who climbed and fell most places.

**Ask the city.** Six questions, each a normal screener query (`QUESTIONS` in `lib/screener/city.ts`). Those that fit stay lit; the camera visits the best five with the figures that put them there. It plays on only when asked.

**History.** `yearly.history` in `ScreenerMetric` (`lib/company-history.ts`), kept from statements and prices we already read each week. `npx tsx scripts/fill-history.ts` fills it at once. Yahoo gives about four years.

**Known limits.** Past market value is year-end price times shares; bonuses and splits are corrected for by a rule of thumb. Only companies that pass the screen today are shown, so past failures are missing. Mergers and demergers make large jumps.
