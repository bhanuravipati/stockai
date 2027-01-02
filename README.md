# Nebulion

A research app for Indian stocks (NSE and BSE). Look up a company, screen the whole market, and let a team of AI agents read annual reports and news and write a report with its sources.

**Setting it up on a computer: [SETUP.md](SETUP.md).** How the code works, and the rules for changing it: [CLAUDE.md](CLAUDE.md).

For research and information only. This is not investment advice.

## What it does

| Page | What it is for | Spends AI credit |
|---|---|---|
| `/` | The page a visitor sees. Signed in, it goes to `/screens` | No |
| `/our-research` | How often our AI is right, with the test questions | No |
| `/screens` | Screen about 2,000 companies on about 200 figures, with charts and a 3D market | No |
| `/company/SYMBOL/technical` | Reads the price chart by fixed rules, from very bearish to very bullish, and shows each signal on the chart, with drawing and measuring tools | No |
| `/company/SYMBOL` | Overview, SWOT, statements, peers, ratios, news, depth and the research report | Only a new report |
| `/compare`, `/industry` | Companies side by side; a whole sector | No |
| `/ready-to-buy` | Ranks companies and researches them from their documents; ask those documents questions afterwards | Research and questions |
| `/ready-to-buy/track-record` | Each past verdict beside the Nifty | No |
| `/portfolio` | A health check of the shares you hold | The check |
| `/admin`, `/team` | Dashboards for the super admin and for an organization's admin | No |

Everything that starts paid research is off until it is switched on in `.env`, and then works on `localhost` only.

## How it fits together

```
Browser ── Next.js app (app/, components/, lib/) ── PostgreSQL (Docker, port 5433)
                 │                    │
                 │                    └── Yahoo Finance: prices, statements, the market list
                 └── Python agents (agents/), started when research is asked for ── Claude API, web search
```

- **PostgreSQL** keeps accounts, reports and a saved copy of the market, so pages do not wait for Yahoo Finance.
- **The Ready to Buy team** (`agents/picks`): a lead plans, five analysts research, then a challenger argues against the result, a checker compares each claim with its page, and a writer tells the story. The score is worked out by code, never by the AI.
- **ai-service** (`AI_SERVICE_URL`) is a separate program for live prices and background scraping. It is not in this repository, and the app works without it.

## Folders

| Folder | What is in it |
|---|---|
| `app/` | Pages and API routes |
| `components/` | What the pages are built from |
| `lib/` | The logic: figures, screener, scoring, accounts. Tests stand beside the code |
| `agents/sentiment` | Shared agent tools, the sentiment score and the portfolio health check |
| `agents/equity` | The research score out of 100, and reading of PDF, Word and Excel files |
| `agents/picks` | The Ready to Buy team, its tests, and its evaluations in `evals/` |
| `prisma/` | The database's tables |
| `scripts/` | Commands run by hand |
| `docs/superpowers/` | A design or plan for each feature, by date |

## Everyday commands

```bash
docker compose up -d     # the database
npm run dev              # the app, at http://localhost:3000
npm test                 # web tests
npx tsc --noEmit         # type check
npm run build            # production build
```

Agent tests, in `agents/picks` (likewise in `equity` and `sentiment`): `.venv/Scripts/python -m pytest -q` on Windows, `.venv/bin/python -m pytest -q` on Mac and Linux. No test spends AI credit.

## Built with

Next.js 16, React 19, TypeScript, Tailwind 4, Prisma 7, PostgreSQL 16, Better Auth, Recharts, KLineChart, three.js; Python with LangGraph and Deep Agents; Claude models.
