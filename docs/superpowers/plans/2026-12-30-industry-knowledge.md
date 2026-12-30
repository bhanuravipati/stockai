# Industry knowledge: judge and show each business by its own rules

Status, 30 December 2026: step 1 is built, and wider than planned. The ₹100 split turned out to work for every industry from Yahoo's accounts (97% of the 2,000 screened), so "Follow ₹100" covers all of them, with solar equipment, solar and wind power, and insurers told apart from their families. Built differently: a trade's costs are not split into materials and staff, as Yahoo mixes them; checks compare with the middle of the trade, so no range needs a source. Decided by the user the same day: no AI for this, only data that is free and at hand, and every step kept simple. So step 4 (figures read from documents by AI) is dropped; step 2 (bad loans from the official file, read by code) stays open. What follows is the proposal as written.

**The idea (the user's).** Each industry has figures that matter and figures that do not. A bank is judged by its interest margin, bad loans and cost to income. The tool should know this, value each industry the right way, and build its 3D world from it.

**What we have.** `lib/screener/families.ts` groups Yahoo's 126 industries into 19 families with five figures each, but only from general figures, and it admits what is `missing`. The 3D worlds (Stairs, Coins, Race) ask every industry almost the same things.

## What the research found

**1. Yahoo already gives us most of a bank.** Its yearly accounts hold interest earned and paid, deposits, loans and provisions. We never read them. Worked out for all 41 banks we screen (30 Dec 2026):

| Figure | Banks with it | Lowest, middle, highest |
|---|---|---|
| Interest margin (on all assets) | 41 | 2.06, 3.24, 7.36% |
| Loan growth, 1 year | 41 | -48.5, 17.8, 28.4% |
| Deposit growth, 1 year | 41 | -2.7, 13.4, 32.3% |
| Loans for each 100 of deposits | 41 | 0, 82, 100 |
| Cost of money | 41 | 2.9, 5.2, 7.4% |
| Set aside for bad loans, share of loans | 40 | -0.5, 0.79, 5.5% |
| Cost to income | 40 | 31.5, 56.3, 126% |

- Margin is on all assets; banks quote it on earning assets only, so ours is lower. HDFC Bank: ours 2.98%, its own 3.35% (quoted for Q3 FY26). Label it as ours.
- **Cost to income is wrong for banks that own an insurer**, as claims count as costs: ICICI 63%, HDFC 56%. Not to be shown until standalone accounts are read.
- The extremes (a loan book down 48%, 0 loans per deposit, 126%) must be checked by hand first.
- Other lenders are not ready: of 74, loans and provisions are known for only 18.

**2. Bad loans are in the official results file.** Banks file tagged results (XBRL) each quarter. Three public projects that read them name the same fields: `PercentageOfGrossNpa`, `PercentageOfNpa`, `CET1Ratio`, `ReturnOnAssets`, `OperatingProfitBeforeProvisionAndContingencies`, `ProvisionsOtherThanTaxAndContingencies`. Known traps: net bad loans are filed as plain `NonPerformingAssets`; some files hold 0 as a filler; some old ones have the wrong scale. The standalone file is the one to read. `agents/picks/picks_agent/results_file.py` already reads this kind of file for sales and profit, though never yet a real one. Low-cost deposits (CASA) are not among those fields.

**3. May we collect these files automatically? Not known.** NSE did not answer and BSE refused automated reading, so their terms were not read. RBI's yearly bank tables sit behind a human check. Paid data exists: Tapetide lists bad loans, CASA, insurers' embedded value and builders' pre-sales, and its commercial use needs its Enterprise plan. A person adding the file by hand is possible today.

**4. Everything else is only in company presentations**: beds filled, tonnes, deals won, homes sold, same-shop sales. Our agent can read these, at an AI cost for each company, and each company words them its own way.

**5. Valuation differs by industry.** Banks: price to book against ROE (P/E misleads). Life insurers: price to embedded value. Metals: EV/EBITDA across the cycle, as P/E looks cheapest at the peak. Builders: price to the value of land and projects. IT: P/E.

## The design: one playbook for each family

A new `lib/industry/playbooks.ts`, one entry per family, is the only place industry knowledge lives. Screens, tables, reports and worlds read it.

- **Matters**: 4 to 7 figures, each with a plain question, which side is better, a usual range and where the range comes from.
- **Ignore**: figures that mislead here, with the reason. They are hidden or greyed, never silently dropped (debt to equity for banks; one year's P/E for steel).
- **Value by**: the right yardstick, and the ones not to use.
- **World**: which scene and what each part shows.
- **Source** of each figure: accounts, official file, or company document with the page quoted.

Rules: compare only with the same kind (state banks beside state banks as well as all banks). A missing figure is shown as missing. Definitions of a figure must match before two companies are compared. Code works out every number; AI only finds stated ones and must quote them. Ranges are ours to show, never advice.

## What each family would use

Now = from accounts we can already read. File = official results file. Docs = company documents. The rows marked * come from general knowledge of the trade and need a source before they are built.

| Family | Now | File or docs | Value by |
|---|---|---|---|
| Banks | margin, loan and deposit growth, cost of money, provisions, ROA | File: bad loans, core capital, cost to income. Docs: CASA | P/B with ROE |
| Lenders | ROA, borrowing over own money | Docs: loans managed, bad loans (Stage 3), spread | P/B with ROE |
| Insurance (split from markets) | premium growth, ROE | Docs: life: new business margin, embedded value, customers who stay; general: claims and costs per 100 of premium | Life: P/embedded value |
| Fund houses, brokers, exchanges* | margin, profit per employee | Docs: money managed, active clients | P/E |
| IT | margin, sales per employee, cash | Docs: deals won, staff leaving, use of staff | P/E |
| Metals | margin in good and bad years, net debt/EBITDA | Docs: tonnes, profit per tonne | EV/EBITDA over the cycle |
| Cement | EBITDA margin, debt | Docs: capacity, plant use, EBITDA per tonne | EV/EBITDA, EV per tonne* |
| Hospitals | EBITDA margin, ROCE, building work | Docs: beds filled, income per bed | EV/EBITDA* |
| Real estate | debt, stock of homes | Docs: homes sold, cash collected | Price to project value |
| Power* | interest cover, building work, debt | Docs: megawatts, plant use | P/B, EV/EBITDA |
| Machines, construction* | days to be paid, cash from profit | Docs: order book over sales | P/E on cash-backed profit |
| Retail, brands, food* | stock days, cash loop, gross margin | Docs: same-shop sales, shops, units sold | P/E |
| Auto*, pharma*, chemicals*, energy*, travel*, transport* | as today | Docs: vehicles; approvals; prices; refining margin; rooms filled; load | P/E or EV/EBITDA |

## The worlds

One idea for all, so it is learned once: **follow ₹100 through this business.** The stations differ by trade, and at the end the person sees what is left and where it leaked.

- **Bank.** ₹100 of the bank's assets as coins. Borrowers pay interest in; savers take their share; running costs, then bad loans, then tax take theirs; what stays is the profit. Two banks side by side show why one keeps more. Later, bad loans turn red in the vault.
- **Steel, cement, oil.** The same ₹100 of sales in the worst and best year, as a tide that rises and falls.
- **Shops, brands, medicines.** Coins on a round track: stock, customer, back to cash. Slow stock leaves coins standing.
- **IT.** A row of people and the coins each brings and keeps.
- **Hospitals, hotels, power.** A building with rooms filled or empty (needs documents).
- **Builders and contractors.** Homes or orders promised, delivered and paid for (needs documents).

Stairs also takes its checks from the playbook, so banks climb on bank questions.

## Steps, each ending in something to try

1. **Banks, from accounts we already have.** The playbook, the new bank figures in tables and screens, bank checks on the Stairs, the ₹100 bank world. Free data. Check ten banks by hand against their own reports first.
2. **Bad loans and capital from the official file.** Read one real file added by hand, then decide how to collect them all.
3. **Metals, IT, shops and brands**, whose key figures we can already work out: playbooks and three worlds.
4. **Figures from documents.** Try five hospitals or builders, measure how often the figure is right and what it costs, and go on only if at least 95% are right.
5. **The rest**, and the playbook used in research reports and fair prices.

Each step has tests: known figures of real companies, no banned figure for a family, and no range without a source.

## To decide
- Start with banks?
- How to get bad loans for everybody: ask the exchanges, buy data, or let people add files.

## Sources
[Bank measures](https://www.indmoney.com/blog/stocks/how-to-analyse-bank-stocks-india); [cement](https://equitiesindia.com/sectors/cement), [hospitals](https://equitiesindia.com/sectors/healthcare-hospitals), [lenders](https://equitiesindia.com/sectors/nbfc), [IT](https://equitiesindia.com/sectors/it-services), [real estate](https://equitiesindia.com/sectors/real-estate), [insurance](https://equitiesindia.com/sectors/insurance), [metals](https://equitiesindia.com/sectors/metals-mining); fields in the bank file: [1](https://github.com/tejhq/tej-bazaar), [2](https://github.com/Am1n1602/Fin_QA), [3](https://github.com/bllubhai/stockbot-india), traps: [4](https://github.com/hipareshpatel/Insiders). These are teaching pages and other people's code, not official documents. Not read: BCG's FY26 bank review, RBI's tables, the exchanges' terms.
