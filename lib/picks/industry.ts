import { median } from "@/lib/sentiment/numbers";

const MIN_PEERS = 5;

interface Row { symbol: string; industry: string | null; sector: string | null; peRatio: number | null; priceToBook: number | null }

/** The usual P/E and P/B among a company's industry; its sector when the industry is too small to say. */
export function industryMedians(rows: Row[], company: { symbol: string; industry: string | null; sector: string | null }) {
  const others = rows.filter((r) => r.symbol !== company.symbol);
  const middle = (key: "peRatio" | "priceToBook"): number | null => {
    for (const group of ["industry", "sector"] as const) {
      if (!company[group]) continue;
      const values = others.flatMap((r) => (r[group] === company[group] && r[key] !== null && r[key] > 0 ? [r[key]] : []));
      if (values.length >= MIN_PEERS) return median(values);
    }
    return null;
  };
  return { pe: middle("peRatio"), pb: middle("priceToBook") };
}
