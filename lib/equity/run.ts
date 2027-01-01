/** One research run, from the person's documents to the saved report. SPENDS AI CREDIT. */
import type { Space } from "@/lib/accounts/space";
import { saveReport, todayInIndia } from "./deps";
import { documentsRoot, uploadedFolder } from "./documents";
import type { ResearchStep } from "./progress";
import { runEquityResearch } from "./research";

export async function researchCompany(
  space: Space,
  symbol: string,
  company: { id: string; name: string; exchange: string; sector: string | null },
  onProgress: (step: ResearchStep, state: "working" | "done") => void
): Promise<void> {
  const docsRoot = documentsRoot(space.owner);
  const docsDir = await uploadedFolder(docsRoot, symbol);
  const input = { symbol, name: company.name, exchange: company.exchange, sector: company.sector, industry: null, today: todayInIndia(), docsDir };
  await saveReport(space, company.id, await runEquityResearch(input, { onProgress, docsRoot }));
}
