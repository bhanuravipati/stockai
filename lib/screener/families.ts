/**
 * The industry filter of a screen: Yahoo's 126 industries in families a person would name, and what matters in each.
 * The one place that says what the table, the charts, the ready screens and the 3D market show for a family. Pure and client-safe.
 */
import type { Question } from "./city";
import type { Own } from "./pictures";

/** The kind of business, as a shape that can be told from above, and how the guide names it. */
export const ROOFS = {
  pillars: "Temple front: banks, lenders, markets", chimneys: "Chimneys: metals", tanks: "Round tanks: chemicals", silos: "Silos: cement, paper", sawtooth: "Saw-tooth roof: machines, vehicles",
  sign: "Shop sign: food, fashion, retail", mast: "Mast: IT and software", cross: "Cross: medicine, hospitals", tower: "Cooling tower: power and gas", derrick: "Drilling rig: oil, gas, coal",
  gable: "House roof: real estate", frame: "Steel frame: construction", boxes: "Containers: transport, services", flag: "Flag: travel and media",
} as const;
export type Roof = keyof typeof ROOFS;

export interface Family {
  key: string;
  label: string;
  /** Yahoo's names, word for word. */
  industries: string[];
  /** How such a business makes money, in a line or two. */
  how: string;
  /** What specialists watch and our source does not have. */
  missing?: string;
  /** The five figures that tell the most: the strip, the table and the lines. */
  watch: string[];
  /** The market map: across, then up. */
  map: [string, string];
  /** The picture of its own. */
  own: Own;
  /** What stands on its roofs in the 3D market. */
  roof: Roof;
  /** What makes a building tall in the 3D market. */
  tall?: string;
  /** Banks and others judged by book value: no operating margin, stock or return on capital. */
  money?: boolean;
  /** Ready screens, which are also what the city is asked. */
  ideas: Question[];
}

/** `by` is what ranks the answers, best first; a minus after a key means lower is better. */
const idea = (label: string, query: string, by: string): Question => ({
  id: label.toLowerCase().replace(/[^a-z]+/g, "-"), label, query,
  by: by.split(" ").map((k) => (k.endsWith("-") ? { key: k.slice(0, -1), lower: true } : { key: k })),
});

