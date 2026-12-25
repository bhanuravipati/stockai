/** Running an analysis spends AI credit, so it is for this machine only and off by default. */
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const RECENT_HOURS = 24;

export function runAllowed(
  env: Record<string, string | undefined>,
  { host, origin, method }: { host: string | null; origin: string | null; method: "GET" | "POST" },
  switchName: "SENTIMENT_RUN_ENABLED" | "EQUITY_RUN_ENABLED" | "PORTFOLIO_RUN_ENABLED" | "PICKS_RUN_ENABLED" = "SENTIMENT_RUN_ENABLED"
): boolean {
  if (env[switchName] !== "true" || !host || /[@/]/.test(host)) return false;
  try {
    if (!LOCAL_HOSTS.includes(new URL(`http://${host}`).hostname)) return false;
    // A page on another site can send a POST here, but it cannot fake its origin.
    return method === "GET" || (!!origin && new URL(origin).host === new URL(`http://${host}`).host);
  } catch {
    return false;
  }
}

export function isRecent(report: { researchIncluded: boolean; createdAt: string } | null, now: Date): boolean {
  if (!report?.researchIncluded) return false;
  return now.getTime() - new Date(report.createdAt).getTime() < RECENT_HOURS * 3_600_000;
}
