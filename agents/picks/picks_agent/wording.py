"""What a report prints for something people say in other words. LangChain's guide calls this query transformation; there a
model does it for every question, here a glossary does it free. Terms are those of Indian accounts and filings of any industry."""
import re

MOST = 2  # subjects in one question; each brings two phrases

# (how people say it, what reports print)
_GLOSSARY = [(re.compile(rf"\b(?:{said})", re.I), printed) for said, printed in [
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
