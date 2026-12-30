/**
 * How each industry is to be read: what its costs are called, which one decides who wins, and how it is valued. The one place such knowledge
 * lives. No number is written here: "usual" is always the middle of the companies of the same kind. Pure and client-safe.
 */
import { familyOf, FAMILIES } from "../screener/families";

/** The places ₹100 stops at. `badLoans` is for banks and lenders only. */
export type Stop = "interest" | "running" | "badLoans" | "wear" | "tax" | "kept";
export interface Playbook {
  key: string;
  label: string;
  /** What one of them is called, and several. */
  one: string; many: string;
  /** Where the ₹100 comes from. */
  from: string;
  /** What its costs are called here, where the usual words do not fit. */
  words?: Partial<Record<Stop, string>>;
  /** The stop that tells most in this trade, and why. */
  look: Stop; why: string;
  /** How such a company is priced, and what misleads. */
  value: string;
  /** Laid out as a bank: savers first, and bad loans. */
  bank?: boolean;
}

const WORDS: Record<Stop, string> = { interest: "Interest on loans", running: "Running costs", badLoans: "Bad loans", wear: "Wear of machines and buildings", tax: "Tax", kept: "Kept as profit" };
const SALES: Stop[] = ["running", "wear", "interest", "tax", "kept"];
const BANK: Stop[] = ["interest", "running", "badLoans", "tax", "kept"];
export const stopsFor = (book: Playbook) => (book.bank ? BANK : SALES);
export const wordFor = (book: Playbook, stop: Stop) => book.words?.[stop] ?? WORDS[stop];

