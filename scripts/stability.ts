/**
 * Runs one company several times and reports how much the verdict moves. Saves nothing.
 * This spends AI credit:  npx tsx scripts/stability.ts TCS [runs]
 */
import "dotenv/config"; // must stay first: lib/db reads DATABASE_URL when imported
import { analyzeStock, type AnalyzeDeps } from "@/lib/sentiment/analyze";
import { prismaDeps } from "@/lib/sentiment/deps";
import type { SavedProfile } from "@/lib/sentiment/profile";
import { stability } from "@/lib/sentiment/stability";
import { prisma } from "@/lib/db";

async function main() {
  const [symbol, count = "3"] = process.argv.slice(2);
  if (!symbol) throw new Error("Usage: npx tsx scripts/stability.ts <SYMBOL> [runs]");

  const real = prismaDeps();
  // The first run builds the profile and question list; the rest reuse them, as the app would.
  let profile: SavedProfile | null = null;
  const deps: AnalyzeDeps = {
    ...real,
    research: async (input, onProgress) => {
      const result = await real.research!(input, onProgress);
      const { inputTokens, outputTokens, searches } = result.usage;
      console.log(`  ${inputTokens} input tokens, ${outputTokens} output tokens, ${searches} searches`);
      return result;
    },
    save: async () => {},
    loadProfile: async () => profile,
    saveProfile: async (_companyId, saved) => {
      profile = saved;
    },
  };

  const runs = [];
  for (let n = 1; n <= Number(count); n++) {
    console.log(`Run ${n} of ${count}`);
    const report = await analyzeStock(symbol, deps);
    console.log(`  ${report.verdict}  score ${report.score ?? "n/a"}  confidence ${report.confidence}`);
    runs.push(report);
  }

  const result = stability(runs);
  console.log(`\nSame verdict: ${result.sameVerdict ? "yes" : "no"}. Score spread: ${result.spread ?? "n/a"}.`);
  console.log(result.passed ? "Stable enough." : "Not stable enough (target: same verdict, spread 10 or less).");
  if (!result.passed) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(`\nFailed: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