export const FAMILIES: Family[] = [
  {
    key: "banks", label: "Banks", own: "stretch", roof: "pillars", money: true, tall: "totalAssets", industries: ["Banks - Regional", "Banks - Diversified"],
    how: "A bank earns the gap between what it pays savers and what borrowers pay it. It lends many times its own money, so small losses on loans hurt.",
    missing: "Bad loans (NPA), low-cost deposits (CASA) and capital strength are not in our data. Look for them in the results.",
    watch: ["interestMargin", "provisionsToLoans", "roa", "depositGrowth1y", "priceToBook"], map: ["priceToBook", "roe"],
    ideas: [
      idea("Good returns, fair price", "ROE > 13 AND P/B Ratio < 2", "roe priceToBook- roa"),
      idea("Growing without stretching", "Profit Growth (3Y) > 12 AND Assets / Equity < 12", "profitGrowth3y assetsToEquity- roa"),
      idea("Good margin, few bad loans", "Interest Margin > 3 AND Set Aside for Bad Loans < 0.8", "roa provisionsToLoans- interestMargin"),
      idea("Paying a good dividend", "Dividend Yield > 2 AND ROA > 0.8", "dividendYield roa payoutRatio-"),
    ],
  },
  {
    key: "lenders", label: "Lenders", own: "stretch", roof: "pillars", money: true, tall: "totalAssets", industries: ["Credit Services", "Mortgage Finance"],
    how: "They borrow from banks and the market and lend at a higher rate: home, vehicle, gold and small loans. What counts is the return left after bad loans.",
    missing: "Bad loans, loan growth and borrowing cost are not in our data. Look for them in the results.",
    watch: ["priceToBook", "roe", "roa", "assetsToEquity", "salesGrowth3y"], map: ["priceToBook", "roe"],
    ideas: [
      idea("Good returns, fair price", "ROE > 13 AND P/B Ratio < 2.5", "roe priceToBook- roa"),
      idea("Growing fast", "Sales Growth (3Y) > 20 AND Profit Growth (3Y) > 20", "profitGrowth3y salesGrowth3y roe"),
      idea("Stretched thin", "Assets / Equity > 5 AND ROA < 2", "assetsToEquity roa- roe-"),
    ],
  },
  {
    key: "markets", label: "Markets & insurance", own: "people", roof: "pillars", money: true, industries: ["Asset Management", "Capital Markets", "Financial Data & Stock Exchanges", "Financial Conglomerates", "Insurance Brokers", "Insurance - Diversified", "Insurance - Life", "Insurance - Property & Casualty", "Insurance - Reinsurance", "Insurance - Specialty", "Shell Companies"],
    how: "Fund houses, brokers and exchanges earn fees that rise and fall with the market. Insurers earn from premiums and from investing them.",
    missing: "Money managed, trading volumes and insurers' embedded value are not in our data.",
    watch: ["peRatio", "roe", "netMargin", "salesGrowth3y", "profitGrowth3y"], map: ["peRatio", "roe"],
    ideas: [
      idea("High margin, high return", "Net Margin > 30 AND ROE > 18", "roe netMargin peRatio-"),
      idea("Growing fast", "Sales Growth (3Y) > 20 AND Profit Growth (3Y) > 20", "profitGrowth3y salesGrowth3y roe"),
      idea("Cheaper than peers", "P/E vs Industry < -20 AND ROE > 12", "peVsIndustry- roe netMargin"),
    ],
  },
  {
    key: "it", label: "IT & software", own: "people", roof: "mast", tall: "employees", industries: ["Information Technology Services", "Software - Application", "Software - Infrastructure", "Internet Content & Information", "Electronic Gaming & Multimedia"],
    how: "They sell people's time or software. Few plants are needed, so margin, growth and cash tell most of the story.",
    missing: "New deals won, staff leaving and share of overseas clients are not in our data.",
    watch: ["operatingMargin", "salesGrowth3y", "roce", "cashToProfit3y", "peRatio"], map: ["salesGrowth3y", "operatingMargin"],
    ideas: [
      idea("Growth and margin together", "Rule of 40 > 40 AND Operating Margin > 15", "ruleOf40 operatingMargin salesGrowth3y"),
      idea("Profit that turns into cash", "Cash Flow / Profit (3Y) > 90 AND ROCE > 20", "cashToProfit3y roce debtorDays-"),
      idea("Slow to be paid", "Debtor Days > 100 AND Debtor Days Change (3Y) > 0", "debtorDays debtorDaysChange3y cashToProfit3y-"),
    ],
  },
  {
    key: "pharma", label: "Pharma", own: "loop", roof: "cross", industries: ["Drug Manufacturers - Specialty & Generic", "Drug Manufacturers - General", "Biotechnology"],
    how: "They make medicines and their ingredients. A high gross margin points to products that are hard to copy; plain generics fight on price.",
    missing: "Drug approvals, plant inspections and research spending are not in our data.",
    watch: ["grossMargin", "operatingMargin", "salesGrowth3y", "roce", "inventoryDays"], map: ["salesGrowth3y", "grossMargin"],
    ideas: [
      idea("Strong products, growing", "Gross Margin > 55 AND Sales Growth (3Y) > 12", "grossMargin salesGrowth3y operatingMargin"),
      idea("Margins turning up", "Operating Margin Change (1Y) > 2 AND Gross Margin Change (1Y) > 0", "marginChange1y grossMarginChange1y operatingMargin"),
      idea("Stock piling up", "Inventory Days > 200 AND Inventory Days Change (3Y) > 30", "inventoryDays inventoryDaysChange3y cashToProfit3y-"),
    ],
  },
  {
    key: "health", label: "Hospitals & devices", own: "interest", roof: "cross", industries: ["Medical Care Facilities", "Diagnostics & Research", "Medical Devices", "Medical Instruments & Supplies", "Medical Distribution", "Health Information Services", "Healthcare Plans", "Pharmaceutical Retailers"],
    how: "Hospitals spend first on buildings and machines, then earn as beds fill. Labs and device makers need less money to grow.",
    missing: "Beds, how full they are and income per bed are not in our data.",
    watch: ["ebitdaMargin", "salesGrowth3y", "roce", "netDebtToEbitda", "evToEbitda"], map: ["evToEbitda", "roce"],
    ideas: [
      idea("Growing with good returns", "Sales Growth (3Y) > 15 AND ROCE > 15", "roce salesGrowth3y ebitdaMargin"),
      idea("Adding new capacity", "Work in Progress / Net Block > 10 AND Sales Growth (3Y) > 8", "capitalWorkToNetBlock salesGrowth3y netDebtToEbitda-"),
      idea("Heavy debt", "Net Debt / EBITDA > 2", "netDebtToEbitda interestCover- roce-"),
    ],
  },
  {
    key: "metals", label: "Steel & metals", own: "cycle", roof: "chimneys", industries: ["Steel", "Aluminum", "Copper", "Gold", "Silver", "Coking Coal", "Metal Fabrication", "Other Industrial Metals & Mining", "Other Precious Metals & Mining"],
    how: "Prices are set by the world market, so profit swings in cycles. Low debt and a margin that holds in bad years matter more than one good year.",
    missing: "Tonnes sold and profit per tonne are not in our data.",
    watch: ["evToEbitda", "netDebtToEbitda", "operatingMargin", "lowestMargin4y", "roce3y"], map: ["evToEbitda", "netDebtToEbitda"],
    ideas: [
      idea("Holds up in bad years", "Lowest Operating Margin (4Y) > 7 AND Debt / Equity < 0.5", "lowestMargin4y roce3y debtToEquity-"),
      idea("Building new capacity", "Work in Progress / Net Block > 25 AND Debt / Equity < 1", "capitalWorkToNetBlock salesGrowth3y debtToEquity-"),
      idea("Strained by debt", "Net Debt / EBITDA > 3 AND Interest Coverage < 3", "netDebtToEbitda interestCover- lowestMargin4y-"),
    ],
  },
  {
    key: "chemicals", label: "Chemicals", own: "cycle", roof: "tanks", industries: ["Specialty Chemicals", "Chemicals", "Agricultural Inputs"],
    how: "Special chemicals sell on know-how, bulk ones on price. Watch the margin through the cycle and whether new plants earn their keep.",
    missing: "Selling prices, raw material costs and how full the plants run are not in our data.",
    watch: ["operatingMargin", "marginChange3y", "roce", "capitalWorkToNetBlock", "evToEbitda"], map: ["evToEbitda", "roce"],
    ideas: [
      idea("Special, not bulk", "Gross Margin > 40 AND ROCE > 18", "roce grossMargin operatingMargin"),
      idea("Margins coming back", "Operating Margin Change (1Y) > 1.5 AND Operating Margin Change (3Y) < 0", "marginChange1y quarterlyMarginChange1y roce"),
      idea("Building new capacity", "Work in Progress / Net Block > 25 AND Debt / Equity < 1", "capitalWorkToNetBlock salesGrowth3y debtToEquity-"),
    ],
  },
  {
    key: "materials", label: "Cement, paper & packaging", own: "cycle", roof: "silos", industries: ["Building Materials", "Building Products & Equipment", "Paper & Paper Products", "Lumber & Wood Production", "Packaging & Containers"],
    how: "Heavy goods sold close to the plant. Fuel and freight decide the margin, and new plants cost a great deal before they earn.",
    missing: "Tonnes sold, profit per tonne and fuel cost are not in our data.",
    watch: ["evToEbitda", "ebitdaMargin", "netDebtToEbitda", "roce", "capitalWorkToNetBlock"], map: ["evToEbitda", "ebitdaMargin"],
    ideas: [
      idea("Good margin, low debt", "EBITDA Margin > 15 AND Net Debt / EBITDA < 1", "ebitdaMargin roce netDebtToEbitda-"),
      idea("Building new capacity", "Work in Progress / Net Block > 20 AND Net Debt / EBITDA < 3", "capitalWorkToNetBlock salesGrowth3y netDebtToEbitda-"),
      idea("Cheap on its plants", "EV / EBITDA < 9 AND ROCE > 10", "evToEbitda- roce debtToEquity-"),
    ],
  },
  {
    key: "auto", label: "Auto & parts", own: "loop", roof: "sawtooth", industries: ["Auto Manufacturers", "Auto Parts", "Auto & Truck Dealerships", "Recreational Vehicles"],
    how: "Makers and their suppliers follow vehicle sales. Those who add more parts to each vehicle, or sell abroad, grow faster than the market.",
    missing: "Vehicles sold, share of exports and electric vehicle orders are not in our data.",
    watch: ["salesGrowth3y", "operatingMargin", "roce", "fixedAssetTurnover", "peRatio"], map: ["salesGrowth3y", "roce"],
    ideas: [
      idea("Growing with good returns", "Sales Growth (3Y) > 12 AND ROCE > 20", "roce salesGrowth3y operatingMargin"),
      idea("Margins turning up", "Operating Margin Change (1Y) > 1 AND Quarterly Margin Change (1Y) > 1", "marginChange1y quarterlyMarginChange1y salesGrowth1y"),
      idea("Building new capacity", "Work in Progress / Net Block > 15 AND Sales Growth (3Y) > 10", "capitalWorkToNetBlock salesGrowth3y debtToEquity-"),
    ],
  },
  {
    key: "machines", label: "Machines & electronics", own: "loop", roof: "sawtooth", industries: ["Specialty Industrial Machinery", "Electrical Equipment & Parts", "Farm & Heavy Construction Machinery", "Aerospace & Defense", "Tools & Accessories", "Pollution & Treatment Controls", "Business Equipment & Supplies", "Electronic Components", "Communication Equipment", "Computer Hardware", "Consumer Electronics", "Electronics & Computer Distribution", "Scientific & Technical Instruments", "Semiconductors", "Semiconductor Equipment & Materials", "Solar"],
    how: "They build to order for factories, power, defence and electronics. Growth is easy to see; the hard part is being paid on time.",
    missing: "Order books are not in our data. Companies often give them in their results.",
    watch: ["salesGrowth3y", "operatingMargin", "roce", "workingCapitalDays", "peRatio"], map: ["salesGrowth3y", "roce"],
    ideas: [
      idea("Growing with good returns", "Sales Growth (3Y) > 20 AND ROCE > 22", "roce salesGrowth3y cashToProfit3y"),
      idea("Profit that turns into cash", "Cash Flow / Profit (3Y) > 80 AND ROCE > 18", "cashToProfit3y roce workingCapitalDays-"),
      idea("Growing but not paid", "Sales Growth (3Y) > 15 AND Cash Flow / Profit (3Y) < 30", "debtorDays cashToProfit3y- salesGrowth3y"),
    ],
  },
  {
    key: "construction", label: "Construction & groups", own: "interest", roof: "frame", industries: ["Engineering & Construction", "Infrastructure Operations", "Conglomerates", "Industrial Distribution"],
    how: "They win contracts for roads, power lines and buildings and are paid in stages. Thin margins mean late payment or interest can eat the profit.",
    missing: "Order books and claims waiting to be paid are not in our data.",
    watch: ["operatingMargin", "debtorDays", "interestCover", "debtToEquity", "salesGrowth3y"], map: ["debtorDays", "operatingMargin"],
    ideas: [
      idea("Growing on little debt", "Sales Growth (3Y) > 12 AND Debt / Equity < 0.5", "salesGrowth3y roce debtToEquity-"),
      idea("Paid on time", "Debtor Days < 80 AND Cash Flow / Profit (3Y) > 70", "cashToProfit3y debtorDays- operatingMargin"),
      idea("Strained by interest", "Interest Coverage < 2 AND Debt / Equity > 0.8", "interestCover- debtToEquity operatingMargin-"),
    ],
  },
  {
    key: "realestate", label: "Real estate", own: "interest", roof: "gable", industries: ["Real Estate - Development", "Real Estate - Diversified", "Real Estate Services", "REIT - Office", "REIT - Retail", "REIT - Industrial", "REIT - Diversified"],
    how: "Builders collect from buyers over years and book the sale when homes are handed over, so sales jump about. Trusts (REITs) live on rent.",
    missing: "Homes sold this year (pre-sales), unsold homes and land owned are not in our data.",
    watch: ["priceToBook", "debtToEquity", "operatingMargin", "inventoryDays", "cashToProfit3y"], map: ["priceToBook", "debtToEquity"],
    ideas: [
      idea("Low debt, making money", "Debt / Equity < 0.4 AND ROE > 10", "roe debtToEquity- operatingMargin"),
      idea("Close to book value", "P/B Ratio < 2 AND Net Income > 0", "priceToBook- debtToEquity- roe"),
      idea("Heavy debt", "Debt / Equity > 0.8 AND Interest Coverage < 3", "debtToEquity interestCover- roe-"),
    ],
  },
  {
    key: "power", label: "Power & gas", own: "interest", roof: "tower", tall: "netBlock", industries: ["Utilities - Regulated Electric", "Utilities - Regulated Gas", "Utilities - Renewable", "Utilities - Independent Power Producers", "Utilities - Diversified", "Utilities - Regulated Water", "Waste Management"],
    how: "Large plants built on borrowed money, paid back over decades of steady income. Watch that profit covers the interest and that new plants get finished.",
    missing: "Megawatts, plant use and the price agreed for power are not in our data.",
    watch: ["debtToEquity", "interestCover", "capitalWorkToNetBlock", "evToEbitda", "roe"], map: ["debtToEquity", "interestCover"],
    ideas: [
      idea("Debt well covered", "Interest Coverage > 4 AND ROE > 12", "interestCover roe debtToEquity-"),
      idea("Building new plants", "Work in Progress / Net Block > 15 AND Interest Coverage > 1.5", "capitalWorkToNetBlock interestCover netBlockGrowth3y"),
      idea("Strained by interest", "Interest Coverage < 2 AND Debt / Equity > 1", "interestCover- debtToEquity roe-"),
    ],
  },
  {
    key: "energy", label: "Oil, gas & coal", own: "cycle", roof: "derrick", industries: ["Oil & Gas E&P", "Oil & Gas Equipment & Services", "Oil & Gas Integrated", "Oil & Gas Midstream", "Oil & Gas Refining & Marketing", "Oil & Gas Drilling", "Thermal Coal", "Uranium"],
    how: "Producers gain when oil or coal prices rise; refiners and fuel sellers earn a thin gap that can vanish. The large state-owned ones often pay good dividends.",
    missing: "Refining margin, output and reserves are not in our data.",
    watch: ["evToEbitda", "dividendYield", "roce3y", "debtToEquity", "lowestMargin4y"], map: ["evToEbitda", "roce3y"],
    ideas: [
      idea("Paying a good dividend", "Dividend Yield > 3 AND Debt / Equity < 1", "dividendYield payoutRatio- roce3y"),
      idea("Good through the cycle", "Average ROCE (3Y) > 15 AND Lowest Operating Margin (4Y) > 4", "roce3y lowestMargin4y debtToEquity-"),
      idea("Cheap on earnings", "EV / EBITDA < 8 AND ROCE > 10", "evToEbitda- roce dividendYield"),
    ],
  },
  {
    key: "food", label: "Food & daily goods", own: "loop", roof: "sign", industries: ["Packaged Foods", "Confectioners", "Farm Products", "Food Distribution", "Beverages - Brewers", "Beverages - Non-Alcoholic", "Beverages - Wineries & Distilleries", "Household & Personal Products", "Tobacco", "Discount Stores", "Grocery Stores"],
    how: "Small things bought again and again. Strong brands can raise prices, get paid before they pay suppliers, and need little money to grow.",
    missing: "Growth in units sold and number of shops reached are not in our data.",
    watch: ["grossMargin", "salesGrowth3y", "roce", "cashCycle", "peRatio"], map: ["peRatio", "roce"],
    ideas: [
      idea("Strong brands", "Gross Margin > 40 AND ROCE > 25", "roce grossMargin cashCycle-"),
      idea("Growing at a fair price", "Sales Growth (3Y) > 12 AND P/E Ratio < 35", "salesGrowth3y profitGrowth3y peRatio-"),
      idea("Cash tied up", "Cash Conversion Cycle > 180", "cashCycle inventoryDays roce-"),
    ],
  },
  {
    key: "brands", label: "Fashion, home & retail", own: "loop", roof: "sign", industries: ["Textile Manufacturing", "Apparel Manufacturing", "Apparel Retail", "Footwear & Accessories", "Luxury Goods", "Furnishings, Fixtures & Appliances", "Department Stores", "Specialty Retail", "Home Improvement Retail", "Internet Retail", "Personal Services"],
    how: "Clothes, jewellery, appliances and shops. Money sits in stock, so how fast it sells matters as much as the margin.",
    missing: "Sales in shops open for a year and number of shops are not in our data.",
    watch: ["inventoryDays", "grossMargin", "salesGrowth3y", "roce", "peRatio"], map: ["inventoryDays", "roce"],
    ideas: [
      idea("Sells fast, earns well", "Inventory Days < 90 AND ROCE > 18", "roce inventoryDays- salesGrowth3y"),
      idea("Growing fast", "Sales Growth (3Y) > 20 AND Profit Growth (3Y) > 20", "salesGrowth3y profitGrowth3y roce"),
      idea("Stock piling up", "Inventory Days > 150 AND Inventory Days Change (3Y) > 10", "inventoryDays inventoryDaysChange3y roce-"),
    ],
  },
  {
    key: "leisure", label: "Travel & media", own: "interest", roof: "flag", industries: ["Lodging", "Resorts & Casinos", "Restaurants", "Travel Services", "Leisure", "Gambling", "Entertainment", "Broadcasting", "Publishing", "Advertising Agencies", "Telecom Services"],
    how: "Hotels, restaurants, media and telecom carry large fixed costs. Once these are paid, each extra customer is mostly profit, and the reverse in a bad year.",
    missing: "Room rates, how full hotels are and income per user are not in our data.",
    watch: ["ebitdaMargin", "salesGrowth3y", "evToEbitda", "netDebtToEbitda", "roce"], map: ["evToEbitda", "ebitdaMargin"],
    ideas: [
      idea("High margin, low debt", "EBITDA Margin > 25 AND Net Debt / EBITDA < 1", "ebitdaMargin roce netDebtToEbitda-"),
      idea("Growing fast", "Sales Growth (3Y) > 15 AND ROCE > 12", "salesGrowth3y roce ebitdaMargin"),
      idea("Losing strength", "Relative Strength < 30 AND Quarterly Margin Change (1Y) < 0", "relativeStrength- aboveAvg200- quarterlyMarginChange1y-"),
    ],
  },
  {
    key: "transport", label: "Transport & services", own: "people", roof: "boxes", industries: ["Integrated Freight & Logistics", "Marine Shipping", "Railroads", "Airlines", "Airports & Air Services", "Trucking", "Rental & Leasing Services", "Security & Protection Services", "Specialty Business Services", "Consulting Services", "Staffing & Employment Services", "Education & Training Services"],
    how: "Some own ships, trains and planes, which are costly and must be kept full. Others only arrange the work and need little money of their own.",
    missing: "Freight rates and how full ships and planes run are not in our data.",
    watch: ["ebitdaMargin", "fixedAssetTurnover", "roce", "netDebtToEbitda", "salesGrowth3y"], map: ["fixedAssetTurnover", "roce"],
    ideas: [
      idea("Growing with good returns", "Sales Growth (3Y) > 12 AND ROCE > 18", "roce salesGrowth3y cashToProfit3y"),
      idea("Little debt, good cash", "Debt / Equity < 0.3 AND Cash Flow / Profit (3Y) > 80", "cashToProfit3y roce debtToEquity-"),
      idea("Heavy debt", "Net Debt / EBITDA > 2.5", "netDebtToEbitda interestCover- roce-"),
    ],
  },
];

