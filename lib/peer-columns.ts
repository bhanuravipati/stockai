/**
 * Single source of truth for the peer comparison table/dashboard's
 * selectable columns. Drives the column-editor dialog, the table's
 * rendering, and the dashboard's KPI tiles/charts.
 *
 * `from` says where a figure is saved (lib/screener-universe.ts):
 * - none: its own column of ScreenerMetric, from Yahoo's summary of the company.
 * - "summary": the `summary` JSON column, from the same Yahoo call.
 * - "yearly": the `yearly` JSON column, worked out from the yearly statements.
 * - "recent": the `yearly` JSON column too, but read again after every close: the last quarters and a year of daily prices (lib/recent-metrics.ts).
 * - "worked": nowhere. Worked out from the others when read (lib/company-metrics.ts).
 * So a new metric needs no database change.
 */

import { formatCr, formatINR, formatPercent } from "./format";

export type PeerColumnFormat = "inr" | "cr" | "ratio" | "percent" | "score" | "days" | "count";
export type PeerColumnGroup =
  | "Price & Size"
  | "Valuation"
  | "Profitability"
  | "P&L"
  | "Leverage & Liquidity"
  | "Cash Flow"
  | "Assets & Investment"
  | "Efficiency"
  | "Growth"
  | "Quarterly Results"
  | "Quality Scores"
  | "Dividends"
  | "Price Trend"
  | "Ownership & Analysts"
  | "Our research";

export interface PeerColumnDef {
  key: keyof import("./yfinance").PeerMetrics;
  label: string;
  group: PeerColumnGroup;
  format: PeerColumnFormat;
  /** Raw fraction (0.091 = 9.1%) that needs *100 before percent formatting. */
  rawFraction?: boolean;
  /** Yahoo sends 45 for 0.45 times. */
  rawPercent?: boolean;
  from?: "summary" | "yearly" | "recent" | "worked";
  /** What it is and how to read it, in a line. Shown wherever a metric is picked or listed. */
  about: string;
  /** Selected out of the box. */
  default?: boolean;
  /** Higher is worse (e.g. debt) — flips delta coloring in the dashboard. */
  invert?: boolean;
  /** Direction isn't clearly good/bad (e.g. market cap, P/E) — no delta coloring. */
  neutral?: boolean;
}

