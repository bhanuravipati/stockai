"""What a report prints for something people say in other words. LangChain's guide calls this query transformation; there a
model does it for every question, here a glossary does it free. Terms are those of Indian accounts and filings of any industry."""
import re

MOST = 2  # subjects in one question; each brings two phrases

# (how people say it, what reports print)
_GLOSSARY = [(re.compile(rf"\b(?:{said})", re.I), printed) for said, printed in [
    # The first sixteen come from evals/pages.py: rows of the accounts that everyday questions missed.
    (r"advance\w* for (?:new |the )?(?:plant|equipment|machine|land|building)|paid in advance for", ("capital advances",)),
    (r"(?:pre)?paid (?:\w+ )?(?:ahead|in advance)", ("prepaid expenses",)),
    (r"interest\b.{0,40}(?:not (?:yet )?received|yet to (?:be )?received?)", ("interest accrued receivable", "accrued interest on deposits")),
    (r"customers?\b.{0,30}(?:yet to pay|still owe|to pay|not paid)", ("trade receivables", "trade receivables ageing outstanding")),
    (r"electricity|power bill|fuel bill|energy (?:bill|cost)", ("power and fuel", "power cost per kWh")),
    (r"travel\w* (?:cost|expense|bill)|sp[ae]n\w+ on travel", ("travelling and conveyance expenses",)),
    (r"long.term (?:liabilit|dues)", ("total non-current liabilities",)),
    (r"short.term (?:liabilit)", ("total current liabilities",)),
    (r"\brents?\b.{0,20}(?:lease|pa(?:y|id))|leases?\b.{0,20}\bpa(?:y|id)", ("payment of lease liabilities", "lease expense short-term leases")),
    (r"associate", ("share of profit loss of associate",)),
    (r"tax\b.{0,30}(?:in cash|actually)", ("income taxes paid net of refund",)),
    (r"small(?:er)? (?:business|firm|compan|supplier)", ("directly sourced from MSMEs small producers",)),
    (r"borrow\w* more|pa(?:y|id)\w* (?:back|off) (?:its )?(?:loan|debt|borrowing)", ("proceeds from borrowings repayment of borrowings",)),
    (r"half.finished|unfinished", ("work-in-progress inventories",)),
    (r"softwares? (?:licen|cost)|licen[cs]es? for software", ("software license expenses",)),
    (r"plan\w* to spend|capex|spend\w* on (?:new )?(?:plant|expan)", ("capex planned", "capital expenditure for the year")),
    # Headings that Schedule III of the Companies Act has every company's accounts print.
    (r"(?:cost|price|sp[ae]n\w+) (?:of |on )?(?:raw )?materials?\b", ("cost of materials consumed",)),
    (r"wear and tear|depreciat|writ\w+ down of (?:plant|machine)", ("depreciation and amortisation expense",)),
    (r"(?:sp[ae]n\w+|cost)\b.{0,20}\b(?:advert|marketing|promotion)|advert\w+ (?:cost|spend|bill)", ("advertisement and sales promotion expenses",)),
    (r"(?:lawyer|consultant|legal|adviser)s?'? (?:fee|cost|bill|pay)|sp[ae]n\w+ on (?:lawyer|consultant)", ("legal and professional charges",)),
    (r"(?:freight|transport|shipping|deliver\w+) (?:cost|bill|charge)", ("freight and forwarding charges",)),
    (r"(?:repair|maintenance|upkeep) ?(?:cost|bill)?|sp[ae]n\w+ on repair", ("repairs and maintenance",)),
    (r"auditors?'?\b.{0,30}\b(?:paid|fee|earn|cost)|(?:paid|fee\w*) (?:to |of )?(?:the )?auditor", ("payment to auditors statutory audit fee certification", "auditors remuneration")),
    (r"one.time|one.off|unusual (?:item|cost|gain)", ("exceptional items", "one-time")),
    (r"(?:business|unit|operation)s?\b.{0,20}\b(?:discontinued|closed|shut|stopped)|discontinued", ("profit loss from discontinued operations",)),
    (r"writ\w+ off|uncollect", ("bad debts written off", "impairment loss on financial assets")),
    (r"stakes? in other compan|invest\w* in (?:unlisted|unquoted|listed|quoted|other) (?:compan|firm|share)", ("aggregate value of unquoted investments", "non-current investments equity instruments")),
    (r"cash (?:in|at) (?:the )?bank|bank (?:deposit|balance)|fixed deposit|money in the bank", ("cash and cash equivalents balances with banks", "deposits with original maturity")),
    (r"goodwill|paid over (?:the )?(?:book|fair) value", ("goodwill on consolidation impairment",)),
    (r"brands? and softwares?|intangible|patents? owned", ("other intangible assets", "intangible assets under development")),
    (r"lent to (?:staff|employee|worker)|loans? to (?:staff|employee|worker)", ("loans to staff employees unsecured considered good",)),
    (r"(?:paid|money|advance\w*) (?:\w+ ){0,3}(?:by|from) (?:customer|buyer)s? (?:in advance|before)|advances? from (?:customer|buyer)", ("advance from customers contract liabilities",)),
    (r"shares? (?:capital )?(?:may|can) (?:be )?(?:issue|the)|(?:share )?capital\b.{0,40}\b(?:issue|paid.up|authori)", ("authorised share capital", "issued subscribed and paid-up equity shares")),
    (r"(?:number of )?shares (?:in issue|outstanding|exist)", ("shares outstanding at the end of the year",)),
    (r"kept in reserve|(?:moved|transferred|put) (?:in)?to (?:\w+ )?reserve|retained", ("transfer to reserve", "retained earnings other equity")),
    (r"pension|retirement (?:benefit|cost)|gratuity|leave (?:pay|encash)", ("present value of defined benefit obligation gratuity", "provision for employee benefits compensated absences")),
    (r"provident fund", ("contribution to provident fund", "defined contribution plan")),
    (r"labou?r (?:code|law)", ("new labour codes incremental impact gratuity past service cost",)),
    (r"tax (?:to be paid|due|saved) later|deferred", ("deferred tax assets liabilities net",)),
    (r"(?:profit|earn\w+) (?:for|per|on) (?:each|every|a|one) share", ("earnings per share basic and diluted",)),
    (r"(?:belong\w*|due|goes) to (?:\w+ )?(?:outside|minority|other|own|its) ?(?:\w+ )?(?:share|owner|investor|holder)", ("profit attributable to owners of the company", "non-controlling interests")),
    (r"(?:staff|employee)s?'? (?:share|stock) (?:award|grant|option|scheme)|share (?:award|grant)|(?:award|grant)\w* (?:of )?shares", ("share-based payment stock options granted RSU",)),
    (r"interest\b.{0,25}\b(?:rate|charge)\b.{0,40}\b(?:loan|credit|bank|borrow)|(?:loan|credit)\b.{0,30}\binterest rate", ("rate of interest per annum repo spread MCLR", "terms of repayment of term loans")),
    (r"return on (?:capital|equity|net worth|investment)", ("ratios return on capital employed return on equity", "return on net worth")),
    (r"(?:foreign exchange|foreign currency|dollars?) (?:\w+ ){0,3}(?:earn|spen|spent)|hedg", ("foreign exchange earnings and outgo", "hedging foreign currency exposure")),
    # Headings that SEBI's sustainability report (BRSR) has the thousand largest companies print.
    (r"(?:how much|use of|total) water|water (?:use|usage|saved|consum|need)", ("total volume of water consumption", "water intensity")),
    (r"waste ?water|sewage|effluent", ("water discharge treatment zero liquid discharge", "wastewater recycled")),
    (r"(?:waste|scrap|rubbish)\b.{0,20}\b(?:recycl|landfill|made|generat|produc)", ("total waste generated recycled disposed",)),
    (r"(?:green|clean|renewable|solar|wind) (?:power|energy|electric|source)|energy (?:use|usage|need)", ("energy consumed from renewable sources", "share of renewable electricity in total")),
    (r"days\b.{0,40}\b(?:pay|suppl)|how (?:quickly|fast|soon)\b.{0,20}\bpay\w* (?:its |their )?(?:suppl|vendor)", ("number of days of accounts payables",)),
    (r"(?:wages?|pay)\b.{0,30}\b(?:women|female)|(?:women|female)\b.{0,30}\b(?:wages?|pay)\b", ("gross wages paid to females as % of total wages", "median remuneration female male")),
    (r"(?:how many|share of|number of) (?:women|female)|women (?:in|on|work)", ("female employees workers total number", "participation of women board of directors")),
    (r"disab|differently.abled|handicap", ("differently abled employees and workers",)),
    (r"train(?:ed|ing) (?:of |for |given )?(?:staff|employee|worker)|(?:staff|employee|worker)s? (?:were |are |been )?train", ("details of training given to employees and workers", "training and awareness programmes")),
    (r"(?:staff|employee|worker)s?\b.{0,20}\b(?:review|apprais)|(?:review|apprais)\w*\b.{0,20}\bperformance", ("performance and career development reviews of employees",)),
    (r"brib|corrupt|kickback", ("disciplinary action bribery corruption", "anti-corruption or anti-bribery policy")),
    (r"harass", ("complaints sexual harassment POSH",)),
    (r"suppliers?\b.{0,40}\b(?:check|assess|audit)|(?:check|assess|audit)\w*\b.{0,20}\bsuppliers", ("value chain partners assessed by value of business",)),
    (r"packag\w*\b.{0,30}\brecycl|recycl\w*\b.{0,30}\b(?:packag|plastic|material)", ("recyclable plastic packaging", "recycled or reused input material to total material")),
    (r"(?:maternity|paternity|parental)|back (?:to work )?after (?:a )?(?:baby|child|birth)", ("return to work and retention rates parental leave",)),
    (r"(?:customer|consumer)s?'? complain|complaints? (?:from|by) (?:customer|consumer)", ("consumer complaints received pending resolution",)),
    (r"charit|donat|social (?:work|project|spend)|giv\w+ (?:back )?to (?:society|communit)|\bCSR\b", ("corporate social responsibility CSR expenditure amount spent", "CSR projects beneficiaries")),
    # What management says on a call.
    (r"(?:plants?|factor\w+|mills?|machines?)\b.{0,20}\b(?:full|busy|used|running)|how full|how busy", ("capacity utilization", "occupancy")),
    (r"(?:raised|raise|put up|increas\w+|passed? on)\b.{0,25}\bprices|price (?:rise|hike|increase)", ("price increases taken commodity inflation", "price hike")),
    (r"(?:expect|aim|target|guid|hope|plan)\w*\b.{0,40}\b(?:margin|growth|sales|revenue)|(?:margin|growth|sales|revenue)\b.{0,40}\b(?:expect|aim|target|guid)", ("guidance for the year", "we expect growth margin")),
    (r"(?:compan\w+|firms?|business\w*) (?:did |has |have |was |were )?(?:\w+ ){0,3}(?:buy|bought|acquired|take over|taken over)|(?:buy|bought|acquire)\w*\b.{0,30}\b(?:compan|firm|business)", ("acquisition completed acquired 100% stake purchase consideration", "business combination")),
    (r"(?:pa(?:y|id)|cost)\w*\b.{0,30}\b(?:acquisition|takeover|purchase of the)|(?:acquisition|takeover)\b.{0,30}\b(?:cost|paid|fund)", ("purchase consideration for the acquisition", "acquisition funded by")),
    # Subjects from the first question sets.
    (r"insider|affiliate|connected (?:part|entit|person)|related (?:part|compan)|promoter\w* (?:dealing|entit|transaction)|group (?:entit|compan)\w* (?:dealing|loan|balance)|owners?'? famil", ("related party transactions", "balances outstanding with related parties")),
    (r"external accountant|statutory examiner|clean (?:bill|sign|opinion|report)|audit\w* (?:opinion|sign|verdict)", ("independent auditor's report opinion", "give a true and fair view in conformity")),
    (r"bad loan|loans?\b.{0,25}\b(?:gone bad|overdue|unpaid|sour)|non.?performing|default(?:ed|ing) (?:loan|borrower)", ("gross NPA net NPA", "gross stage 3 assets")),
    (r"repossess|foreclos|seized (?:propert|asset|collateral)|taken over from", ("assets acquired in satisfaction of debt", "assets held for sale")),
    (r"(?:set aside|cushion|cover) (?:for|against) (?:bad|loan|default)|loan loss", ("expected credit loss allowance", "provision coverage ratio")),
    (r"(?:capital|safety) (?:cushion|buffer|strength)|enough capital", ("capital adequacy ratio CRAR", "tier I capital")),
    (r"cost of (?:money|funds|borrowing)|pa(?:ys?|id) to borrow|interest (?:\w+ ){0,4}(?:paid|pay)|interest bill", ("finance costs", "average cost of borrowings")),
    (r"(?:profit|income|corporate) tax|tax(?:es)? (?:bill|rate|paid|owed)", ("total tax expense current tax", "effective tax rate")),
    (r"(?:one|single|big\w*|large\w*|main|few) (?:\w+ )?(?:buyer|customer|client)|(?:customer|client|buyer) (?:concentration|dependen)", ("major customers 10% or more of revenue", "revenue from top five customers")),
    (r"owed by (?:customer|buyer|client)|(?:customer|buyer|client)s? (?:still )?owe|unpaid bill|late payment|slow.paying", ("trade receivables considered good unsecured", "trade receivables ageing outstanding")),
    (r"owe\w* (?:to )?(?:its |their |the )?(?:supplier|vendor)|unpaid supplier", ("trade payables ageing", "total outstanding dues of micro enterprises")),
    (r"unsold|stock (?:level|pil)|goods in (?:hand|stock)|warehouse stock", ("inventories finished goods", "inventories raw materials work-in-progress")),
    (r"backlog|unfilled|pending (?:order|contract)|orders? in hand|work in hand", ("order book", "unexecuted orders remaining performance obligations")),
    (r"new (?:factor|plant|facilit)|being built|expan(?:d|sion)", ("capital work-in-progress", "capital expenditure commissioning capacity")),
    (r"(?:sp[ae]n\w+|buy\w*|bought) (?:on |of )?(?:new )?(?:plant|factor|machine|equipment|building|computer|land|software)", ("purchase of property plant and equipment and intangibles", "additions to property plant and equipment")),
    (r"law ?suit|legal (?:trouble|fight|case|claim)|court case|tax (?:demand|dispute|fight|appeal|argument)|(?:fight|dispute|argument)\w* (?:with|over) (?:the )?(?:tax|government)|sued", ("contingent liabilities claims not acknowledged as debts", "disputed statutory dues")),
    (r"profitab\w+ (?:rate|outlook)|operating profitab|spread pressure|how profitable", ("EBITDA margin", "margins maintained")),
    (r"industry rank|market (?:position|standing)|leading (?:share|position)|how (?:big|large) .{0,30} in its industry", ("market share", "largest in India")),
    (r"product research|r ?& ?d|innovation (?:cost|spend)|spen\w+ on research|engineering innovation", ("research and development expense", "expenditure on research and development")),
    (r"government (?:help|support|aid|incentive|money)|subsid(?:y|ies\b)|state support", ("government grant", "production linked incentive")),
    (r"overseas sale|sell\w* abroad|foreign (?:customer|sale)|exports?|sales outside", ("revenue by geography outside India", "geographical markets")),
    (r"(?:weak\w*|fall\w*|strong\w*|swing\w*) (?:in )?(?:the )?(?:rupee|currency|dollar)|(?:rupee|exchange rate) (?:move|swing|fall|risk)", ("unhedged foreign currency exposure", "foreign currency risk sensitivity")),
    (r"interest rate (?:rise|move|change|risk)|rates? (?:rise|go up)", ("interest rate risk sensitivity", "floating rate borrowings")),
    (r"cash crunch|run(?:s|ning)? (?:out of|short of) cash|bills due|short.term (?:cash|bill|dues)", ("liquidity risk maturity contractual cash flows", "undrawn borrowing facilities")),
    (r"people (?:quit|leav)|staff (?:turnover|exit|leav)|employees? (?:quit|leav)|quitting", ("attrition", "employee turnover rate")),
    (r"staff (?:cost|pay|bill)|wage bill|salar", ("employee benefits expense", "salaries wages and bonus")),
    (r"(?:boss|director|management|executive|ceo|chief\w*)\w*'? (?:pay|salar|earn|paid)|pay of (?:the )?(?:boss|director|management)", ("remuneration of directors key managerial personnel", "ratio of remuneration of each director to median")),
    (r"(?:cash|money|profit)s? (?:returned|given|paid) (?:back )?to (?:share|owner|investor)|payout", ("dividend per equity share", "dividend distribution buyback")),
    (r"collateral|assets? given as security|what secures", ("secured by charge hypothecation", "security for borrowings first pari passu charge")),
    (r"loans? (?:taken|owed)|total debt|how much debt|indebted", ("borrowings non-current current", "debt equity ratio")),
    (r"(?:owner|founder|promoter|famil)\w*'? (?:stake|holding|share of|ownership|own)|(?:owned|held|controlled) by (?:its |the )?(?:founder|promoter|famil|owner)", ("shareholding pattern promoter and promoter group", "shares held by promoters % of total shares")),
    (r"subsidiar\w+ (?:lose|loss|perform|do)|group firms|(?:other|smaller|sister) (?:compan|business|firm)\w* (?:\w+ ){0,4}own|owned (?:compan|business|firm)", ("salient features of subsidiaries Form AOC-1", "share in profit or loss of subsidiaries")),
    (r"(?:key|main|few|single|big\w*) (?:supplier|vendor)|supplier (?:concentration|dependen)|bought from abroad|imported", ("concentration of purchases with top suppliers", "imported raw materials")),
    (r"hack|data (?:theft|leak)|cyber", ("cyber security incidents data breaches", "information security risk")),
    (r"theft|embezzl|cheat|stole", ("fraud reported", "instances of fraud by officers or employees")),
    (r"climate|pollution|carbon|environmental harm", ("greenhouse gas emissions scope 1 scope 2", "climate change risk")),
    (r"insur(?:ed|ance)|protect\w* (?:\w+ ){0,4}(?:against|from) (?:accident|fire|damage|theft)|fire damage", ("insurance expenses", "insurance premium")),
    (r"worker safety|injur|accidents? at (?:work|plant|site)", ("lost time injury frequency rate", "safety related incidents fatalities")),
]]


