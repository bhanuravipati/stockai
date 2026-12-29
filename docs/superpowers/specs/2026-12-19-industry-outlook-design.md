# Industry outlook

**Why:** the user wants the report to say where the company's industry is heading, not only how the company is doing. Approved by the user on 19 December 2026.

## Decided
- A new specialist, `industry-analyst`, covers this company's industry: demand and cycle, regulation, competition, peer trends. `macro-analyst` narrows to the whole economy: rates, inflation, the rupee, policy.
- Show only. The nine categories and their weights do not change. The industry's tailwinds and headwinds join the macro ones in the existing Economy category (5 of 100); the same driver must not count twice.
- Sources stay the user's documents and Yahoo Finance. No web search. Every point is cited and verified like the other specialists' findings.
- Works for any company and industry; nothing company-specific in code or prompts.

## Report field (camelCase on the wire)
`industryOutlook` is null or absent in older reports and when nothing could be verified.

| Field | Type |
|---|---|
| `industry` | string |
| `outlook` | `positive`, `neutral`, `negative` or `not_clear` |
| `cycleStage` | `recovery`, `expansion`, `peak`, `slowdown` or `not_clear` |
| `summary` | Claim[] |
| `demand`, `regulation`, `competition`, `peerTrends` | Claim[], may be empty |
| `drivers` | same shape as the report's `drivers` |
| `gaps` | string[] |

`Claim` is `{ text, citations }`, with at least one citation. Cited sections also appear in `sources`. The run reports progress as step `industry`, between `macro` and `sentiment`.

## Page
An "Industry outlook" section above "What to expect next": the outlook, the cycle stage, the summary, the four topics that have findings, tailwinds and headwinds, and gaps. It says it is not a forecast and is left out when the field is missing.

## Approaches
1. **New specialist, macro narrowed (picked).** Clear scopes; one more paid sub-agent per run.
2. Widen `macro-analyst`. Cheaper, but one agent would cover two subjects thinly.
3. A tenth scored category. Would change the weights the user set.

## Who builds what
Agent, schema, verification, scoring input: the `agents/equity` session. `lib/equity`, `components/research`: the app session.
