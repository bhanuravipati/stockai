/** Whom a company's price is compared with, from the saved market. Pure. */
import type { PeerFetchResult } from "@/lib/yfinance";

const LARGE = 500;

/**
 * One of the 500 largest is compared with the 500 largest, so its fair price does not move because small companies
 * were added to the list. A smaller one is compared with everybody. Takes the rows largest first.
 */
export function comparedWith(rows: PeerFetchResult[], symbol: string): PeerFetchResult[] {
  const large = rows.slice(0, LARGE);
  return large.some((r) => r.symbol === symbol) ? large : rows;
}
