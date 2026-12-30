/** The database, Yahoo and the agent, wired up for both the command line and the web app. */
import { COMMAND_LINE, type Space } from "@/lib/accounts/space";
import { prisma } from "@/lib/db";
import type { AnalyzeDeps } from "./analyze";
import { fetchNumbers } from "./fetch-numbers";
import type { SavedProfile } from "./profile";
import { runPythonResearch } from "./research";

const json = (value: unknown) => JSON.parse(JSON.stringify(value));

export function prismaDeps({ owner, by }: Space = COMMAND_LINE): AnalyzeDeps {
  return {
    findCompany: (symbol) => prisma.company.findUnique({ where: { symbol } }),
    fetchNumbers,
    research: (input, onProgress) => runPythonResearch(input, { onProgress }),
    save: async (companyId, report) => {
      await prisma.sentimentReport.create({
        data: {
          owner,
          madeBy: by,
          companyId,
          verdict: report.verdict,
          score: report.score,
          confidence: report.confidence,
          priceAtVerdict: report.priceAtVerdict,
          report: json(report),
        },
      });
    },
    loadProfile: async (companyId) => {
      const row = await prisma.companyProfile.findUnique({ where: { companyId } });
      return (row?.data as unknown as SavedProfile | undefined) ?? null;
    },
    saveProfile: async (companyId, saved) => {
      const data = { data: json(saved), builtAt: new Date(saved.builtAt) };
      await prisma.companyProfile.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
    },
  };
}
