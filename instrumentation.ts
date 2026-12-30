/** Called once when the server starts. */
export async function register() {
  // Hosted functions do not stay up, so there the daily job in vercel.json does this.
  if (process.env.NEXT_RUNTIME === "nodejs" && !process.env.VERCEL) {
    const { startMarketTimer } = await import("./lib/market-timer");
    startMarketTimer();
  }
}
