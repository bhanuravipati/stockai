# Three car-parts companies, 2026-12-25

One paid Haiku run: Bosch, SPR Auto Technologies and Tenneco Clean Air India. Run `bb29ad80-015d-42f3-afc1-37c019821871`. The pass marks were set before the run.

| Pass mark | Result | |
|---|---|---|
| Nothing from another company's documents | Bosch's "annual report" was its German parent's, in euros | Fail |
| At least 19 of 20 claims backed | 17 at most: 3 of the 20 are about the parent | Fail |
| Answers that move the score: at least 82% fully right | 6 of 14 (43%); 8 of 14 (57%) counting two close calls as right | Fail |
| Bosch's two scores within 8 points | Not run: the repeat would probably have read the same wrong report | Not tested |

Tokens: 4,068,217 in and 312,800 out, about $0.56 at the prices assumed here.

**Limits.** Claude graded this and wrote much of the code. 14 answers is a small sample.

## Faults and fixes

All fixes are code, with no AI. None has been tested in a paid run yet.

| Fault | Fix | Checked on |
|---|---|---|
| A foreign parent's report accepted, because it carries the name | `documents.py` refuses an annual report whose figures are in another currency and which hardly mentions rupees; the same for an uploaded one | 29 long PDFs already downloaded: only the German one refused |
| SPR's transcript blocked: its site leaves out part of its certificate chain | `search_backends.py` asks the computer's own certificate check (`truststore`). A certificate is never left unchecked | The real file: read, 23 pages |
| Bosch's presentation cut off at 60 seconds | 240 seconds a file; no new download starts after 10 minutes for one company | The real file: read, 15 pages |
| Growth from a company bought not mentioned (Bosch, SPR) | `bought_growth` in `overlooked.py` tells the analyst, then quotes the page | 54 saved reports: acts on these two only |
| "Only target is order wins" beside another answer's 7-8% growth (SPR) | `denied` in `consistent.py` quotes the other answer | Same replay |
| Past P/E 20 times too low after a split that follows the last annual results | `splitSince` in `lib/sentiment/numbers.ts` restates the older share counts; if it cannot tell, no past P/E is given | Bosch's usual P/E is 37.8 again, not 1.9 |
| Yahoo's P/B still on the shares before the split (Bosch 1.12, about 15 expected) | `trustedPb` in `lib/money.ts` leaves out a P/B that does not fit the P/E and return on equity | 504 companies: 3 left out |
| No valuation in the three reports: the dev server held older code | Server restarted; `scripts/fill-valuations.ts` run | Only the valuation changed in the saved reports |

**The saved Bosch report still rests on the German report and the wrong P/B.** Its score of 66 should not be relied on. No Bosch Limited annual report was found by the search, so a new run would have none unless it is uploaded.
