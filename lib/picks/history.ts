/** Yahoo often holds only a few weeks for a BSE (`.BO`) listing whose NSE listing has years. */
const ENOUGH_BARS = 200;

export interface Listing<T> { exchange: "NSE" | "BSE"; bars: T[] }

/** The exchange Yahoo knows more about, with its price history. */
export async function longestListing<T>(ticker: string, fetch: (ticker: string) => Promise<T[]>): Promise<Listing<T>> {
  if (!ticker.endsWith(".BO")) return { exchange: "NSE", bars: await fetch(ticker) };
  const nse = await fetch(`${ticker.slice(0, -3)}.NS`);
  if (nse.length >= ENOUGH_BARS) return { exchange: "NSE", bars: nse };
  const bse = await fetch(ticker);
  return nse.length > bse.length ? { exchange: "NSE", bars: nse } : { exchange: "BSE", bars: bse };
}

export const longestHistory = async <T>(ticker: string, fetch: (ticker: string) => Promise<T[]>): Promise<T[]> =>
  (await longestListing(ticker, fetch)).bars;
