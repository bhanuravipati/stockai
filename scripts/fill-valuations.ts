/**
 * Adds a valuation to saved Ready to Buy reports that have none, at today's price. Free Yahoo figures, no AI.
 *   npx tsx scripts/fill-valuations.ts --dry     ← prints, saves nothing
 *   npx tsx scripts/fill-valuations.ts
 *   npx tsx scripts/fill-valuations.ts --again   ← works out every report again, not only those with none
 *   npx tsx scripts/fill-valuations.ts --new     ← keeps each report's prices and date, and adds only what reports did not use to have:
 *                                                  the growth checks, why there is no DCF, the real growth in Lynch's rule, and no book value for companies that do not lend
 * Nothing else in a report is touched, so its score and verdict stay as they are.
 */
import "dotenv/config";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { CompanyResearchView } from "@/lib/picks/disk";
import { prepareCompany } from "@/lib/picks/prepare";
import { snapshotCompanies } from "@/lib/picks/run-deps";
import type { ValuationFacts } from "@/lib/picks/score-types";
import { valuationSentence } from "@/lib/picks/valuation";
import { mapWithConcurrency } from "@/lib/yfinance";

/** The saved valuation with only the newer parts taken from `now`. */
function withNewParts(saved: ValuationFacts, now: ValuationFacts): ValuationFacts {
  const cut = now.businessNote?.includes("not a lender");
  const views = saved.views.filter((v) => !(cut && v.id === "business"));
  const lynch = now.checks.find((c) => c.id === "lynch")!;
  const [start, mark] = [lynch.reason.split(" plus a ")[0], " plus a "];
  return {
    ...saved, views, growth: now.growth,
    businessNote: views.some((v) => v.id === "business") ? null : now.businessNote,
    checks: saved.checks.map((c) => {
      if (c.id !== "lynch" || !c.reason.startsWith("Profit growth of 50.0%")) return c;
      return lynch.pass === null ? lynch : { ...c, reason: start + mark + c.reason.split(mark)[1] };
    }),
  };
}

async function main() {
  const dry = process.argv.includes("--dry");
  const onlyNew = process.argv.includes("--new");
  const again = onlyNew || process.argv.includes("--again");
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
      console.log([`  ${valuation.businessNote ?? "business valued"}`, `  lynch: ${valuation.checks.find((c) => c.id === "lynch")!.reason}`, ...valuation.growth!.map((g) => `  growth ${g.id} ${g.pass}: ${g.reason}`)].join("\n"));
      if (dry) return;
      for (const { id, report } of empty.filter((r) => r.company.symbol === symbol)) {
        const saved = report as unknown as CompanyResearchView;
        const before = saved.assessment!.valuation;
        const filled = { ...saved, assessment: { ...saved.assessment!, valuation: onlyNew && before ? withNewParts(before, valuation) : valuation } };
        await prisma.pickReport.update({ where: { id }, data: { report: JSON.parse(JSON.stringify(filled)) as Prisma.InputJsonValue } });
      }
    } catch (error) {
      console.log(`${symbol}: ${error instanceof Error ? error.message : error}`);
      process.exitCode = 1;
    }
  });
}

main().finally(() => prisma.$disconnect());
