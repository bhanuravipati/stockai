# Five new companies, 2026-12-25

One paid Haiku run on companies the research had not seen before: ICICI Bank, Coforge, Hitachi Energy India, Meesho and Quality Power. Run `19ea6b62-183e-4831-93ec-ab0b5da27e9d`. The pass marks were set before the run.

| Pass mark | Result | |
|---|---|---|
| At least 19 of 20 claims backed by their sources | 19 of 20 | Pass, with nothing to spare |
| Nothing from another company's documents | None; one wrong Meesho file was refused | Pass |
| Answers that move the score: compare with 82% right | 15 of 25 (60%) | Below |

All five finished with no errors, and every company had all 18 questions answered. Tokens: about 7.94M in (577,572 of them for briefs) and at least 343,227 out, so at least $0.97. The estimate was $0.70.

**Limits.** Claude graded this and wrote much of the code. 25 answers is a small sample. The other answers and the objections were not graded. Two of the ten flaws are judgement calls (ICICI and Hitachi `current_driver`); without them it is 17 of 25 (68%), still below. The four cash answers worked out by code are left out of the 25.

## The ten flawed answers

None was wrong outright: each has a true main point with a fault in it.

| Company | Question | Fault |
|---|---|---|
| ICICI Bank | latest results | Sets interest income (Rs 253 billion) against a profit estimate (Rs 143.65 billion) |
| ICICI Bank | current driver | LIC being allowed to buy shares does not lift the bank's profit |
| Coforge | latest results | Does not say that much of the 53.6% growth came from buying Encora |
| Coforge | current driver | Says no new contract value was found; its order book answer gives US$1,040 million |
| Hitachi Energy | current driver | Projects that may come up for bidding, not work won |
| Hitachi Energy | competition | The 16.6% margin is from October-December 2025, shown as Q3 CY26 |
| Meesho | order book | Leaves out orders up 17% and sales value up 23%, which are on pages the report cites |
| Meesho | competition | An unrelated sentence about results pasted in; marked down though the pressure is mainly on others |
| Quality Power | order book | Gives Rs 1,406 crore as the year-ago figure; it was Rs 830 crore, so growth was about 142%, not 43% |
| Quality Power | guidance | Says no numeric targets; its driver answer gives a 50% growth target for a joint venture |

By kind: 3 misread figures, 2 contradict another answer, 2 miss the main point, 2 answer another question, 1 pasted-in sentence. Better documents would not have fixed most of them: the right figure was already on a saved page.

## The 20 claims

Four per company, drawn by code with a fixed seed (20261225) from sentences containing a figure. The one not counted: Coforge "funded by a USD 550 million loan". The page says that, but also that the sellers were paid in shares, in a US$2.5 billion deal. One other claim (Hitachi, spending for 2026-2028) is true but its dates are on the page before the one cited.

The sample missed the three misread figures above, so 19 of 20 does not mean the figures that drive the score are safe.

## Also seen

- Hitachi Energy and Quality Power used FY25 annual reports, a year old.
- Shareholding documents were not used for any company.
