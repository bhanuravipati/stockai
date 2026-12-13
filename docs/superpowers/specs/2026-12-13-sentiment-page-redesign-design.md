# Sentiment page redesign (short design)

**Intent.** The Sentiment tool page looks dated: the verdict is one small line, and every step is the same
dark box of text. A plain investor should open an analysis and grasp "Bullish, and here is why" within a few
seconds, and trust it. Only the Sentiment page changes; the company tabs and other tools keep their look.

**Goals**
- The verdict leads: a large half-circle dial from -100 to +100 with the needle on the score, the verdict in big
  type, a confidence badge, and one plain sentence saying which area lifted it most and which held it back most.
- Four area tiles under the dial: each area's score on a small dial, its weight and the points it adds, so the
  total visibly adds up.
- "For" and "Against" side by side as cards: each reason with a coloured score chip and its sources.
- The steps become a vertical timeline. The step list beside it highlights the step in view; during a live run,
  each step lights up as it finishes.
- Finish: soft gradients in the gain and loss colours, numbers that count up on first load, recent analyses as
  tiles with a mini dial.

**Non-goals.** No change to how the score is worked out, to the data, or to the other pages. No new chart library.

**Anti-goals.** Colour alone never carries meaning: green and red always come with a + or - sign or a word.
Motion never hides content and is off for people who ask for reduced motion. It must work in dark and light
mode and at phone width (390px) without sideways scrolling.

**Approaches**
1. Restyle the existing components in place, with plain SVG for the dials (chosen). Keeps the walkthrough's
   structure and tests; SVG dials are small, exact and theme-aware with the existing gain/loss tokens.
2. Recharts radial charts for the dials. The app already uses Recharts, but its radial bar cannot draw a needle
   or verdict bands without workarounds, and it adds weight to every step.
3. A new page from scratch. Throws away a working walkthrough for no gain the user asked for.

**Decided.** Approach 1. Dial bands follow the verdict ranges already on the page (Strong bearish below -50,
Bearish -15 to -49, Neutral -14 to +14, Bullish +15 to +49, Strong bullish +50 and up).
The summary sentence is worked out in code from the area points, not by the AI.

**Left to the builder.** Spacing, type sizes, exact gradients, the count-up duration, icon choices.
