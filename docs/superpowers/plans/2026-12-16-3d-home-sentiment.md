# 3D Home and Sentiment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Home and both Sentiment screens a premium, layered 3D look.

**Architecture:** The geometry is pure functions in `lib/visual/`, so `npm test` covers it. Two client components (`TiltCard`, `NebulaCanvas`) and one (`Reveal`) use it. CSS classes in `app/globals.css` supply glass and depth.

**Tech Stack:** Next.js 16.2.10, React 19, Tailwind v4, canvas 2D. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-16-3d-home-sentiment-design.md`

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code.
- No change to data, APIs, wording or behaviour. Site header, company header, tab bar and other pages are untouched.
- Dark first; light mode stays readable. Use existing theme variables.
- Tilt is mouse only; off on touch and with reduced motion (`useMotionAllowed` from `components/sentiment/use-motion.ts`).
- Content is never stuck hidden if animation does not run.
- Gauges, bars and tables stay face-on; only a small hover tilt.
- Work on a new branch `feature/3d-ui` from the current branch. `.superpowers/` is never committed.

## Review Focus

- Reduced motion: the nebula draws one still frame, cards do not tilt, all content is visible.
- A walkthrough section taller than the screen still appears (reveal threshold must be 0).
- `#step-verdict` ("See why") and the step list links still land on the right section.
- Canvas with zero size or a resized window: no errors, redraws sharp.
- Leaving Home stops the animation loop and removes its listeners.

---

### Task 1: Tilt card and depth styles

**Files:**
- Create: `lib/visual/tilt.ts`, `lib/visual/tilt.test.ts`, `components/visual/tilt-card.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- Produces: `tiltFor(x: number, y: number, width: number, height: number, max: number): { rx: number; ry: number; gx: number; gy: number }`; `<TiltCard className? max?={6}>`; CSS classes `.glass`, `.depth`, `.tilt`.

- [ ] **Step 1: Write the failing test** (`node:test` + `node:assert/strict`, like the other `lib` tests)

```ts
test("flat in the middle", () => assert.deepEqual(tiltFor(100, 50, 200, 100, 6), { rx: 0, ry: 0, gx: 50, gy: 50 }));
test("corner tilts towards the cursor", () => assert.deepEqual(tiltFor(200, 0, 200, 100, 6), { rx: 6, ry: 6, gx: 100, gy: 0 }));
test("clamped outside the card", () => assert.deepEqual(tiltFor(999, -999, 200, 100, 6), { rx: 6, ry: 6, gx: 100, gy: 0 }));
test("no size means no tilt", () => assert.deepEqual(tiltFor(5, 5, 0, 0, 6), { rx: 0, ry: 0, gx: 50, gy: 50 }));
```

- [ ] **Step 2:** `npm test`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `tiltFor` (avoid returning `-0`). `TiltCard` sets `--rx`, `--ry`, `--gx`, `--gy` on its element on `pointermove` when `pointerType === "mouse"` and motion is allowed, and resets on leave. No React state per move.
- [ ] **Step 4: Add styles.** `.tilt`: `transform: perspective(900px) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg))`, short transition, `::after` radial highlight at `--gx --gy` with `pointer-events: none`. `.glass`: `color-mix` of `--card` at about 70% with backdrop blur and a lit top edge. `.depth`: two or three layered shadows, lighter in light mode than in `.dark`.
- [ ] **Step 5:** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** the spec, this plan and these files: `feat: tilt card and depth styles`

### Task 2: Home 3D hero

**Files:**
- Create: `lib/visual/nebula.ts`, `lib/visual/nebula.test.ts`, `components/visual/nebula-canvas.tsx`
- Modify: `app/page.tsx`, `components/search/hero-search.tsx` (classes only)

**Interfaces:**
- Consumes: `.glass`, `.depth`, `useMotionAllowed()`.
- Produces: `makePoints(count: number, seed: number): Point3[]` (inside the unit sphere, same seed same points); `project(p: Point3, angleY: number, angleX: number, width: number, height: number): { x: number; y: number; depth: number }` (`depth` 0 far to 1 near); `<NebulaCanvas className?>`.

- [ ] **Step 1: Write the failing tests**

```ts
test("same seed, same points", () => assert.deepEqual(makePoints(20, 7), makePoints(20, 7)));
test("points stay inside the unit sphere", () => assert.ok(makePoints(200, 1).every((p) => Math.hypot(p.x, p.y, p.z) <= 1)));
test("the centre projects to the middle", () => {
  const s = project({ x: 0, y: 0, z: 0 }, 1.2, 0.4, 800, 400);
  assert.deepEqual([s.x, s.y, s.depth], [400, 200, 0.5]);
});
test("nearer points have more depth", () =>
  assert.ok(project({ x: 0, y: 0, z: 1 }, 0, 0, 800, 400).depth > project({ x: 0, y: 0, z: -1 }, 0, 0, 800, 400).depth));
```

- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the functions (positive `z` is nearer). `NebulaCanvas` is `aria-hidden`, `pointer-events-none`: 140 points, 60 below 640px width; links between near neighbours; colours from `--chart-1`, `--chart-5`, `--chart-2`; slow spin plus cursor parallax; device pixel ratio capped at 2; `ResizeObserver`; pause via `IntersectionObserver` and `visibilitychange`; one still frame when motion is not allowed; full cleanup on unmount.
- [ ] **Step 4:** Put it behind the hero in `app/page.tsx`, keeping heading, text and search wording. Give the search panel `.glass .depth`; its results list still opens above the scene.
- [ ] **Step 5:** `npm test`, then open `/` in the browser in dark, light, narrow and reduced motion. Expected: tests pass, text readable, search opens a company.
- [ ] **Step 6: Commit** `feat: 3D hero on the home page`

### Task 3: Sentiment screens

**Files:**
- Create: `components/visual/reveal.tsx`
- Modify: `components/sentiment/{sentiment-view,verdict-hero,parts,dial,valuation-step,step-list}.tsx`, `app/globals.css`

**Interfaces:**
- Consumes: `<TiltCard>`, `.glass`, `.depth`.
- Produces: `<Reveal>{children}</Reveal>`.

- [ ] **Step 1: `Reveal`.** Content renders visible. After mount, only if motion is allowed and the element is below the viewport, hide it and raise it in once with an `IntersectionObserver` at `threshold: 0`. It must not wrap the element carrying `scroll-mt-20` in a way that changes where anchors land.
- [ ] **Step 2: Apply.** Recent analyses and lens cards in `TiltCard`; area cards in the hero in `TiltCard` with `max={4}`; verdict hero gets `.depth` and a stronger verdict-colour glow with the large dial on a raised disc; dial gets a lit rim and drop shadow without changing its angles; `Step` gets `.glass .depth` inside `Reveal`; current step in the list gets a clearer highlight. The red-flag box and tables keep their look.
- [ ] **Step 3:** `npm test && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 4:** In the browser check `/sentiment`, `/sentiment?symbol=TCS` and `/company/TCS/sentiment` against the Review Focus list, dark and light. Do not press Analyze (it spends AI credit).
- [ ] **Step 5: Commit** `feat: 3D depth on the sentiment screens`
