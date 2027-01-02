/** What the four corners of the map say. Always against the middle company shown, so never "cheap", only "cheaper". */
import type { PeerColumnDef } from "@/lib/peer-columns";

interface Words { keys: string[]; less: string; more: string }
const WORDS: Words[] = [
  { keys: ["peRatio", "forwardPE", "priceToBook", "priceToSales", "evToEbitda"], less: "cheaper", more: "dearer" },
  { keys: ["roce", "roce3y", "roe", "roa"], less: "earns less", more: "earns more" },
  { keys: ["salesGrowth1y", "salesGrowth3y", "profitGrowth1y", "profitGrowth3y"], less: "grows slower", more: "grows faster" },
  { keys: ["grossMargin", "operatingMargin", "ebitdaMargin", "netMargin"], less: "keeps less of its sales", more: "keeps more of its sales" },
  { keys: ["debtToEquity", "netDebtToEbitda"], less: "less debt", more: "more debt" },
  { keys: ["marketCap"], less: "smaller", more: "larger" },
  { keys: ["return1y"], less: "price did worse", more: "price did better" },
];

/** `right` and `top` say which corner. */
export function cornerText(x: PeerColumnDef, y: PeerColumnDef, right: boolean, top: boolean): string {
  const [a, b] = [x, y].map((c) => WORDS.find((w) => w.keys.includes(c.key)));
  // Two metrics of one kind need their names, or a corner would say "cheaper, dearer".
  const say = (column: PeerColumnDef, words: Words | undefined, more: boolean) => (words && a !== b ? words[more ? "more" : "less"] : `${more ? "higher" : "lower"} ${column.label}`);
  const text = `${say(x, a, right)}, ${say(y, b, top)}`;
  return text[0].toUpperCase() + text.slice(1);
}
