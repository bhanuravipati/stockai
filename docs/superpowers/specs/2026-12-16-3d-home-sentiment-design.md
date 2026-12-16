# 3D visual redesign: Home and Sentiment

## Intent
Make Nebulion look like a premium product with real depth and 3D, starting with Home and Sentiment. The other tabs follow once this look is approved.

## Scope
- Home (`/`).
- Sentiment tool (`/sentiment`) and the company Sentiment tab (`/company/[symbol]/sentiment`). Both draw the report with `Walkthrough`, so one restyle covers both.
- Not in scope: the site header, the company header and tab bar, every other page, and any change to data, APIs, wording or behaviour.

## Approaches
1. **CSS 3D plus a small hand-written canvas scene (chosen, builder's call).** No new dependencies, loads fast, works in both themes. The 3D is limited to what we write.
2. three.js with react-three-fiber. Richer lighting and models, but a large download and new dependencies for one decorative scene and some card depth.
3. A hosted 3D scene (for example Spline). Quick to look impressive, but adds an outside service and is hard to theme.

## Design
**Shared**
- A tilt card: perspective, a few degrees of rotation towards the cursor, a moving highlight, layered soft shadow. Mouse only; off on touch and with reduced motion.
- Glass surfaces and depth tokens in `app/globals.css`, using existing theme colours so light mode keeps working.

**Home**
- Hero centrepiece: a slowly rotating 3D field of points and links on a canvas, reacting to the cursor. It is decoration and shows no market data.
- The existing heading, text and search sit above it; the search panel gets glass depth.
- Canvas pauses when off screen or the tab is hidden, draws fewer points on phones, and is a still frame with reduced motion.

**Sentiment**
- Recent analyses become tilt cards.
- Verdict hero: deep layered panel with a glow in the verdict colour; the dial sits raised above it with a lit rim.
- The four area cards and the price-lens cards tilt.
- Walkthrough steps get glass depth and rise into view once on scroll; the step list's highlight stands out more.
- Gauges, bars and tables stay face-on so values read accurately. Small tilt on hover only.

## Constraints
- Dark first; light mode must stay readable.
- Content must be visible without JavaScript animation running (no content stuck hidden).
- `npm test`, `npm run lint` and `npm run build` pass.

## Builder's choices
Exact colours, shadow sizes, tilt angle, point count and timing.

## Home, second pass (approved 2026-12-16)
Replaces the point field. Sentiment is unchanged.
- Centrepiece: a glass-and-metal crystal with orbiting rings and particles (three.js, new dependency). Decoration only. Turns slowly, follows the cursor, can be dragged.
- Layout: text and search on the left, object on the right; object above on phones.
- Three glass cards below link to Compare, Screens and Sentiment.
- The 3D code loads on Home only, after text and search. Without WebGL a static glow shows. Reduced motion gives a still frame.