export const PEER_COLUMNS: PeerColumnDef[] = [
  // Price & Size
  { key: "price", label: "Price", group: "Price & Size", format: "inr", default: true, neutral: true, about: "The last traded price of one share" },
  { key: "changePercent", label: "Change", group: "Price & Size", format: "percent", default: true, about: "How much the price moved since the last close" },
  { key: "marketCap", label: "Market Cap", group: "Price & Size", format: "cr", default: true, neutral: true, about: "What the whole company is worth: price x number of shares" },
  { key: "fiftyTwoWeekHigh", label: "52W High", group: "Price & Size", format: "inr", neutral: true, about: "The highest price in the last year" },
  { key: "fiftyTwoWeekLow", label: "52W Low", group: "Price & Size", format: "inr", neutral: true, about: "The lowest price in the last year" },
  { key: "netWorth", label: "Net Worth", group: "Price & Size", format: "cr", from: "yearly", about: "What the owners would have left after all debts, at the last year end" },
  { key: "totalAssets", label: "Total Assets", group: "Price & Size", format: "cr", neutral: true, from: "yearly", about: "Everything the company owns, at the last year end" },
  { key: "sharesOutstanding", label: "Shares Outstanding", group: "Price & Size", format: "count", neutral: true, from: "summary", about: "How many shares the company has issued" },
  { key: "employees", label: "Employees", group: "Price & Size", format: "count", neutral: true, from: "summary", about: "Full-time staff" },
  { key: "industrySalesShare", label: "Share of Industry Sales", group: "Price & Size", format: "percent", rawFraction: true, from: "yearly", about: "Its sales out of those of all companies we screen in its industry" },

  // Valuation
  { key: "peRatio", label: "P/E Ratio", group: "Valuation", format: "ratio", default: true, neutral: true, about: "Price over the last 12 months' earnings per share: what you pay for ₹1 of profit" },
  { key: "forwardPE", label: "Forward P/E", group: "Valuation", format: "ratio", neutral: true, about: "Price over the profit analysts expect. About half of companies have one" },
  { key: "priceToBook", label: "P/B Ratio", group: "Valuation", format: "ratio", default: true, neutral: true, about: "Price over net worth per share. Most useful for banks and lenders" },
  { key: "pegRatio", label: "PEG Ratio", group: "Valuation", format: "ratio", neutral: true, about: "P/E over the growth Yahoo expects. Around 1 or less is seen as fair" },
  { key: "priceToSales", label: "P/S Ratio", group: "Valuation", format: "ratio", neutral: true, about: "Market value over a year's sales. Useful when there is no profit yet" },
  { key: "enterpriseValue", label: "Enterprise Value", group: "Valuation", format: "cr", neutral: true, about: "What it costs to buy the whole business: market value plus debt less cash" },
  { key: "evToEbitda", label: "EV / EBITDA", group: "Valuation", format: "ratio", neutral: true, about: "Enterprise value over EBITDA. Compares companies with different debt" },
  { key: "evToRevenue", label: "EV / Revenue", group: "Valuation", format: "ratio", neutral: true, about: "Enterprise value over a year's sales" },
  { key: "beta", label: "Beta", group: "Valuation", format: "ratio", neutral: true, about: "How much the share moves with the market. 1 moves with it, above 1 moves more" },
  { key: "earningsYield", label: "Earnings Yield", group: "Valuation", format: "percent", rawFraction: true, from: "worked", about: "Yearly earnings as a share of the price: P/E turned over" },
  { key: "fcfYield", label: "FCF Yield", group: "Valuation", format: "percent", rawFraction: true, from: "worked", about: "Last year's free cash flow as a share of market value" },
  { key: "fcfYield3y", label: "Average FCF Yield (3Y)", group: "Valuation", format: "percent", rawFraction: true, from: "worked", about: "Average free cash flow of three years over today's market value. Smooths out one odd year. Not for lenders" },
  { key: "priceToCashFlow", label: "Price / Cash Flow", group: "Valuation", format: "ratio", neutral: true, from: "worked", about: "Market value over last year's operating cash flow" },
  { key: "priceToFcf", label: "Price / FCF", group: "Valuation", format: "ratio", neutral: true, from: "worked", about: "Market value over last year's free cash flow" },
  { key: "bookValue", label: "Book Value", group: "Valuation", format: "inr", neutral: true, from: "summary", about: "Net worth for each share" },
  { key: "grahamNumber", label: "Graham Number", group: "Valuation", format: "inr", neutral: true, from: "worked", about: "Benjamin Graham's top price for a cautious buyer: the square root of 22.5 x EPS x book value" },
  { key: "peVsPast", label: "P/E vs Its Past", group: "Valuation", format: "percent", rawFraction: true, neutral: true, from: "worked", about: "Today's P/E against its usual one at the last three or four year ends. -20% means a fifth cheaper than usual" },
  { key: "pegReal", label: "PEG on Real Growth", group: "Valuation", format: "ratio", neutral: true, from: "worked", about: "P/E over the EPS growth of the last three years, not a forecast. Peter Lynch saw 1 as fair and less as cheap" },
  { key: "priceAheadOfEps3y", label: "Price Ahead of EPS (3Y)", group: "Valuation", format: "percent", rawFraction: true, neutral: true, from: "worked", about: "Yearly price growth less yearly EPS growth, in points. Well above zero means the price ran ahead of profit" },
  { key: "evToEbit", label: "EV / EBIT", group: "Valuation", format: "ratio", invert: true, from: "worked", about: "Enterprise value for each rupee of profit before interest and tax. Lower is cheaper" },
  { key: "growthForPrice", label: "Growth for the Price", group: "Valuation", format: "ratio", from: "worked", about: "EPS growth of three years plus dividend yield, over the P/E. Peter Lynch saw under 1 as poor and 2 as very good" },
  { key: "worthGap", label: "Business Worth Gap", group: "Valuation", format: "percent", rawFraction: true, from: "worked", about: "How far the worth of its future cash (DCF) is above the price, if investors want 13% a year. For lenders, from book value and ROE. A rough sum: small changes in growth move it a lot" },
  { key: "peAverage3y", label: "P/E on Average Profit (3Y)", group: "Valuation", format: "ratio", invert: true, from: "worked", about: "Price over the average of three years' earnings, so one very good year does not make it look cheap" },
  { key: "industryPe", label: "Industry P/E", group: "Valuation", format: "ratio", neutral: true, from: "yearly", about: "The middle P/E of the companies we screen in its industry, at least five of them" },
  { key: "peVsIndustry", label: "P/E vs Industry", group: "Valuation", format: "percent", rawFraction: true, invert: true, from: "worked", about: "-20% means a P/E a fifth lower than its industry's middle one" },
  { key: "industryPb", label: "Industry P/B", group: "Valuation", format: "ratio", neutral: true, from: "yearly", about: "The middle P/B of the companies we screen in its industry" },
  { key: "pbVsIndustry", label: "P/B vs Industry", group: "Valuation", format: "percent", rawFraction: true, invert: true, from: "worked", about: "-20% means a P/B a fifth lower than its industry's middle one. Most useful for lenders" },
  { key: "priceToTangibleBook", label: "Price / Tangible Book", group: "Valuation", format: "ratio", invert: true, from: "worked", about: "Like P/B, but without goodwill and other things that cannot be sold" },
  { key: "ncavPerShare", label: "NCAV per Share", group: "Valuation", format: "inr", from: "yearly", about: "Current assets less everything owed, per share. Graham bought below two thirds of it" },
  { key: "grahamUpside", label: "Graham Upside", group: "Valuation", format: "percent", rawFraction: true, from: "worked", about: "How far the Graham Number is above the price. Above zero is cheap by Graham's rule" },

  // Profitability
  { key: "roe", label: "ROE", group: "Profitability", format: "percent", rawFraction: true, default: true, about: "Return on equity: profit earned on the owners' money. Heavy debt can push it up" },
  { key: "roa", label: "ROA", group: "Profitability", format: "percent", rawFraction: true, about: "Return on assets: profit earned on everything the company owns" },
  { key: "netMargin", label: "Net Margin", group: "Profitability", format: "percent", rawFraction: true, default: true, about: "What is left of each ₹100 of sales after every cost and tax" },
  { key: "grossMargin", label: "Gross Margin", group: "Profitability", format: "percent", rawFraction: true, about: "What is left of sales after the direct cost of what was sold" },
  { key: "operatingMargin", label: "Operating Margin", group: "Profitability", format: "percent", rawFraction: true, about: "What is left of sales after running costs, before interest and tax" },
  { key: "ebitdaMargin", label: "EBITDA Margin", group: "Profitability", format: "percent", rawFraction: true, about: "EBITDA as a share of sales" },
  { key: "roce", label: "ROCE", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "Profit before interest and tax over total assets less current liabilities, last year. Not for lenders" },
  { key: "roic", label: "ROIC", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "Profit before interest, after tax, over the money invested, last year. Not for lenders" },
  { key: "roe3y", label: "Average ROE (3Y)", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "Return on equity, averaged over three years, so one lucky year counts less" },
  { key: "roce3y", label: "Average ROCE (3Y)", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "Return on capital employed, averaged over three years. Not for lenders" },
  { key: "marginChange1y", label: "Operating Margin Change (1Y)", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "In points: 12% to 15% is 3" },
  { key: "roceChange3y", label: "ROCE Change (3Y)", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "ROCE now less three years ago, in points. Above zero means a better business. Not for lenders" },
  { key: "returnOnNewCapital", label: "Return on New Capital", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "Extra EBIT earned on the capital added in three years. Shows if growth was worth its cost. Blank if little was added" },
  { key: "otherIncomeShare", label: "Other Income Share", group: "Profitability", format: "percent", rawFraction: true, invert: true, from: "yearly", about: "Profit before tax that came from outside the main business, one-off items included. High means weaker quality" },
  { key: "grossProfitToAssets", label: "Gross Profit / Assets", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "Novy-Marx's quality test: about 33% or more is strong" },
  { key: "roeChange3y", label: "ROE Change (3Y)", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "ROE now less ROE three years ago, in points" },
  { key: "marginChange3y", label: "Operating Margin Change (3Y)", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "EBIT margin now less that of three years ago, in points" },
  { key: "grossMarginChange1y", label: "Gross Margin Change (1Y)", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "In points. Rising means better prices or cheaper materials" },
  { key: "lowestRoce4y", label: "Lowest ROCE (4Y)", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "Its worst year of the last four. Above 15% is steady quality" },
  { key: "lowestRoe4y", label: "Lowest ROE (4Y)", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "Its worst year of the last four. Works for lenders too" },
  { key: "lowestMargin4y", label: "Lowest Operating Margin (4Y)", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "EBIT margin in the worst of the last four years: what a bad year looks like" },
  { key: "interestMargin", label: "Interest Margin", group: "Profitability", format: "percent", rawFraction: true, from: "yearly", about: "Banks: interest earned less interest paid, over everything the bank owns. Banks quote theirs (NIM) on loans and bonds only, so it is a little higher" },
  { key: "costToIncome", label: "Cost to Income", group: "Profitability", format: "percent", rawFraction: true, invert: true, from: "yearly", about: "Banks: running costs out of each ₹100 left after paying savers. Not shown for banks that own an insurer, whose claims would count as costs" },
  { key: "costOfFunds", label: "Cost of Money", group: "Profitability", format: "percent", rawFraction: true, invert: true, from: "yearly", about: "Banks: interest paid in a year on all it owes savers and others. Cheap money is a bank's best advantage" },
  { key: "provisionsToLoans", label: "Set Aside for Bad Loans", group: "Profitability", format: "percent", rawFraction: true, invert: true, from: "yearly", about: "Banks: money put aside in the year for loans that may not come back, out of all loans. It is a yearly cost, not the share of loans gone bad (NPA)" },
  { key: "taxRate", label: "Tax Rate", group: "Profitability", format: "percent", rawFraction: true, neutral: true, from: "yearly", about: "Tax out of profit before tax. Far below 25% deserves a look at why" },

  // P&L essentials
  { key: "revenue", label: "Revenue", group: "P&L", format: "cr", neutral: true, about: "Sales over the last 12 months" },
  { key: "grossProfit", label: "Gross Profit", group: "P&L", format: "cr", about: "Sales less the direct cost of what was sold" },
  { key: "ebitda", label: "EBITDA", group: "P&L", format: "cr", about: "Profit before interest, tax and the wearing out of assets" },
  { key: "netIncome", label: "Net Income", group: "P&L", format: "cr", about: "Profit after every cost and tax, over the last 12 months" },
  { key: "trailingEps", label: "Trailing EPS", group: "P&L", format: "inr", about: "Profit for each share over the last 12 months" },
  { key: "forwardEps", label: "Forward EPS", group: "P&L", format: "inr", about: "The profit per share analysts expect" },
  { key: "ebit", label: "EBIT", group: "P&L", format: "cr", from: "yearly", about: "Profit before interest and tax, last year" },
  { key: "interestExpense", label: "Interest Expense", group: "P&L", format: "cr", invert: true, from: "yearly", about: "What was paid on loans last year. Not for lenders" },
  { key: "revenuePerShare", label: "Sales per Share", group: "P&L", format: "inr", neutral: true, from: "summary", about: "Sales over the last 12 months for each share" },
  { key: "profitableYears", label: "Profitable Years", group: "P&L", format: "count", from: "yearly", about: "How many of the last four years made a profit" },

  // Leverage & Liquidity
  { key: "debtToEquity", label: "Debt / Equity", group: "Leverage & Liquidity", format: "ratio", default: true, invert: true, rawPercent: true, about: "Debt over the owners' money, in times. 1 means they are equal, and lower is safer" },
  { key: "totalDebt", label: "Total Debt", group: "Leverage & Liquidity", format: "cr", invert: true, about: "All loans and lease dues" },
  { key: "totalCash", label: "Total Cash", group: "Leverage & Liquidity", format: "cr", about: "Cash and investments that can quickly become cash" },
  { key: "currentRatio", label: "Current Ratio", group: "Leverage & Liquidity", format: "ratio", about: "What comes in within a year over what is due within a year. Below 1 can mean strain" },
  { key: "quickRatio", label: "Quick Ratio", group: "Leverage & Liquidity", format: "ratio", about: "The current ratio without counting stock that is still unsold" },
  { key: "netDebt", label: "Net Debt", group: "Leverage & Liquidity", format: "cr", invert: true, from: "worked", about: "Debt less cash. Below zero means more cash than debt. Not for lenders" },
  { key: "netDebtToEbitda", label: "Net Debt / EBITDA", group: "Leverage & Liquidity", format: "ratio", invert: true, from: "worked", about: "Years of EBITDA needed to repay the debt left after using the cash" },
  { key: "debtToEbitda", label: "Debt / EBITDA", group: "Leverage & Liquidity", format: "ratio", invert: true, from: "worked", about: "Years of EBITDA needed to repay all debt. Not for lenders" },
  { key: "interestCover", label: "Interest Coverage", group: "Leverage & Liquidity", format: "ratio", from: "yearly", about: "How many times last year's EBIT pays the interest. Not for lenders" },
  { key: "debtToEquityChange3y", label: "Debt / Equity Change (3Y)", group: "Leverage & Liquidity", format: "ratio", invert: true, from: "yearly", about: "Debt over equity now less three years ago. Below zero means debt is coming down" },
  { key: "totalLiabilities", label: "Total Liabilities", group: "Leverage & Liquidity", format: "cr", invert: true, from: "yearly", about: "Everything the company owes, at the last year end" },
  { key: "workingCapital", label: "Working Capital", group: "Leverage & Liquidity", format: "cr", from: "yearly", about: "What comes in within a year less what is due within a year. Not for lenders" },
  { key: "cashPerShare", label: "Cash per Share", group: "Leverage & Liquidity", format: "inr", from: "summary", about: "Cash held for each share" },
  { key: "debtChange1y", label: "Debt Change (1Y)", group: "Leverage & Liquidity", format: "cr", invert: true, from: "yearly", about: "Below zero means loans were repaid last year" },
  { key: "debtChange3y", label: "Debt Change (3Y)", group: "Leverage & Liquidity", format: "cr", invert: true, from: "yearly", about: "Below zero means it owes less than three years ago" },
  { key: "costOfDebt", label: "Cost of Debt", group: "Leverage & Liquidity", format: "percent", rawFraction: true, invert: true, from: "yearly", about: "Interest over the average debt of the year. High means lenders see risk" },
  { key: "assetsToEquity", label: "Assets / Equity", group: "Leverage & Liquidity", format: "ratio", invert: true, from: "yearly", about: "How far its own money is stretched. For lenders, around 6 to 10 is common" },
  { key: "intangiblesToNetWorth", label: "Intangibles / Net Worth", group: "Leverage & Liquidity", format: "percent", rawFraction: true, invert: true, from: "yearly", about: "Goodwill and the like out of net worth. High means past purchases could be written off" },
  { key: "retainedEarnings", label: "Retained Earnings", group: "Leverage & Liquidity", format: "cr", from: "yearly", about: "Profit kept in the business over all its years" },
  { key: "loansToDeposits", label: "Loans / Deposits", group: "Leverage & Liquidity", format: "percent", rawFraction: true, neutral: true, from: "yearly", about: "Banks: how much of each ₹100 of deposits is lent out. Close to 100 leaves little room to lend more" },

  // Cash Flow
  { key: "operatingCashFlow", label: "Operating Cash Flow", group: "Cash Flow", format: "cr", about: "From the last yearly statement" },
  { key: "freeCashFlow", label: "Free Cash Flow", group: "Cash Flow", format: "cr", about: "Operating cash flow less capital spending, from the last yearly statement" },
  { key: "capex", label: "Capex", group: "Cash Flow", format: "cr", neutral: true, from: "yearly", about: "Spent on plant, equipment and the like, last year" },
  { key: "cashToProfit", label: "Cash Flow / Profit", group: "Cash Flow", format: "percent", rawFraction: true, from: "yearly", about: "Operating cash flow over net profit. Well below 100% year after year means profit is not turning into cash" },
  { key: "cashToProfit3y", label: "Cash Flow / Profit (3Y)", group: "Cash Flow", format: "percent", rawFraction: true, from: "yearly", about: "Operating cash flow of three years over their profit. About 100% or more means the profit is real money" },
  { key: "accruals", label: "Accruals", group: "Cash Flow", format: "percent", rawFraction: true, invert: true, from: "yearly", about: "Profit less operating cash flow, over total assets. Above zero means profit not yet received in cash" },
  { key: "fcfMargin", label: "FCF Margin", group: "Cash Flow", format: "percent", rawFraction: true, from: "yearly", about: "Free cash flow as a share of sales. Not for lenders" },
  { key: "capexToSales", label: "Capex / Sales", group: "Cash Flow", format: "percent", rawFraction: true, neutral: true, from: "yearly", about: "Spending on plant and equipment as a share of sales. High means the business needs a lot of money to run" },
  { key: "cashToEbitda3y", label: "Cash Flow / EBITDA (3Y)", group: "Cash Flow", format: "percent", rawFraction: true, from: "yearly", about: "Operating cash flow of three years over their EBITDA. Above about 70% is healthy" },
  { key: "cashFlowGrowth3y", label: "Cash Flow Growth (3Y)", group: "Cash Flow", format: "percent", rawFraction: true, from: "yearly", about: "Operating cash flow, a year, over three financial years" },
  { key: "fcfGrowth3y", label: "FCF Growth (3Y)", group: "Cash Flow", format: "percent", rawFraction: true, from: "yearly", about: "Free cash flow, a year, over three financial years" },
  { key: "positiveFcfYears", label: "Years of Positive FCF", group: "Cash Flow", format: "count", from: "yearly", about: "How many of the last four years left cash after investments" },
  { key: "netBlock", label: "Net Block", group: "Assets & Investment", format: "cr", neutral: true, from: "yearly", about: "Land, buildings and machines after depreciation, with leases and work in progress. Not for lenders" },
  { key: "netBlockGrowth1y", label: "Net Block Growth (1Y)", group: "Assets & Investment", format: "percent", rawFraction: true, from: "yearly", about: "How much its plants and machines grew last year. A big rise means new capacity" },
  { key: "netBlockGrowth3y", label: "Net Block Growth (3Y)", group: "Assets & Investment", format: "percent", rawFraction: true, from: "yearly", about: "A year, over three financial years. 26% a year is a doubling" },
  { key: "capitalWork", label: "Capital Work in Progress", group: "Assets & Investment", format: "cr", neutral: true, from: "yearly", about: "Money already spent on plants not yet in use" },
  { key: "capitalWorkToNetBlock", label: "Work in Progress / Net Block", group: "Assets & Investment", format: "percent", rawFraction: true, neutral: true, from: "yearly", about: "How much of its plants is still being built. High means capacity is on the way" },
  { key: "capexToDepreciation", label: "Capex / Depreciation", group: "Assets & Investment", format: "ratio", from: "yearly", about: "Above 1 means it is growing its plants, below 1 that it is letting them age" },
  { key: "liquidAssets", label: "Liquid Assets", group: "Assets & Investment", format: "cr", from: "yearly", about: "Cash, deposits and financial investments together. Not for lenders" },
  { key: "liquidToMarketCap", label: "Liquid Assets / Market Cap", group: "Assets & Investment", format: "percent", rawFraction: true, from: "worked", about: "How much of the price is covered by cash and investments, before debt" },

  // Efficiency
  { key: "assetTurnover", label: "Asset Turnover", group: "Efficiency", format: "ratio", from: "yearly", about: "Sales for each rupee of assets" },
  { key: "inventoryTurnover", label: "Inventory Turnover", group: "Efficiency", format: "ratio", from: "yearly", about: "How many times a year the stock is sold. Higher means goods move faster" },
  { key: "debtorDays", label: "Debtor Days", group: "Efficiency", format: "days", invert: true, from: "yearly", about: "How long customers take to pay" },
  { key: "inventoryDays", label: "Inventory Days", group: "Efficiency", format: "days", invert: true, from: "yearly", about: "How long goods stay in stock" },
  { key: "payableDays", label: "Payable Days", group: "Efficiency", format: "days", neutral: true, from: "yearly", about: "How long the company takes to pay suppliers" },
  { key: "cashCycle", label: "Cash Conversion Cycle", group: "Efficiency", format: "days", invert: true, from: "yearly", about: "Debtor days plus inventory days less payable days" },
  { key: "workingCapitalDays", label: "Working Capital Days", group: "Efficiency", format: "days", invert: true, from: "yearly", about: "Days of sales tied up in stock and unpaid bills, less what it owes suppliers" },
  { key: "fixedAssetTurnover", label: "Fixed Asset Turnover", group: "Efficiency", format: "ratio", from: "yearly", about: "Sales for each rupee of plants and machines" },
  { key: "debtorDaysChange3y", label: "Debtor Days Change (3Y)", group: "Efficiency", format: "days", invert: true, from: "yearly", about: "Above zero means customers pay later than three years ago" },
  { key: "inventoryDaysChange3y", label: "Inventory Days Change (3Y)", group: "Efficiency", format: "days", invert: true, from: "yearly", about: "Above zero means stock sits longer than three years ago" },

  // Growth
  { key: "revenueGrowth", label: "Revenue Growth", group: "Growth", format: "percent", rawFraction: true, about: "The latest quarter against the same quarter a year ago" },
  { key: "earningsGrowth", label: "Earnings Growth", group: "Growth", format: "percent", rawFraction: true, about: "Earnings per share, the latest quarter against the same quarter a year ago" },
  { key: "earningsQuarterlyGrowth", label: "Quarterly Earnings Growth", group: "Growth", format: "percent", rawFraction: true, about: "Net profit, the latest quarter against the same quarter a year ago" },
  { key: "salesVarQoQ", label: "Sales Var (QoQ)", group: "Growth", format: "percent", rawFraction: true, about: "The latest quarter against the one before it" },
  { key: "profitVarQoQ", label: "Profit Var (QoQ)", group: "Growth", format: "percent", rawFraction: true, about: "The latest quarter against the one before it" },
  { key: "salesGrowth1y", label: "Sales Growth (1Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "The last financial year against the one before. For lenders, income after interest" },
  { key: "salesGrowth3y", label: "Sales Growth (3Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "A year, over three financial years" },
  { key: "profitGrowth1y", label: "Profit Growth (1Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "The last financial year against the one before" },
  { key: "profitGrowth3y", label: "Profit Growth (3Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "A year, over three financial years" },
  { key: "epsGrowth1y", label: "EPS Growth (1Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "The last financial year against the one before" },
  { key: "epsGrowth3y", label: "EPS Growth (3Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "A year, over three financial years" },
  { key: "ebitGrowth3y", label: "EBIT Growth (3Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "A year, over three financial years: growth of the business before interest and tax. Not for lenders" },
  { key: "salesSpeedUp", label: "Sales Speeding Up", group: "Growth", format: "percent", rawFraction: true, from: "worked", about: "Last year's sales growth less the 3-year rate, in points. Above zero means growth is picking up" },
  { key: "risingSalesYears", label: "Years of Rising Sales", group: "Growth", format: "count", from: "yearly", about: "How many years in a row sales rose, from 0 to 3" },
  { key: "sustainableGrowth", label: "Sustainable Growth", group: "Growth", format: "percent", rawFraction: true, from: "worked", about: "ROE x the part of profit kept: how fast it can grow without new loans or shares" },
  { key: "netWorthGrowth3y", label: "Net Worth Growth (3Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "A year, over three financial years" },
  { key: "bookValueGrowth1y", label: "Book Value Growth (1Y)", group: "Growth", format: "percent", rawFraction: true, from: "worked", about: "Net worth for each share, the last year end against the one before. Large dividends and buybacks lower it" },
  { key: "bookValueGrowth3y", label: "Book Value Growth (3Y)", group: "Growth", format: "percent", rawFraction: true, from: "worked", about: "Net worth for each share, a year over three financial years. Shares sold above book value lift it too, so look at Share Count Growth beside it" },
  { key: "risingBookYears", label: "Years of Rising Book Value", group: "Growth", format: "count", from: "worked", about: "How many years in a row net worth for each share rose, from 0 to 3" },
  { key: "shareGrowth3y", label: "Share Count Growth (3Y)", group: "Growth", format: "percent", rawFraction: true, invert: true, from: "yearly", about: "A year. Above zero means owners were diluted" },
  { key: "lowestSalesGrowth3y", label: "Lowest Sales Growth (3Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "The slowest of the last three years. Above 10% is growth without a pause" },
  { key: "shareGrowth1y", label: "Share Count Growth (1Y)", group: "Growth", format: "percent", rawFraction: true, invert: true, from: "yearly", about: "Above zero means owners were diluted last year; below zero, shares were bought back" },
  { key: "loanGrowth1y", label: "Loan Growth (1Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "Banks: how much more is lent than a year ago. Much faster than other banks can mean careless lending" },
  { key: "depositGrowth1y", label: "Deposit Growth (1Y)", group: "Growth", format: "percent", rawFraction: true, from: "yearly", about: "Banks: how much more savers keep with it than a year ago. Loans can only grow for long if deposits do" },
  { key: "quarterlySales", label: "Quarterly Sales", group: "Quarterly Results", format: "cr", from: "recent", about: "Sales in the latest quarter. Not for lenders" },
  { key: "salesPrecedingQuarter", label: "Sales Preceding Quarter", group: "Quarterly Results", format: "cr", from: "recent", about: "Sales in the quarter before the latest" },
  { key: "salesYearAgoQuarter", label: "Sales Year Ago Quarter", group: "Quarterly Results", format: "cr", from: "recent", about: "Sales in the same quarter a year ago" },
  { key: "quarterlyProfit", label: "Quarterly Profit", group: "Quarterly Results", format: "cr", from: "recent", about: "Net profit in the latest quarter" },
  { key: "profitPrecedingQuarter", label: "Profit Preceding Quarter", group: "Quarterly Results", format: "cr", from: "recent", about: "Net profit in the quarter before the latest" },
  { key: "profitYearAgoQuarter", label: "Profit Year Ago Quarter", group: "Quarterly Results", format: "cr", from: "recent", about: "Net profit in the same quarter a year ago. Below zero with a profit now is a turnaround" },
  { key: "quarterlyOperatingGrowth", label: "Quarterly Operating Profit Growth", group: "Quarterly Results", format: "percent", rawFraction: true, from: "recent", about: "Operating profit, the latest quarter against the same quarter a year ago" },
  { key: "quarterlyOperatingMargin", label: "Quarterly Operating Margin", group: "Quarterly Results", format: "percent", rawFraction: true, from: "recent", about: "Operating profit out of the latest quarter's sales" },
  { key: "quarterlyMarginChange1y", label: "Quarterly Margin Change (1Y)", group: "Quarterly Results", format: "percent", rawFraction: true, from: "recent", about: "The latest quarter's operating margin less that of the same quarter a year ago, in points" },
  { key: "quarterlyNetMargin", label: "Quarterly Net Margin", group: "Quarterly Results", format: "percent", rawFraction: true, from: "recent", about: "Net profit out of the latest quarter's sales" },
  { key: "quarterlyProfitVsUsual", label: "Quarterly Profit vs Usual", group: "Quarterly Results", format: "percent", rawFraction: true, from: "recent", about: "The latest quarter's profit against the average of the four quarters before it" },
  { key: "risingSalesQuarters", label: "Quarters of Rising Sales", group: "Quarterly Results", format: "count", from: "recent", about: "How many quarters in a row sales rose on the quarter before, from 0 to 4" },
  { key: "risingProfitQuarters", label: "Quarters of Rising Profit", group: "Quarterly Results", format: "count", from: "recent", about: "How many quarters in a row profit rose on the quarter before, from 0 to 4" },
  { key: "profitableQuarters", label: "Profitable Quarters", group: "Quarterly Results", format: "count", from: "recent", about: "How many of the last four quarters made a profit" },

  // Quality Scores
  { key: "piotroski", label: "Piotroski Score", group: "Quality Scores", format: "count", from: "yearly", about: "0 to 9: nine checks on profit, debt and efficiency. 7 or more is strong. Not for lenders" },
  { key: "altmanZ", label: "Altman Z Score", group: "Quality Scores", format: "ratio", from: "worked", about: "Risk of failing. Above 3 is safe, below 1.8 is a warning. Not for lenders" },
  { key: "magicRank", label: "Magic Formula Rank", group: "Quality Scores", format: "count", invert: true, from: "yearly", about: "Joel Greenblatt's list of good companies at low prices: high ROCE and high EBIT over enterprise value. 1 is best. Not for finance, utilities, or companies living on one-off gains" },
  { key: "beneish", label: "Beneish M Score", group: "Quality Scores", format: "ratio", invert: true, from: "yearly", about: "Looks for signs of dressed-up profit. Above about -1.78 deserves a closer look" },
  { key: "ruleOf40", label: "Rule of 40", group: "Quality Scores", format: "percent", rawFraction: true, from: "yearly", about: "Last year's sales growth plus FCF margin. Software companies aim for 40% or more" },
  { key: "relativeStrength", label: "Relative Strength", group: "Quality Scores", format: "score", from: "yearly", about: "From 1 to 99: 90 means its price did better than about 90% of the companies we screen over a year, the last three months counting double" },

  // Dividends
  { key: "dividendYield", label: "Dividend Yield", group: "Dividends", format: "percent", rawFraction: true, about: "A year's dividends as a share of the price" },
  { key: "payoutRatio", label: "Payout Ratio", group: "Dividends", format: "percent", rawFraction: true, about: "The part of profit paid out as dividends" },
  { key: "avgDividendYield5y", label: "Average Dividend Yield (5Y)", group: "Dividends", format: "percent", from: "summary", about: "The usual dividend yield over five years, to compare with today's" },
  { key: "dividendPerShare", label: "Dividend per Share", group: "Dividends", format: "inr", from: "summary", about: "Dividends for each share in a year" },
  { key: "dividendGrowth3y", label: "Dividend Growth (3Y)", group: "Dividends", format: "percent", rawFraction: true, from: "yearly", about: "Dividend paid per share, a year, over three financial years" },
  { key: "dividendToFcf", label: "Dividend / Free Cash Flow", group: "Dividends", format: "percent", rawFraction: true, neutral: true, from: "yearly", about: "Above 100% means the dividend was more than the cash left over" },

  // Price Trend
  { key: "return1y", label: "1Y Return", group: "Price Trend", format: "percent", rawFraction: true, from: "summary", about: "How much the price moved in a year, without dividends" },
  { key: "priceGrowth3y", label: "Price Growth (3Y)", group: "Price Trend", format: "percent", rawFraction: true, from: "worked", about: "How much the price grew a year over three years, without dividends" },
  { key: "priceGrowth5y", label: "Price Growth (5Y)", group: "Price Trend", format: "percent", rawFraction: true, from: "worked", about: "How much the price grew a year over five years, without dividends" },
  { key: "marketCapGrowth3y", label: "Market Cap Growth (3Y)", group: "Price Trend", format: "percent", rawFraction: true, from: "worked", about: "How much the company's value grew a year: price growth and new shares together" },
  { key: "beatNifty3y", label: "Beat the Nifty (3Y)", group: "Price Trend", format: "percent", rawFraction: true, from: "worked", about: "Yearly price growth over three years less that of the Nifty 50, in points" },
  { key: "biggestFall5y", label: "Biggest Fall (5Y)", group: "Price Trend", format: "percent", rawFraction: true, from: "yearly", about: "The worst drop from a high in five years, by month-end prices. -60% means it once lost over half" },
  { key: "fromHigh", label: "From 52W High", group: "Price Trend", format: "percent", rawFraction: true, from: "worked", about: "-20% means a fifth below its highest price in a year" },
  { key: "fromLow", label: "From 52W Low", group: "Price Trend", format: "percent", rawFraction: true, from: "worked", about: "How far the price is above its lowest in a year" },
  { key: "avg50", label: "50D Average", group: "Price Trend", format: "inr", neutral: true, from: "summary", about: "Average price over 50 trading days" },
  { key: "avg200", label: "200D Average", group: "Price Trend", format: "inr", neutral: true, from: "summary", about: "Average price over 200 trading days" },
  { key: "aboveAvg50", label: "Above 50D Average", group: "Price Trend", format: "percent", rawFraction: true, from: "worked", about: "How far the price is above its 50-day average. Above zero means a rising short trend" },
  { key: "aboveAvg200", label: "Above 200D Average", group: "Price Trend", format: "percent", rawFraction: true, from: "worked", about: "How far the price is above its 200-day average. Above zero means a rising long trend" },
  { key: "avg50Over200", label: "50D over 200D Average", group: "Price Trend", format: "percent", rawFraction: true, from: "worked", about: "Above zero is what traders call a golden cross" },
  { key: "volume", label: "Volume", group: "Price Trend", format: "count", neutral: true, from: "summary", about: "Shares traded on the last full day" },
  { key: "avgVolume", label: "Average Volume", group: "Price Trend", format: "count", neutral: true, from: "summary", about: "Shares traded a day, over three months" },
  { key: "tradedValue", label: "Average Traded Value", group: "Price Trend", format: "cr", neutral: true, from: "worked", about: "Money traded a day. Low means hard to buy or sell in size" },
  { key: "return1w", label: "1W Return", group: "Price Trend", format: "percent", rawFraction: true, from: "recent", about: "How much the price moved in a week, up to the last close" },
  { key: "return1m", label: "1M Return", group: "Price Trend", format: "percent", rawFraction: true, from: "recent", about: "How much the price moved in a month, up to the last close" },
  { key: "return3m", label: "3M Return", group: "Price Trend", format: "percent", rawFraction: true, from: "recent", about: "How much the price moved in three months, up to the last close" },
  { key: "return6m", label: "6M Return", group: "Price Trend", format: "percent", rawFraction: true, from: "recent", about: "How much the price moved in six months, up to the last close" },
  { key: "beatNifty1y", label: "Beat the Nifty (1Y)", group: "Price Trend", format: "percent", rawFraction: true, from: "recent", about: "A year's price move less that of the Nifty 50, in points" },
  { key: "rsi", label: "RSI", group: "Price Trend", format: "score", neutral: true, from: "recent", about: "14-day momentum from 0 to 100. Below 30 is called oversold, above 70 overbought" },
  { key: "macd", label: "MACD", group: "Price Trend", format: "inr", neutral: true, from: "recent", about: "The 12-day average price less the 26-day one. Above its signal means momentum is turning up" },
  { key: "macdSignal", label: "MACD Signal", group: "Price Trend", format: "inr", neutral: true, from: "recent", about: "The 9-day average of MACD, to compare it with" },
  { key: "sinceGoldenCross", label: "Days Since Golden Cross", group: "Price Trend", format: "days", neutral: true, from: "recent", about: "Trading days since the 50-day average rose above the 200-day one. Blank if it is not above, or did so more than about 80 days ago" },
  { key: "sinceDeathCross", label: "Days Since Death Cross", group: "Price Trend", format: "days", neutral: true, from: "recent", about: "Trading days since the 50-day average fell below the 200-day one. Blank if it is not below, or did so more than about 80 days ago" },
  { key: "volatility1y", label: "Volatility (1Y)", group: "Price Trend", format: "percent", rawFraction: true, invert: true, from: "recent", about: "How widely the price swings, as a yearly figure. About 25% is calm, above 50% is wild" },
  { key: "biggestFall1y", label: "Biggest Fall (1Y)", group: "Price Trend", format: "percent", rawFraction: true, from: "recent", about: "The worst drop from a high in the last year, by daily closes" },
  { key: "volumeWeek", label: "Average Volume (1W)", group: "Price Trend", format: "count", neutral: true, from: "recent", about: "Shares traded a day over the last five trading days" },
  { key: "volumeYear", label: "Average Volume (1Y)", group: "Price Trend", format: "count", neutral: true, from: "recent", about: "Shares traded a day over the last year" },
  { key: "volumeSurge", label: "Volume Surge", group: "Price Trend", format: "ratio", neutral: true, from: "recent", about: "This week's volume over the year's average. 5 means five times the usual trading" },

  // Ownership & Analysts
  { key: "insiderHolding", label: "Insider Holding", group: "Ownership & Analysts", format: "percent", rawFraction: true, from: "summary", about: "Roughly the promoters' share, as Yahoo reports it" },
  { key: "institutionHolding", label: "Institution Holding", group: "Ownership & Analysts", format: "percent", rawFraction: true, from: "summary", about: "Funds, insurers and banks, Indian and foreign together" },
  { key: "freeFloat", label: "Free Float", group: "Ownership & Analysts", format: "percent", rawFraction: true, neutral: true, from: "summary", about: "Shares that can be traded" },
  { key: "targetPrice", label: "Analyst Target Price", group: "Ownership & Analysts", format: "inr", neutral: true, from: "summary", about: "The average target. About half of companies have one" },
  { key: "targetUpside", label: "Target Upside", group: "Ownership & Analysts", format: "percent", rawFraction: true, from: "worked", about: "How far the average analyst target is above the price" },
  { key: "analysts", label: "Analysts", group: "Ownership & Analysts", format: "count", neutral: true, from: "summary", about: "How many analysts give a target" },
];

/**
 * From our own saved reports, so only for the screener. Kept out of PEER_COLUMNS because
 * that list also writes the ScreenerMetric table and fills the Peers tab.
 */
export const REPORT_COLUMNS: PeerColumnDef[] = [
  { key: "confidenceScore", label: "Confidence Score", group: "Our research", format: "score", about: "Our own score out of 100, from your finished research reports" },
  { key: "fairPriceGap", label: "Fair Price Gap", group: "Our research", format: "percent", rawFraction: true, about: "How far the price is below (+) or above (-) the fair price in your research report" },
];

/** Everything a screen can use. */
export const SCREEN_COLUMNS: PeerColumnDef[] = [...PEER_COLUMNS, ...REPORT_COLUMNS];

export const DEFAULT_PEER_COLUMN_KEYS = PEER_COLUMNS.filter((c) => c.default).map((c) => c.key as string);

/**
 * Default columns for the standalone Compare page — independent from the
 * Peers tab's `default` flag above, which only governs that tab's own
 * out-of-the-box selection.
 */
export const COMPARE_DEFAULT_COLUMN_KEYS: string[] = [
  "marketCap",
  "peRatio",
  "priceToBook",
  "currentRatio",
  "trailingEps",
  "dividendYield",
  "freeCashFlow",
];

/**
 * Default columns for the Industry page — a separate list from the Peers
 * tab's `default` flag and from `COMPARE_DEFAULT_COLUMN_KEYS`, same pattern.
 */
export const INDUSTRY_DEFAULT_COLUMN_KEYS: string[] = [
  "marketCap",
  "peRatio",
  "priceToBook",
  "freeCashFlow",
  "salesVarQoQ",
  "profitVarQoQ",
];

/**
 * Base result columns for the screener — always shown alongside whichever
 * metrics the user's query itself references (see `screen-results.tsx`).
 */
export const SCREENER_BASE_COLUMN_KEYS: string[] = ["marketCap", "peRatio", "roe"];

export const PEER_COLUMN_GROUPS: PeerColumnGroup[] = [
  "Price & Size",
  "Valuation",
  "Profitability",
  "P&L",
  "Leverage & Liquidity",
  "Cash Flow",
  "Assets & Investment",
  "Efficiency",
  "Growth",
  "Quarterly Results",
  "Quality Scores",
  "Dividends",
  "Price Trend",
  "Ownership & Analysts",
];

export function getPeerColumn(key: string): PeerColumnDef | undefined {
  return SCREEN_COLUMNS.find((c) => c.key === key);
}

/** Resolves selected keys to their column defs, in registry order, dropping unknown/removed keys. */
export function resolvePeerColumns(keys: string[]): PeerColumnDef[] {
  const set = new Set(keys);
  return SCREEN_COLUMNS.filter((c) => set.has(c.key as string));
}

function formatByType(column: PeerColumnDef, value: number, crAlreadyScaled: boolean): string {
  switch (column.format) {
    case "cr":
      return formatCr(crAlreadyScaled ? value : value / 1e7);
    case "inr":
      return formatINR(value);
    case "percent":
      return formatPercent(value, { signed: true });
    case "score":
      return String(Math.round(value));
    case "days":
      return `${(Math.round(value) + 0).toLocaleString("en-IN")} days`;
    case "count":
      return Math.round(value).toLocaleString("en-IN");
    case "ratio":
    default:
      return value.toFixed(2);
  }
}

const inDisplayUnit = (column: PeerColumnDef, raw: number) => (column.rawFraction ? raw * 100 : column.rawPercent ? raw / 100 : raw);

export function formatPeerValue(column: PeerColumnDef, raw: number | null | undefined): string {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return "—";
  return formatByType(column, inDisplayUnit(column, raw), false);
}

/** Scales a raw value the way charts/KPI tiles want it (fractions -> %, rupees -> Cr). */
export function toChartValue(column: PeerColumnDef, raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  const value = inDisplayUnit(column, raw);
  return column.format === "cr" ? value / 1e7 : value;
}

/** Formats an already-scaled value (output of `toChartValue`) for axis ticks/tooltips. */
export function formatChartValue(column: PeerColumnDef, value: number): string {
  return formatByType(column, value, true);
}

/**
 * Whether this metric is suited to a share-of-total pie/donut chart rather
 * than a ranking bar chart. Only absolute money amounts (`cr`) are
 * compositional across a peer group — ratios/percents/per-share values
 * (P/E, margins, EPS, price) don't sum to anything meaningful. Even for
 * `cr` metrics, a pie only makes sense when every company's value is
 * non-negative and the total is positive (Net Income, FCF, etc. can go
 * negative, which a pie can't represent).
 */
export function isShareChartEligible(column: PeerColumnDef, values: (number | null)[]): boolean {
  if (column.format !== "cr") return false;
  const nums = values.filter((v): v is number => v != null && Number.isFinite(v));
  if (nums.length === 0) return false;
  return nums.every((v) => v >= 0) && nums.reduce((a, b) => a + b, 0) > 0;
}
