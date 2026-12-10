/**
 * Generate and save a sentiment report:  npm run analyze -- TCS [--numbers-only]
 */
import "dotenv/config"; // must stay first: lib/db reads DATABASE_URL when imported
import { analyzeStock } from "@/lib/sentiment/analyze";
import { fetchNumbers } from "@/lib/sentiment/fetch-numbers";
import { QUESTIONS } from "@/lib/sentiment/questions";
import type { Answer, Report } from "@/lib/sentiment/types";
import { prisma } from "@/lib/db";

function printReasons(title: string, reasons: Answer[]) {
  console.log(`\n${title}`);
  if (!reasons.length) console.log("  (none found)");
  reasons.forEach((a, i) => console.log(`  ${i + 1}. ${a.reason}`));
}

function print(r: Report) {
  console.log(`\n${r.companyName} (${r.symbol})`);
  console.log(
    `${r.verdict}  score ${r.score ?? "n/a"}  confidence ${r.confidence}  ` +
      `(${r.answers.filter((a) => a.score !== null).length}/${QUESTIONS.length} questions answered)`
  );
  if (!r.researchIncluded) console.log("Financials only: policy, competition and management not researched.");
  r.redFlags.forEach((f) => console.log(`RED FLAG: ${f.detail}`));
  printReasons("Top reasons for", r.topFor);
  printReasons("Top reasons against", r.topAgainst);
}

async function main() {
  const args = process.argv.slice(2);
  const symbol = args.find((a) => !a.startsWith("--"));
  if (!symbol) throw new Error("Usage: npm run analyze -- <SYMBOL> [--numbers-only]");

  const report = await analyzeStock(symbol, {
    findCompany: (s) => prisma.company.findUnique({ where: { symbol: s } }),
    fetchNumbers,
    save: async (companyId, r) => {
      await prisma.sentimentReport.create({
        data: {
          companyId,
          verdict: r.verdict,
          score: r.score,
          confidence: r.confidence,
          priceAtVerdict: r.priceAtVerdict,
          report: JSON.parse(JSON.stringify(r)),
        },
      });
    },
  });
  print(report);
}

main()
  .catch((error) => {
    console.error(`\nFailed: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