const HOME = new Map(FAMILIES.flatMap((f) => f.industries.map((i) => [i, f] as const)));
/** Undefined for an industry Yahoo adds one day. */
export const familyOf = (industry: string) => HOME.get(industry);

const BY_KEY = new Map(FAMILIES.map((f) => [f.key, f]));

/* ---- What is chosen ---- */

/** Families, and the industries inside them it was narrowed to. Nothing chosen is the whole market. */
export interface Choice { families: Family[]; only: string[] }

/** From the page's address: `in=metals,power` and `only=Steel|Copper`. What cannot be read is left out, so an old link still opens. */
export function readChoice(families: string | null | undefined, only: string | null | undefined): Choice {
  const chosen = [...new Set((families ?? "").split(","))].flatMap((k) => BY_KEY.get(k) ?? []);
  return { families: chosen, only: [...new Set((only ?? "").split("|"))].filter((name) => chosen.some((f) => f.industries.includes(name))) };
}
export const writeChoice = ({ families, only }: Choice) => ({ in: families.map((f) => f.key).join(",") || null, only: only.join("|") || null });

/** After a click on a family. One at a time, a second click on it lets everybody in again. */
export function withFamily({ families, only }: Choice, family: Family, several: boolean): Choice {
  const has = families.includes(family);
  const next = several ? (has ? families.filter((f) => f !== family) : [...families, family]) : has && families.length === 1 ? [] : [family];
  return { families: next, only: only.filter((name) => next.some((f) => f.industries.includes(name))) };
}
/** After a click on one industry: narrows a chosen family to it, or opens the family it belongs to. */
export function withIndustry(choice: Choice, name: string, several: boolean): Choice {
  const family = familyOf(name);
  if (!family) return choice;
  const { families, only } = choice.families.includes(family) ? choice : withFamily(choice, family, several);
  return { families, only: only.includes(name) ? only.filter((o) => o !== name) : [...only, name] };
}

