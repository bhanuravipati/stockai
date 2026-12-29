import type { CompanyNewsArticle, getCompanyInfo, getCompanyNews, searchNews } from "@/lib/yfinance";

export interface NewsDeps {
  getCompanyNews: typeof getCompanyNews;
  searchNews: typeof searchNews;
  getCompanyInfo: (...args: Parameters<typeof getCompanyInfo>) => Promise<{ name?: string } | null>;
}

/** Yahoo's news search misses "… Limited", so the legal suffix goes. */
export const newsQuery = (name: string) => name.replace(/[\s,]+(limited|ltd\.?)$/i, "").trim();

/** Most name-search results are dropped by the headline filter, so ask Yahoo for more. */
const CANDIDATES = 50;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The headline names the company: its name, or its symbol as a word of its own. Name search returns loose matches. */
function namesCompany(title: string, query: string, symbol: string): boolean {
  const lower = title.toLowerCase();
  if (lower.includes(query.toLowerCase())) return true;
  const bare = symbol.replace(/\.(NS|BO)$/i, "");
  return new RegExp(`(^|[^a-z0-9])${escape(bare.toLowerCase())}([^a-z0-9]|$)`).test(lower);
}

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
  if (!query) return [];
  let found = await deps.searchNews(query, Math.max(limit, CANDIDATES));
  // Yahoo sometimes answers a large request with nothing while the same smaller one works.
  if (!found.length && limit < CANDIDATES) found = await deps.searchNews(query, limit);
  return found.filter((a) => namesCompany(a.title, query, symbol)).slice(0, limit);
}
