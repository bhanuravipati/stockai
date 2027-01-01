/** What each tool last said about these companies, for one owner. Server only. */
import type { Owner } from "@/lib/accounts/space";
import { prisma } from "@/lib/db";
import type { Band } from "@/lib/equity/view";
import { latestVerdicts } from "@/lib/picks/run-store";
import { savedCompanies } from "@/lib/portfolio/deps";
import type { Verdict } from "@/lib/sentiment/types";
import type { SavedReports } from "./analyse";

export async function savedReports(owner: Owner, symbols: string[]): Promise<Map<string, SavedReports>> {
  const companies = await savedCompanies(symbols);
  const ids = [...new Set([...companies.values()].map((c) => c.id))];
  const newest = { orderBy: { createdAt: "desc" as const }, distinct: ["companyId" as const] };
  const [sentiment, research, picks] = await Promise.all([
    // One made from the numbers alone, without AI, is not an analysis.
    prisma.sentimentReport.findMany({ where: { owner, companyId: { in: ids }, report: { path: ["researchIncluded"], equals: true } }, ...newest, select: { companyId: true, verdict: true, score: true, createdAt: true } }),
    prisma.equityReport.findMany({ where: { owner, companyId: { in: ids } }, ...newest, select: { companyId: true, band: true, score: true, createdAt: true } }),
    latestVerdicts(owner, ids),
  ]);
  const sentimentOf = new Map(sentiment.map((r) => [r.companyId, { verdict: r.verdict as Verdict, score: r.score, at: r.createdAt.toISOString() }]));
  const researchOf = new Map(research.map((r) => [r.companyId, { band: r.band as Band, score: r.score, at: r.createdAt.toISOString() }]));
  return new Map(symbols.map((symbol) => {
    const id = companies.get(symbol)?.id ?? "";
    return [symbol, { sentiment: sentimentOf.get(id) ?? null, research: researchOf.get(id) ?? null, picks: picks.get(id) ?? null }];
  }));
}
