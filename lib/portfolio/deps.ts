/** The database, Yahoo and the agent, wired up for the web app. */
import type { Space } from "@/lib/accounts/space";
import { prisma } from "@/lib/db";
import { todayInIndia } from "@/lib/equity/deps";
import { resolveCompany } from "@/lib/queries";
import { runHealthAgent } from "./agent";
import type { CheckDeps } from "./check";
import { fetchFigures } from "./fetch-figures";
import { createQueue } from "./queue";
import { matchCompany, storedAs } from "./symbols";
import { HealthReport } from "./types";

export const checkDeps: CheckDeps = { fetchFigures, runAgent: runHealthAgent, today: () => todayInIndia() };

/** Each check runs four analysts, so more at once mostly earns refusals from the search service. */
const AT_ONCE = 3;
const globalForQueue = globalThis as unknown as { healthQueue?: ReturnType<typeof createQueue> };
/** Kept on globalThis so a dev-server reload does not forget a paid run. */
export const healthQueue = (globalForQueue.healthQueue ??= createQueue(AT_ONCE));

export async function savedCompanies(symbols: string[]) {
  const wanted = symbols.flatMap(storedAs);
  const rows = await prisma.company.findMany({ where: { symbol: { in: wanted } } });
  return new Map(symbols.flatMap((s) => {
    const company = matchCompany(rows, s);
    return company ? [[s, company] as const] : [];
  }));
}

/** The company to check; one picked straight from search is added from Yahoo here. */
export async function companyToCheck(symbol: string) {
  return (await savedCompanies([symbol])).get(symbol) ?? (await resolveCompany(symbol)).company;
}

export async function saveHealthReport({ owner, by }: Space, companyId: string, report: HealthReport): Promise<void> {
  await prisma.healthReport.create({
    data: { owner, madeBy: by, companyId, health: report.health, sentiment: report.sentiment, report: JSON.parse(JSON.stringify(report)) },
  });
}

/** Null when a report was saved in an older shape this page cannot show. */
export const readReport = (value: unknown): HealthReport | null => HealthReport.safeParse(value).data ?? null;