type Told = Omit<Playbook, "key" | "label">;
/** By family. */
const BY_FAMILY: Record<string, Told> = {
  banks: {
    one: "bank", many: "banks", from: "Interest from borrowers, and fees", bank: true, look: "interest",
    words: { interest: "Paid to savers", running: "Staff and branches", badLoans: "Set aside for bad loans" },
    why: "Cheap deposits decide who wins. A bank that pays savers less can keep more, or lend to safer people.",
    value: "Priced on book value (P/B) beside ROE. P/E misleads when money set aside for bad loans jumps.",
  },
  lenders: {
    one: "lender", many: "lenders", from: "Interest from borrowers, and fees", bank: true, look: "badLoans",
    words: { interest: "Paid to banks and bond holders", running: "Staff and branches", badLoans: "Set aside for bad loans" },
    why: "They lend to people banks turn away, at higher rates. Those rates only pay if the loans come back.",
    value: "Priced on book value (P/B) beside ROE, like banks.",
  },
  markets: {
    one: "company", many: "companies", from: "Fees, commissions and trading", look: "running", words: { running: "Staff, technology and other costs" },
    why: "More customers cost little extra, so the best keep a large share. The income falls when markets do.",
    value: "Priced on P/E, with care: profit at the top of a market boom does not last.",
  },
  it: {
    one: "company", many: "companies", from: "Clients' fees", look: "running", words: { running: "People, offices and other costs", wear: "Wear of computers and offices" },
    why: "People are the factory. There is little to wear out and hardly any loans, so pay and prices decide what is kept.",
    value: "Priced on P/E, beside growth.",
  },
  pharma: {
    one: "company", many: "companies", from: "Medicines sold", look: "running", words: { running: "Ingredients, staff, research, selling" },
    why: "Own brands and hard-to-make medicines sell for far more than they cost. Simple copies do not.",
    value: "Priced on P/E. One year with a big launch is not a usual year.",
  },
  health: {
    one: "company", many: "companies", from: "Patients, tests and devices", look: "wear", words: { running: "Doctors, medicines, other costs", wear: "Wear of buildings and equipment" },
    why: "Buildings and equipment cost the same with empty beds. New hospitals keep little until they fill.",
    value: "Often priced on EV/EBITDA, as new buildings hold the profit down for years.",
  },
  metals: {
    one: "company", many: "companies", from: "Metal sold", look: "running", words: { running: "Ore, coal, power and staff", wear: "Wear of furnaces and mines" },
    why: "The world sets the price and costs hardly move, so the share kept swings. Look at the worst year as well as the best.",
    value: "Priced on EV/EBITDA over good and bad years. P/E looks cheapest at the very top.",
  },
  chemicals: {
    one: "company", many: "companies", from: "Chemicals sold", look: "running", words: { running: "Raw materials, power and staff", wear: "Wear of plants" },
    why: "Raw materials take most of it. Those with something hard to copy can raise prices when costs rise.",
    value: "Priced on P/E or EV/EBITDA, over several years.",
  },
  materials: {
    one: "company", many: "companies", from: "Cement, paper and other goods sold", look: "running", words: { running: "Fuel, freight, materials and staff", wear: "Wear of plants" },
    why: "Heavy goods that all look alike: whoever makes and moves them cheapest keeps most.",
    value: "Priced on EV/EBITDA, and on the cost of building the same plant.",
  },
  auto: {
    one: "company", many: "companies", from: "Vehicles and parts sold", look: "running", words: { running: "Parts, metal and staff", wear: "Wear of factories" },
    why: "Little is left of each vehicle, so a small change in costs changes the profit a lot.",
    value: "Priced on P/E over a whole cycle of good and bad years.",
  },
  machines: {
    one: "company", many: "companies", from: "Machines and orders delivered", look: "running", words: { running: "Parts, metal and staff", wear: "Wear of factories" },
    why: "Skill shows in what is left after parts and staff. Profit on paper still has to be paid by the customer.",
    value: "Priced on P/E, once you know the profit arrives as cash.",
  },
  construction: {
    one: "company", many: "companies", from: "Projects and services", look: "interest", words: { running: "Materials, labour and contractors", wear: "Wear of equipment and roads" },
    why: "Customers often pay late, and loans fill the gap. Interest then eats a thin profit.",
    value: "Priced on P/E when profit arrives as cash. Groups are priced part by part.",
  },
  realestate: {
    one: "company", many: "companies", from: "Homes and rents", look: "interest", words: { running: "Land, building and selling", wear: "Wear of buildings" },
    why: "Land is bought years before a home is sold. With loans, every year of waiting costs interest.",
    value: "Priced on the worth of its land and projects. Sales in one year depend on which homes were handed over.",
  },
  power: {
    one: "company", many: "companies", from: "Power and gas sold", look: "interest", words: { running: "Fuel, buying power, upkeep", wear: "Wear of plants and lines" },
    why: "Plants are built with loans and paid back over decades. Wear and interest matter more than staff.",
    value: "Priced on book value and EV/EBITDA, beside the return it is allowed to earn.",
  },
  energy: {
    one: "company", many: "companies", from: "Oil, gas and coal sold", look: "running", words: { running: "Crude oil, digging, duties and staff", wear: "Wear of wells and refineries" },
    why: "Refiners pass most of it on for crude oil. Those that own the oil or coal keep far more, while prices are high.",
    value: "Priced on EV/EBITDA and dividends over good and bad years.",
  },
  food: {
    one: "company", many: "companies", from: "Goods sold", look: "running", words: { running: "Ingredients, adverts, staff and shops", wear: "Wear of factories and shops" },
    why: "A loved brand can charge more for the same ingredients. Grocers keep little of each sale but sell fast.",
    value: "Priced on P/E, often a high one because sales are steady.",
  },
  brands: {
    one: "company", many: "companies", from: "Goods sold", look: "running", words: { running: "Goods, rent, adverts and staff", wear: "Wear of shops and leases" },
    why: "Brands keep more of each sale; cloth makers and sellers of others' goods keep little and need speed.",
    value: "Priced on P/E, beside how fast stock is sold.",
  },
  leisure: {
    one: "company", many: "companies", from: "Guests, viewers and users", look: "wear", words: { running: "Staff, food, content and rent", wear: "Wear of hotels, towers and rights" },
    why: "Rooms, screens and towers cost the same when empty. Each extra guest is then nearly all profit.",
    value: "Priced on EV/EBITDA.",
  },
  transport: {
    one: "company", many: "companies", from: "Freight, fares and services", look: "wear", words: { running: "Fuel, staff and hired trucks", wear: "Wear of ships, planes and ports" },
    why: "Owners of ports and ships pay for them whether full or not. Those that hire everything keep little but risk less.",
    value: "Priced on EV/EBITDA where much is owned, on P/E where little is.",
  },
};
/** Trades unlike the rest of their family. */
const BY_INDUSTRY: Record<string, { label: string; industries: string[] } & Told> = {
  solar: {
    label: "Solar equipment", industries: ["Solar"], one: "company", many: "companies", from: "Panels and solar projects sold", look: "running",
    words: { running: "Cells, glass, metal and staff", wear: "Wear of factories" },
    why: "They make panels and sell them once, so what is kept hangs on the price of panels. That is a factory's trade, not a power plant's.",
    value: "Priced on P/E, with care: panel prices can fall fast when many new factories open.",
  },
  green: {
    label: "Solar, wind & water power", industries: ["Utilities - Renewable"], one: "company", many: "companies", from: "Power sold", look: "interest",
    words: { running: "Upkeep and staff", wear: "Wear of panels, turbines and dams", interest: "Interest on loans for the plants" },
    why: "Sun, wind and water are free, so running costs little. The plants are built with loans, and the lenders take their share first.",
    value: "Priced on EV/EBITDA. P/E misleads while new plants are being built.",
  },
  insurers: {
    label: "Insurance", industries: ["Insurance - Diversified", "Insurance - Life", "Insurance - Property & Casualty", "Insurance - Reinsurance", "Insurance - Specialty"], one: "insurer", many: "insurers", from: "Premiums, and returns on investments", look: "running",
    words: { running: "Claims, and money held for customers" },
    why: "Nearly all of it belongs to customers, now or later. A small share kept is normal, above all in life insurance.",
    value: "Life insurers are priced on embedded value, which our data lacks. Others on P/B beside ROE.",
  },
};

const PLAYBOOKS: Playbook[] = [
  ...FAMILIES.map((f) => ({ key: f.key, label: f.label, ...BY_FAMILY[f.key] })),
  ...Object.entries(BY_INDUSTRY).map(([key, told]) => ({ key, ...told })),
];
const BY_KEY = new Map(PLAYBOOKS.map((p) => [p.key, p]));
const SPECIAL = new Map(Object.entries(BY_INDUSTRY).flatMap(([key, t]) => t.industries.map((i) => [i, key] as const)));
export const playbook = (key: string | null | undefined) => BY_KEY.get(key ?? "");
export const playbookOf = (industry: string | null | undefined) => playbook(SPECIAL.get(industry ?? "") ?? familyOf(industry ?? "")?.key);
export const allPlaybooks = () => PLAYBOOKS;
export const specialIndustries = () => [...SPECIAL.keys()];
