/** The database and the agent, wired up for the web app and the command line. */
import type { Space } from "@/lib/accounts/space";
import { prisma } from "@/lib/db";
import { createJobs } from "@/lib/sentiment/jobs";
import { RESEARCH_STEPS, type ResearchStep } from "./progress";
import type { ResearchReport } from "./research";

export async function saveReport({ owner, by }: Space, companyId: string, report: ResearchReport): Promise<void> {
  await prisma.equityReport.create({
    data: {
      owner,
      madeBy: by,
      companyId,
      score: report.score?.overall ?? null,
      band: report.score?.band ?? "not_enough_data",
      evidence: report.score?.evidence ?? "thin",
      status: report.verificationStatus,
      report: JSON.parse(JSON.stringify(report)),
    },
  });
}

/** Today's date in India, where these companies report. */
export const todayInIndia = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

const globalForJobs = globalThis as unknown as { researchJobs?: ReturnType<typeof createJobs<ResearchStep>> };
/** Kept on globalThis so a dev-server reload does not forget a paid run. */
export const researchJobs = (globalForJobs.researchJobs ??= createJobs(RESEARCH_STEPS));
