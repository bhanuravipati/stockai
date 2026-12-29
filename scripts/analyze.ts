/**
 * Generate and save a sentiment report:  npm run analyze -- TCS [--numbers-only] [--refresh]
 */
import "dotenv/config"; // must stay first: lib/db reads DATABASE_URL when imported
import { analyzeStock } from "@/lib/sentiment/analyze";
import { prismaDeps } from "@/lib/sentiment/deps";
import type { Answer, Report, ResearchResult } from "@/lib/sentiment/types";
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
      `(${r.answers.filter((a) => a.score !== null).length}/${r.answers.length} questions answered)`
  );
  if (!r.researchIncluded) console.log("Financials only: policy, competition and management not researched.");
  r.redFlags.forEach((f) => console.log(`RED FLAG: ${f.detail}`));
  printReasons("Top reasons for", r.topFor);
  printReasons("Top reasons against", r.topAgainst);
}

async function main() {
  const args = process.argv.slice(2);
  const symbol = args.find((a) => !a.startsWith("--"));
  if (!symbol) throw new Error("Usage: npm run analyze -- <SYMBOL> [--numbers-only] [--refresh]");

  const numbersOnly = args.includes("--numbers-only");
  let usage: ResearchResult["usage"] | undefined;
  if (!numbersOnly) console.log("Researching on the web. This takes a few minutes…");

  const deps = prismaDeps();
  const research = deps.research!;
  deps.research = numbersOnly
    ? undefined
    : async (input, onProgress) => {
        const result = await research(input, onProgress);
        usage = result.usage;
        return result;
      };

  const report = await analyzeStock(symbol, deps, {
    refresh: args.includes("--refresh"),
    onProgress: (step, state) => console.log(`  ${step}: ${state}`),
  });
  print(report);
  if (usage) {
    console.log(`\nUsed ${usage.inputTokens} input tokens, ${usage.outputTokens} output tokens, ${usage.searches} web searches.`);
  }
}

main()
  .catch((error) => {
    console.error(`\nFailed: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
