/**
 * Adds a valuation to saved Ready to Buy reports that have none, at today's price. Free Yahoo figures, no AI.
 *   npx tsx scripts/fill-valuations.ts --dry     ← prints, saves nothing
 *   npx tsx scripts/fill-valuations.ts
 *   npx tsx scripts/fill-valuations.ts --again   ← works out every report again, not only those with none
 * Nothing else in a report is touched, so its score and verdict stay as they are.
 */
import "dotenv/config";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { CompanyResearchView } from "@/lib/picks/disk";
import { prepareCompany } from "@/lib/picks/prepare";
import { snapshotCompanies } from "@/lib/picks/run-deps";
import { valuationSentence } from "@/lib/picks/valuation";
import { mapWithConcurrency } from "@/lib/yfinance";

async function main() {
  const dry = process.argv.includes("--dry");
  const again = process.argv.includes("--again");
  const rows = await prisma.pickReport.findMany({ select: { id: true, report: true, company: { select: { symbol: true } } } });
  const empty = rows.filter(({ report }) => { const { assessment } = report as unknown as CompanyResearchView; return assessment && (again || !assessment.valuation); });
  const symbols = [...new Set(empty.map((r) => r.company.symbol))];
  console.log(`${empty.length} of ${rows.length} reports to fill in.`);

  await mapWithConcurrency(symbols, 3, async (symbol) => {
    try {
      const [company] = await snapshotCompanies([symbol]);
      const prepared = company && (await prepareCompany(company));
      if (!prepared) return console.log(`${symbol}: no figures, left as it is.`);
      const { valuation } = prepared;
      console.log([`\n${symbol}: ${valuationSentence(valuation)}`, ...valuation.views.map((v) => `  ${v.id} ${Math.round(v.price)}: ${v.basis}`), `  ${valuation.assumes ?? "nothing on what the price assumes"}`,
        `  checks ${valuation.checks.map((c) => `${c.id} ${c.pass}`).join(", ")}; analysts ${valuation.analystTarget}; top ${valuation.leaders.map((l) => `${l.symbol} ${l.gap === null ? "-" : Math.round(l.gap * 100) + "%"}`).join(", ")}`].join("\n"));
      if (dry) return;
      for (const { id, report } of empty.filter((r) => r.company.symbol === symbol)) {
        const saved = report as unknown as CompanyResearchView;
        const filled = { ...saved, assessment: { ...saved.assessment!, valuation } };
        await prisma.pickReport.update({ where: { id }, data: { report: JSON.parse(JSON.stringify(filled)) as Prisma.InputJsonValue } });
      }
    } catch (error) {
      console.log(`${symbol}: ${error instanceof Error ? error.message : error}`);
      process.exitCode = 1;
    }
  });
}

main().finally(() => prisma.$disconnect());