/** The same as part of a request. */
export function choiceQuery(choice: Choice): string {
  return Object.entries(writeChoice(choice)).map(([key, value]) => (value ? `&${key}=${encodeURIComponent(value)}` : "")).join("");
}

/** Null for the whole market. A family nobody narrowed counts whole, beside one that was. */
export function industriesIn({ families, only }: Choice): Set<string> | null {
  if (!families.length) return null;
  return new Set(families.flatMap((f) => { const some = f.industries.filter((i) => only.includes(i)); return some.length ? some : f.industries; }));
}
export const nameOf = ({ families, only }: Choice) => families.map((f) => { const some = f.industries.filter((i) => only.includes(i)); return some.length && some.length < 3 ? some.join(", ") : f.label; }).join(" and ");

/** Whose figures the page is laid out by. Several that are judged alike follow the first; otherwise the usual ones, which fit all. */
export const leadOf = ({ families }: Choice): Family | null => (families.length === 1 || (families.length > 1 && families.every((f) => f.money)) ? families[0] : null);

/* ---- What follows from it ---- */

export interface Side { key: string; name: string; lower?: boolean }
const SIDES: Side[] = [
  { key: "roe", name: "Returns" },
  { key: "profitGrowth3y", name: "Profit growth" },
  { key: "salesGrowth3y", name: "Sales growth" },
  { key: "relativeStrength", name: "Price strength" },
  { key: "debtToEquity", name: "Low debt", lower: true },
  { key: "peRatio", name: "Cheap", lower: true },
];
/** A bank's debt is its trade, so it is judged by how far its own money is stretched, and its price by book value. */
const MONEY_SIDES: Side[] = [...SIDES.slice(0, 4), { key: "assetsToEquity", name: "Not stretched", lower: true }, { key: "priceToBook", name: "Cheap", lower: true }];
export const sidesOf = (lead: Family | null) => (lead?.money ? MONEY_SIDES : SIDES);

