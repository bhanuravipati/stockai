import type { CompanyNewsArticle, getCompanyInfo, getCompanyNews, searchNews } from "@/lib/yfinance";

export interface NewsDeps {
  getCompanyNews: typeof getCompanyNews;
  searchNews: typeof searchNews;
  getCompanyInfo: (...args: Parameters<typeof getCompanyInfo>) => Promise<{ name?: string } | null>;
}

/** Yahoo's news search misses "… Limited", so the legal suffix goes. */
export const newsQuery = (name: string) => name.replace(/[\s,]+(limited|ltd\.?)$/i, "").trim();

/**
 * Yahoo tags almost no news to .NS/.BO tickers, so when the ticker finds none, search by the
 * company's name. Never by the bare symbol: "TCS" alone finds a different company.
 */
export async function newsWithNameFallback(
  deps: NewsDeps,
  { symbol, exchange, name, limit }: { symbol: string; exchange?: string; name?: string | null; limit: number }
): Promise<CompanyNewsArticle[]> {
  const byTicker = await deps.getCompanyNews(symbol, exchange, limit);
  if (byTicker.length) return byTicker;
  const fullName = name || (await deps.getCompanyInfo(symbol, exchange))?.name;
  const query = fullName ? newsQuery(fullName) : "";
  return query ? (await deps.searchNews(query, limit)).slice(0, limit) : [];
}
