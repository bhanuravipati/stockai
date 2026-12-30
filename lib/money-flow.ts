/**
 * Where every ₹100 a company earns goes: costs, wear, lenders, bad loans, tax, and what it keeps. From the yearly statements, for every
 * industry alike, so that one picture can be read for a bank and for a solar plant. Pure and client-safe.
 */
import { financialYear } from "./company-history";
import type { YearRow } from "./company-metrics";

/** What Yahoo gives for banks and those laid out like them. Such a company's sales are what is left after paying savers, so they are not used. */
export interface BankRow {
  interestIncome?: number; nonInterestIncome?: number; netInterestIncome?: number; totalDeposits?: number; netLoan?: number;
  provisionandWriteOffofAssets?: number; provisionForLoanLeaseAndOtherLosses?: number; totalPremiumsEarned?: number; netIncomeIncludingNoncontrollingInterests?: number;
}

export interface Flow {
  /** The financial year: 26 is April 2025 to March 2026. */
  year: number;
  /** Everything that came in, in ₹ Cr. Null when the rate to rupees is not known. */
  earned: number | null;
  /** Of every ₹100 that came in. They add up to 100; `kept` is below zero after a loss. */
  running: number; wear: number; interest: number; tax: number; kept: number;
  /** Put aside for bad loans. Null when it is not told apart from the running costs. */
  badLoans: number | null;
  /** How much of the ₹100 did not come from its trade: other income, one-off gains, its share of other companies' profit. */
  other: number;
  /** Laid out as a bank: ₹100 of interest and fees, not of sales. */
  bank: boolean;
  /** Its running costs hold the claims of an insurer it owns. */
  insurer?: boolean;
}

const MOST_YEARS = 5;
const CRORE = 1e7;
/** A loss larger than this many times what it earned is a start-up or a company winding down: ₹100 of sales says nothing of it. */
const WORST = -100;
const known = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);
const above = (v: number) => Math.max(0, v);
const round = (v: number) => Math.round(v * 10) / 10;

export const isBankLayout = (y: YearRow & BankRow) => known(y.nonInterestIncome) && (y.interestIncome ?? 0) > 0 && known(y.interestExpense);
export const provisions = (y: BankRow) => y.provisionandWriteOffofAssets ?? y.provisionForLoanLeaseAndOtherLosses ?? null;

/** Null when the parts are missing or do not fit together. */
export function flowOf(y: YearRow & BankRow, { lender, rate }: { lender: boolean; rate: number | null }): Flow | null {
  const bank = isBankLayout(y) && lender;
  const sales = bank ? y.interestIncome! + y.nonInterestIncome! : y.totalRevenue ?? y.operatingRevenue;
  const net = y.netIncomeIncludingNoncontrollingInterests ?? y.netIncome;
  if (!known(sales) || sales <= 0 || !known(y.pretaxIncome) || !known(net)) return null;
  const tax = y.taxProvision ?? y.pretaxIncome - net;
  // What Yahoo adds after tax, mostly the share of other companies' profit.
  const after = net - (y.pretaxIncome - tax);
  const beside = bank || !known(y.EBIT) || !known(y.operatingIncome) ? 0 : y.EBIT - y.operatingIncome;
  const aside = bank ? provisions(y) : null;
  const other = above(beside) + above(after) + above(-tax) + above(-(aside ?? 0));
  const earned = sales + other;
  const [interest, wear] = [above(y.interestExpense ?? 0), above(y.reconciledDepreciation ?? 0)];
  const running = earned - net - above(tax) - interest - wear - above(aside ?? 0);
  if (running < 0) return null;
  const of = (v: number) => round((v / earned) * 100);
  if (of(net) < WORST) return null;
  return {
    year: financialYear(new Date(y.date)), earned: rate === null ? null : Math.round((earned * rate) / CRORE),
    running: of(running), wear: of(wear), interest: of(interest), tax: of(above(tax)), kept: of(net), badLoans: aside === null ? null : of(above(aside)), other: of(other), bank,
    ...(bank && y.totalPremiumsEarned && { insurer: true }),
  };
}

export function flowsOf(rows: YearRow[], how: { lender: boolean; rate: number | null }): Flow[] {
  const years = [...rows].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const found = years.map((y) => flowOf(y, how)).filter((f) => f !== null);
  return found.filter((f, i) => found[i + 1]?.year !== f.year).slice(-MOST_YEARS);
}