const LINES = ["roce", "peRatio", "salesGrowth3y", "profitGrowth3y", "debtToEquity", "return1y"];
export const linesOf = (lead: Family | null) => (lead ? [...lead.watch, "return1y"] : LINES);

/** The board a person starts from. */
export function boardOf(lead: Family): string {
  const [x, y] = lead.map;
  /** What its first ready screen ranks by: a strength, where the map may show a weakness. */
  const best = lead.ideas[0].by[0].key;
  const rest = lead.watch.filter((k) => k !== x);
  const second = lead.industries.length > 2 ? `industries:4x2:${best}` : `top:4x2:${rest.find((k) => k !== best)}`;
  return [`map:8x2:${x}:${y}`, `top:4x2:${best}`, `own:8x2:${lead.own}`, second, ...rest.slice(0, 3).map((k) => `spread:4x1:${k}`), "heat:12x2:return1y"].join(",");
}

/** Usual figures to set several families side by side; every business has them. */
export const SHARED = ["peRatio", "priceToBook", "roe", "salesGrowth3y", "return1y"];
export const watchOf = (choice: Choice) => leadOf(choice)?.watch ?? SHARED;

/** A screen with one more condition. An OR is put in brackets, or the condition would join only its last part. */
export const withCondition = (query: string, condition: string) => {
  const now = query.trim();
  return !now || now === EVERYONE ? condition : `${/\bor\b/i.test(now) ? `(${now})` : now} AND ${condition}`;
};
/** The screen that lets everyone in, for when only an industry was chosen. */
export const EVERYONE = "Market Cap > 0";
