# Analyse the companies of a screen

**Asked for:** from a saved screen, run Sentiment, Research and Ready to Buy on the companies it finds.

**Before:** a screen can be saved (in the browser), but each tool takes its companies by hand; Sentiment and Research one at a time.

## What the person sees
- **Analyse** on each saved screen and beside the results of any screen → `/screens/analyse` (`q`, `in`, `only`, `screen`, `pick` in the link).
- The companies the screen finds now, largest first, with the figures the screen asks about, and what each tool last said about them. So the page is also the place to compare results.
- Tick up to 10, choose a tool. Sentiment and Research show what it will do (how many are new, how many are left alone because their report is fresh, how many are left this month) and start only after a second click. Rows then show waiting, the step, or why it failed. "Stop the rest" drops those not started.
- Ready to Buy opens at its own "Your selection" step with the companies chosen: it needs an annual report for each, and asks for it there.

## Ways considered
1. **Links to each tool with the company filled in.** Smallest, but still one by one.
2. **A queue in the server, as Portfolio has, and one page over it (chosen).** Uses the same runs, reports, limits and switches as the tools.
3. **Runs kept in the database, as Ready to Buy has.** Survives a restart, but needs a table and resume rules. Choosing again after a restart does nearly the same, because fresh reports are skipped.

## Rules
- One company at a time for each tool, as today. At most 10 in one go.
- Fresh: Sentiment 1 day, Research 7 days. To redo one sooner, open the company.
- A company is counted against the monthly limit when its turn comes, and given back if it fails; before starting, all of them must fit. So a restart loses nothing but the queue.
- Two failures in a row stop the rest: the credit has probably run out.
- Reports belong to the same owner as everywhere (`lib/accounts/space.ts`).

## Not in this
Saved screens stay in the browser until they move to the account. No automatic runs.
