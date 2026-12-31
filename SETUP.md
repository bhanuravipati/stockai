# Setting up Nebulion on another computer

Commands are for Windows PowerShell. Where Mac or Linux differs, it says so.

## 1. What to bring from the old computer

The repository is public, so these are not in it. Carry them on a USB drive or in private storage, never through GitHub.

| Bring | Put it in | Without it |
|---|---|---|
| `.env` | the project folder | Fill in a new one (step 4) |
| `nebulion.dump`, the database | anywhere, such as `stockai-transfer` beside the project | You start with no accounts and no reports |
| `agents/picks/runs`, `agents/picks/uploads` | the same places | Past runs cannot be resumed or asked questions |
| `customer_files`, if there is one | the same place | Files added by accounts are missing |
| `agents/equity/runs`, `research_spec/stock_doc` | the same places | Older runs and company documents are missing |
| `progress` | the same place | Claude's working notes are missing |

`nebulion.dump` holds people's accounts and `.env` holds keys. Delete the copies once you are done.

To make a new export on the old computer, with the database running:

```powershell
docker compose exec db pg_dump -U nebulion -d nebulion -Fc --no-owner -f /tmp/nebulion.dump
docker compose cp db:/tmp/nebulion.dump ./nebulion.dump
```

Move that file out of the project folder afterwards, so that it is never committed.

**Not moved by any of this:** saved screens, chosen columns and the portfolio list. They live in the old browser.

## 2. Install these programs

| Program | Version used here |
|---|---|
| Git | 2.51 |
| Node.js | 24 |
| Python | 3.13 (3.11 is the oldest that will do) |
| Docker Desktop | 29 |

16 GB of memory is tight with Docker, a browser and the app open together.

## 3. Get the code

```powershell
git clone https://github.com/bhanuravipati/stockai.git
cd stockai
git checkout feature/equity-research
npm install
```

**The checkout matters:** `main` is far behind. `npm install` also makes the database client in `lib/generated`.

## 4. The settings file

Copy your old `.env` into the project folder. Or start a new one with `Copy-Item env.example .env` (Mac and Linux: `cp env.example .env`).

| Setting | What it is |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | The database. The values in `env.example` fit `docker-compose.yml` |
| `AI_SERVICE_URL` | Leave as it is. The app works without that program |
| `ANTHROPIC_API_KEY` | From the Claude Console. Needed for any AI research |
| `SENTIMENT_MODEL` | The model the agents use, unless a setting below says otherwise |
| `PICKS_MODEL`, `PICKS_LEAD_MODEL`, `PICKS_READER_MODEL` | Optional: other models for the Ready to Buy team |
| `PICKS_RUN_ENABLED`, `EQUITY_RUN_ENABLED`, `PORTFOLIO_RUN_ENABLED`, `SENTIMENT_RUN_ENABLED` | `true` lets that page start research, which **spends AI credit** |

The others are explained in `env.example`.

## 5. The database

Start Docker Desktop, then:

```powershell
docker compose up -d
```

**Then either A or B, not both.**

**A. Bring your data over.** Give the path to your file in the first line:

```powershell
docker compose cp ../stockai-transfer/nebulion.dump db:/tmp/nebulion.dump
docker compose exec db pg_restore -U nebulion -d nebulion --clean --if-exists --no-owner /tmp/nebulion.dump
```

This replaces whatever is in that database.

**B. Start empty.**

```powershell
npx prisma db push
npx prisma db seed
```

The app fetches the market from Yahoo Finance by itself once it runs; give it time before the screener is full. After signing up on the site, `npm run make:super-admin -- YOUR_EMAIL` makes that account the super admin.

Do not use `prisma migrate dev` or `prisma migrate deploy`. The first may offer to wipe the data, and the second fails on an empty database, because the migrations do not hold the whole history.

## 6. Run the app

```powershell
npm run dev
```

Open http://localhost:3000. If that port is taken, the window shows another address.

## 7. The Python agents (only for AI research)

Each agent has its own Python setup. From the project folder:

```powershell
cd agents/sentiment
python -m venv .venv
.venv/Scripts/python -m pip install -e ".[dev]"

cd ../equity
python -m venv .venv
.venv/Scripts/python -m pip install -e ../sentiment -e ".[dev]"

cd ../picks
python -m venv .venv
.venv/Scripts/python -m pip install -e ../sentiment -e ../equity -e ".[dev]"

cd ../..
```

On Mac and Linux use `python3 -m venv .venv` and `.venv/bin/python`. Do not copy the `.venv` folders from the old computer: they only work where they were made.

## 8. Check that it works

```powershell
npx tsc --noEmit
npm test
cd agents/picks
.venv/Scripts/python -m pytest -q
```

None of this spends AI credit. The agent tests take a few minutes. Then sign in and open `/screens`: companies should be listed.

## If something goes wrong

| What you see | What to do |
|---|---|
| Sign-in fails, or `ECONNREFUSED` in the window | The database is not running: open Docker Desktop, then `docker compose up -d` |
| `Can't resolve '@/lib/generated/prisma/client'` | `npx prisma generate` |
| `relation ... does not exist` | Step 5 was not finished |
| `Could not start the research agent` | Step 7 was not done for that agent |
| A research button is missing or refused | Its switch in `.env` is not `true`, or you are not on `localhost`. Restart the app after changing `.env` |
| The app stops by itself | Little memory: close other programs. Started by Claude Code, it may be stopped to save memory, so start it in a terminal of your own |
| Port 5433 is taken | Change it in `docker-compose.yml`, `DATABASE_URL` and `DIRECT_URL` |

## Carrying on with Claude Code

Open Claude Code in the project folder. It reads `CLAUDE.md` by itself, which says how the code works, the working rules and what comes next. If you copied `progress`, ask it to read the newest file there. Its own memory of past chats does not move with the code.

## Putting it online

This has not been done with the latest changes. Set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and `CRON_SECRET`, bring the hosted database up to date, then fill it with `npx tsx scripts/fill-history.ts` and `npx tsx scripts/fill-flows.ts`. The research agents run on `localhost` only.
