/**
 * Prints the research team's input for one company, without using AI:
 *   npx tsx scripts/picks-input.ts INFY input.json
 *   (in agents/picks) .venv/Scripts/python -m picks_agent research < input.json     ← spends AI credit
 * The web app does this itself; this is for running the agent by hand.
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { todayInIndia } from "@/lib/equity/deps";
import { prisma } from "@/lib/db";
import { prepareCompany } from "@/lib/picks/prepare";
import { PICK_QUESTIONS } from "@/lib/picks/questions";
import { snapshotCompanies } from "@/lib/picks/run-deps";
import { RunInput } from "@/lib/picks/types";

async function main() {
  const symbol = (process.argv[2] ?? "").toUpperCase();
  const file = process.argv[3];
  if (!file) throw new Error("Say which file to write, such as input.json.");
  const [company] = await snapshotCompanies([symbol]);
  if (!company) throw new Error(`${symbol || "That"} is not in the market snapshot.`);
  const prepared = await prepareCompany(company);
  if (!prepared) throw new Error("Yahoo has no price for it.");
  const today = todayInIndia();
  const input = RunInput.parse({
    runId: `${symbol.replace(/[^A-Z0-9]/g, "-")}-${today}`,
    today,
    previousRunId: null,
    instructions: "",
    questions: PICK_QUESTIONS,
    companies: [prepared.input],
  });
  writeFileSync(file, JSON.stringify(input, null, 1)); // not stdout: the Yahoo library prints notices there
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
