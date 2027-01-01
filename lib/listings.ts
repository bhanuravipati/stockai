/** Every listed company, from Yahoo's list of Indian shares: which rows are one company, who is screened, and search. Pure. */
import Fuse from "fuse.js";

/** What we use of a row of Yahoo's list. */
export interface MarketRow {
  symbol: string;
  longName?: string;
  shortName?: string;
  prevName?: string;
  marketCap?: number;
  sharesOutstanding?: number;
  regularMarketPrice?: number;
  /** When it last traded, in seconds. */
  regularMarketTime?: number;
  regularMarketChangePercent?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
  trailingPE?: number;
  epsTrailingTwelveMonths?: number;
}

export interface Listing {
  /** As used in this app's links: no suffix, except where another company has the same ticker on the NSE. */
  symbol: string;
  /** Where the figures are read from. */
  yahooTicker: string;
  name: string;
  previousName: string | null;
  exchange: string;
  sector: string | null;
  marketCap: number;
}

const CRORE = 1e7;
export const MIN_MARKET_CAP = 500 * CRORE;
export const MIN_COMPANIES = 2000;

/** Rights, partly paid shares and block-deal windows: never a company of their own. */
const NOT_ORDINARY = /-(RE\d*|E\d|BL)\.(NS|BO)$/;
const rootOf = (ticker: string) => ticker.replace(/\.(NS|BO)$/, "");
const onNse = (row: MarketRow) => row.symbol.endsWith(".NS");
const nameOf = (row: MarketRow) => row.longName || row.shortName || "";

export function normalizeCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(ltd|limited|inc|incorporated|corp|corporation|plc|co)\b\.?/g, "")
    .replace(/[^a-z0-9]/g, "");
}

const near = (a: number, b: number) => Math.abs(a / b - 1) <= 0.1;

/** Same ticker on both exchanges, yet neither the name nor the value agrees. */
const strangers = (a: MarketRow, b: MarketRow) =>
  normalizeCompanyName(nameOf(a)) !== normalizeCompanyName(nameOf(b)) && !near(a.marketCap!, b.marketCap!);

/**
 * The row to read a company from. NSE, where the trading is. But after a bonus or split one exchange can keep the old
 * share count for a while and show half the value, so the larger count wins.
 */
function better(a: MarketRow, b: MarketRow): MarketRow {
  const [mine, theirs] = [a.sharesOutstanding ?? 0, b.sharesOutstanding ?? 0];
  if (mine > 0 && theirs > 0 && !near(mine, theirs)) return mine > theirs ? a : b;
  if (onNse(a) !== onNse(b)) return onNse(a) ? a : b;
  return a.symbol.length <= b.symbol.length ? a : b;
}

/** One entry for each company with a market value, largest first. */
export function pickCompanies(rows: MarketRow[], sectors: Map<string, string> = new Map()): { listing: Listing; row: MarketRow }[] {
  const usable = rows.filter((r) => /\.(NS|BO)$/.test(r.symbol) && (r.marketCap ?? 0) > 0 && nameOf(r) && !NOT_ORDINARY.test(r.symbol));
  const groups: MarketRow[][] = [];
  const byRoot = new Map<string, MarketRow[]>();
  const byName = new Map<string, MarketRow[]>();
  // NSE first, so that its company is the one to keep the plain symbol.
  for (const row of [...usable.filter(onNse), ...usable.filter((r) => !onNse(r))]) {
    const name = normalizeCompanyName(nameOf(row));
    const sameRoot = byRoot.get(rootOf(row.symbol));
    const group = (sameRoot && !strangers(sameRoot[0], row) ? sameRoot : undefined) ?? (name ? byName.get(name) : undefined);
    if (group) {
      group.push(row);
      continue;
    }
    const fresh = [row];
    groups.push(fresh);
    if (!sameRoot) byRoot.set(rootOf(row.symbol), fresh);
    if (name) byName.set(name, fresh);
  }

  const taken = new Set<string>();
  return groups
    .map((group) => {
      const row = group.reduce(better);
      const home = group.filter(onNse).reduce<MarketRow | null>((a, b) => (a ? better(a, b) : b), null) ?? row;
      const root = rootOf(home.symbol);
      const symbol = taken.has(root) ? home.symbol : root;
      taken.add(symbol);
      const sector = group.map((r) => sectors.get(r.symbol)).find(Boolean) ?? null;
      const previousName = group.map((r) => r.prevName).find(Boolean) ?? null;
      const listing: Listing = {
        symbol, yahooTicker: row.symbol, name: nameOf(home), previousName, sector,
        exchange: onNse(home) ? "NSE" : "BSE", marketCap: row.marketCap!,
      };
      return { listing, row };
    })
    .sort((a, b) => b.listing.marketCap - a.listing.marketCap);
}

/** Everyone worth Rs 500 Cr or more, and never fewer than the 2,000 largest. Takes them largest first. */
export function screened<T extends { listing: Listing }>(companies: T[]): T[] {
  return companies.filter(({ listing }, i) => i < MIN_COMPANIES || listing.marketCap >= MIN_MARKET_CAP);
}

/** Lower case, with every run of punctuation as one space: "Larsen & Toubro" and "larsen toubro" are the same. */
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

interface Entry {
  listing: Listing;
  symbol: string;
  name: string;
  previous: string;
}
export interface ListingIndex {
  entries: Entry[];
  /** For misspellings. Made on first use. */
  fuse: Fuse<Entry> | null;
}

export function buildIndex(listings: Listing[]): ListingIndex {
  const entries = [...listings]
    .sort((a, b) => b.marketCap - a.marketCap)
    .map((listing) => ({ listing, symbol: listing.symbol.toLowerCase(), name: ` ${words(listing.name)}`, previous: ` ${words(listing.previousName ?? "")}` }));
  return { entries, fuse: null };
}

/** The best matches first; among equals, the largest company. */
export function searchListings(index: ListingIndex, query: string, limit = 10): Listing[] {
  const asked = query.trim().toLowerCase().replace(/\.(ns|bo)$/, "");
  const phrase = words(asked);
  if (!phrase) return [];
  const joined = phrase.replaceAll(" ", ""); // "l&t" is LT
  const split = phrase.split(" ");
  const parts = split.length > 1 && split.every((w) => w.length > 1) ? split.map((w) => ` ${w}`) : [` ${phrase}`];
  const tiers: Listing[][] = [[], [], [], []];
  for (const { listing, symbol, name, previous } of index.entries) {
    const tier =
      symbol === asked || symbol === joined ? 0
      : symbol.startsWith(asked) || parts.every((p) => name.includes(p)) ? 1
      : parts.every((p) => previous.includes(p)) ? 2
      : phrase.length > 1 && (symbol.includes(asked) || name.includes(phrase)) ? 3
      : -1;
    if (tier >= 0) tiers[tier].push(listing);
  }
  const found = tiers.flat().slice(0, limit);
  if (found.length || phrase.length < 4) return found;
  index.fuse ??= new Fuse(index.entries, { keys: ["symbol", "name", "previous"], threshold: 0.3, ignoreLocation: false, distance: 40 });
  return index.fuse.search(phrase, { limit }).map((r) => r.item.listing);
}
