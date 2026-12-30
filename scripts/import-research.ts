/**
 * Saves a report the research agent already wrote, so the Research tab can show it without a new paid run.
 * npm run import:research -- agents/equity/runs/SYMBOL/RUN/report.json
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { COMMAND_LINE } from "@/lib/accounts/space";
import { prisma } from "@/lib/db";
import { saveReport } from "@/lib/equity/deps";
import { parseReport } from "@/lib/equity/research";

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("Give the path of a report.json file.");
  const report = parseReport(JSON.parse(await readFile(file, "utf8")));
  const company = await prisma.company.upsert({
    where: { symbol: report.symbol },
    create: { symbol: report.symbol, name: report.companyName, exchange: report.exchange, sector: report.classification.sector },
    update: {},
  });
  await saveReport(COMMAND_LINE, company.id, report);
  console.log(`Saved the ${report.symbol} report of ${report.asOf}: ${report.score?.overall ?? "no"} score.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
