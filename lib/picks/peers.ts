/** What similar companies say a share is worth, from the market snapshot. Pure, no AI. */
import { trustedPb } from "@/lib/money";
import { isFinancial } from "@/lib/portfolio/figures";
import { median } from "@/lib/sentiment/numbers";
import type { PeerFetchResult } from "@/lib/yfinance";
import { rankUniverse } from "./rank";
import type { Leader, View } from "./score-types";

const MIN_OTHERS = 3;
const TOP = 5;
/** The app's usual weights without the one for being cheap, which would make "expensive beside the best" true by design. */
const BEST = { quality: 35, growth: 25, value: 0, safety: 15 };

type Measure = "earnings" | "enterprise" | "book";
const NAMES: Record<Measure, string> = { earnings: "P/E", enterprise: "EV/EBITDA", book: "P/B" };

const positive = (n: number | undefined): number | null => (n !== undefined && Number.isFinite(n) && n > 0 ? n : null);
const measuresFor = (company: PeerFetchResult): Measure[] => ["earnings", isFinancial(company.sector) ? "book" : "enterprise"];

/** From its parts where they are known: Yahoo's own ratio divides rupees by dollars for companies such as Infosys. */
function evToEbitda({ enterpriseValue, ebitda, evToEbitda: given }: PeerFetchResult): number | null {
  const [whole, earned] = [positive(enterpriseValue), positive(ebitda)];
  return whole !== null && earned !== null ? whole / earned : positive(given);
}

/** `past`: compare past earnings with past earnings, when the company has no forecast. */
function multiple(company: PeerFetchResult, measure: Measure, past: boolean): number | null {
  if (measure === "enterprise") return evToEbitda(company);
  if (measure === "book") return positive(trustedPb(company));
  return positive(past ? company.peRatio : company.forwardPE);
}

/** Fair price over price, by one measure, or null. */
function ratio(company: PeerFetchResult, mine: number, usual: number, measure: Measure): number | null {
  if (measure !== "enterprise") return usual / mine;
  const [value, whole] = [positive(company.marketCap), positive(company.enterpriseValue)];
  if (value === null || whole === null) return null;
  const debt = whole - value; // owed to lenders first, whatever the business is worth
  return positive(((whole * usual) / mine - debt) / value);
}

function compare(company: PeerFetchResult, others: PeerFetchResult[]) {
  const past = positive(company.forwardPE) === null;
  const used = new Set<string>();
  const found = measuresFor(company).flatMap((measure) => {
    const mine = multiple(company, measure, past);
    const known = others.flatMap((o) => { const value = multiple(o, measure, past); return value === null ? [] : [{ symbol: o.symbol, value }]; });
    const theirs = known.map((k) => k.value);
    if (mine === null || theirs.length < MIN_OTHERS) return [];
    const usual = median(theirs);
    const r = ratio(company, mine, usual, measure);
    const name = measure === "earnings" ? `P/E on ${past ? "past" : "expected"} earnings` : NAMES[measure];
    if (r === null) return [];
    known.forEach((k) => used.add(k.symbol));
    return [{ ratio: r, text: `${name} ${mine.toFixed(1)} against ${usual.toFixed(1)}` }];
  });
  return found.length ? { ratio: median(found.map((f) => f.ratio)), text: found.map((f) => f.text).join("; "), used } : null;
}

export function peerViews(symbol: string, rows: PeerFetchResult[]): { industry: View | null; leaders: View | null; top: Leader[] } {
  const company = rows.find((r) => r.symbol === symbol);
  const price = positive(company?.price);
  if (!company || price === null || !company.industry) return { industry: null, leaders: null, top: [] };

  const others = rows.filter((r) => r !== company);
  const industry = others.filter((r) => r.industry === company.industry);
  const near = compare(company, industry);
  const wide = near ? null : compare(company, others.filter((r) => company.sector && r.sector === company.sector));
  const found = near ?? wide;

  const best = rankUniverse(rows, BEST)
    .filter(({ company: c, score }) => c !== company && c.industry === company.industry && score !== null && (c.netIncome ?? 0) > 0)
    .sort((a, b) => b.score! - a.score! || (b.company.marketCap ?? 0) - (a.company.marketCap ?? 0))
    .slice(0, TOP)
    .map((r) => r.company);
  const compared = compare(company, best);
  // The same companies give the same answer, which must not count as a second opinion.
  const beside = compared && near && compared.used.size === near.used.size ? null : compared;
  const table = [company, ...best];

  return {
    industry: found && { id: "industry", price: price * found.ratio, basis: `${found.text} for ${near ? `the ${near.used.size} others in its industry` : "its sector, as too few in its industry can be compared"}.` },
    leaders: beside && { id: "leaders", price: price * beside.ratio, basis: `${beside.text} for the ${beside.used.size} best-ranked others.` },
    top: best.map((c) => {
      const against = compare(c, table.filter((t) => t !== c));
      return {
        symbol: c.symbol, name: c.name, forwardPe: positive(c.forwardPE) ?? positive(c.peRatio),
        evToEbitda: isFinancial(c.sector) ? null : evToEbitda(c), gap: against && Math.round((against.ratio - 1) * 1e9) / 1e9,
      };
    }),
  };
}