def report_words(asked: list[str]) -> list[str]:
    """Phrases a report would print for what is asked, none when the glossary does not know the subject."""
    text = " | ".join(asked)
    hits = [(m.start(), printed) for said, printed in _GLOSSARY if (m := said.search(text))]
    return [phrase for _, printed in sorted(hits, key=lambda h: h[0])[:MOST] for phrase in printed]


_YEAR = r"fy\s*['’]?\s*"
_SPELLINGS = [(re.compile(pattern, re.I), plain) for pattern, plain in [
    (r"\bfiscal\s+(?:year\s+)?20(\d\d)\b", r"FY\1"),
    (rf"\b{_YEAR}20\d\d\s*[-–]\s*(?:20)?(\d\d)\b", r"FY\1"),
    (r"\b([qh][1-4])\s?[-–]?\s?20(\d\d)\b", r"\1 FY\2"),
    (rf"\b([qh][1-4])\s*[-–]?\s*{_YEAR}(?:20)?(\d\d)\b", r"\1 FY\2"),
    (rf"\b{_YEAR}(?:20)?(\d\d)\b", r"FY\1"),
]]
_QUARTER = re.compile(r"\b(jun|sep|dec|mar)[a-z]*(?:\s+20(\d\d))?\s+quarter\b", re.I)
_NUMBER = {"jun": 1, "sep": 2, "dec": 3, "mar": 4}


def plain_periods(text: str) -> str:
    """Q2FY27, Q2 FY'27 and Q2-2027 are one quarter, and FY 2025-26 and fiscal 2026 one year."""
    for pattern, plain in _SPELLINGS:
        text = pattern.sub(plain, text)
    return text


def quarters(text: str) -> str:
    """The September 2026 quarter as reports count it, Q2 FY27, for a year that ends in March."""
    named = [(_NUMBER[m[1].lower()], m[2]) for m in _QUARTER.finditer(text)]
    return " ".join(f"Q{n} FY{(int(year) + (n < 4)) % 100:02}" if year else f"Q{n}" for n, year in named)
