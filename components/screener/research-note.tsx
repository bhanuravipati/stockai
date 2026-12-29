/** Said whenever a screen uses our own reports, as most companies have none. */
export function ResearchNote({ researched }: { researched: number | null | undefined }) {
  if (researched === null || researched === undefined) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Only {researched} of these companies {researched === 1 ? "has" : "have"} been researched so far, so only they can match. Each uses its newest report. A Fair Price Gap above 0 means the fair price is above the price on the day of the report; below 0 means the price was above fair.
    </p>
  );
}
