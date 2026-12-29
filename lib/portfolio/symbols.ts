export const MAX_COMPANIES = 20;

/** "TCS.NS" and "tcs" are the same company. A BSE suffix stays: without it the symbol means the NSE share. */
export const portfolioSymbol = (raw: string) => raw.trim().toUpperCase().replace(/\.NS$/, "");

export const isSymbol = (symbol: unknown): symbol is string => typeof symbol === "string" && /^[A-Z0-9][A-Z0-9&_.-]{0,29}$/.test(symbol);

/** Cleaned, valid, once each, and never more than the limit. */
export function cleanSymbols(raw: unknown[]): string[] {
  const symbols = raw.flatMap((s) => (typeof s === "string" ? [portfolioSymbol(s)] : [])).filter(isSymbol);
  return [...new Set(symbols)].slice(0, MAX_COMPANIES);
}

/** Every way a company may have been saved: opened from search, a row can carry its suffix. */
export const storedAs = (symbol: string): string[] => (symbol.endsWith(".BO") ? [symbol, symbol.slice(0, -3)] : [symbol, `${symbol}.NS`]);

/** The saved company a portfolio symbol means. A plain BSE row only matches when it is really the BSE one. */
export function matchCompany<C extends { symbol: string; exchange: string }>(rows: C[], symbol: string): C | null {
  const [exact, other] = storedAs(symbol).map((s) => rows.find((r) => r.symbol === s));
  if (exact) return exact;
  return other && (!symbol.endsWith(".BO") || other.exchange === "BSE") ? other : null;
}
