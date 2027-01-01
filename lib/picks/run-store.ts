/** Runs, paid research and reports in the database. Server only. */
import { createHash } from "node:crypto";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import type { Owner } from "@/lib/accounts/space";
import { prisma } from "@/lib/db";
import { documentsRoot } from "@/lib/equity/documents";
import { savedCompanies } from "@/lib/portfolio/deps";
import type { CompanyResearchView } from "./disk";
import { evidenceLabels, questionLabel } from "./labels";
import { PICK_QUESTIONS } from "./questions";
import { scoresFrom, type ReportMetrics } from "./report-metrics";
import { recentRun, type RecentRun } from "./recent";
import type { RunStore, SavedRun, StartCompany } from "./run";
import type { RunView } from "./run-view";
import { analystItem, groupScores, judge, priceItems } from "./score";
import { CompanyOutput } from "./types";
import { uploadsRoot } from "./uploads";
import type { WinnerCard } from "./winners";

const REUSE_DAYS = 7;
const ESTIMATE_FROM = 10;
const RECENT_RUNS = 20;
const STANDARD = { hold: "medium", risk: "medium" } as const;
/** Dates become text and undefined disappears, which is what a Json column needs. */
const json = (value: unknown) => JSON.parse(JSON.stringify(value));

async function companyId(company: StartCompany): Promise<string> {
  const known = (await savedCompanies([company.symbol])).get(company.symbol);
  if (known) return known.id;
  const { symbol, name, exchange, sector } = company;
  return (await prisma.company.upsert({ where: { symbol }, create: { symbol, name, exchange, sector }, update: {} })).id;
}

/** Path, size and time of every file in a folder; empty when there is no folder. */
async function fingerprint(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []);
  return Promise.all(entries.filter((e) => e.isFile()).map(async (e) => {
    const file = path.join(e.parentPath, e.name);
    const { size, mtimeMs } = await stat(file);
    return `${path.relative(folder, file)}/${size}/${mtimeMs}`;
  }));
}

/**
 * Research answers the investor's own instructions from their own files, so a change to either needs new research.
 * The shared documents folder is matched to companies by content, so any change there counts for every company.
 */
async function researchKey(symbol: string, instructions: string, owner: Owner): Promise<string> {
  const files = [
    ...(await fingerprint(path.join(uploadsRoot(owner), symbol))),
    ...(await fingerprint((owner === null && process.env.PICKS_DOCS_DIR) || documentsRoot(owner))),
  ];
  const parts = [...(owner === null ? [] : [owner]), instructions.trim().toLowerCase(), ...files.sort()];
  return parts.some(Boolean) ? createHash("sha256").update(JSON.stringify(parts)).digest("hex") : "";
}

/** The score by today's rules. */
const judgeAgain = ({ output, assessment }: CompanyResearchView) =>
  assessment ? judge({ groups: assessment.groups, risk: assessment.risk, redFlags: output.redFlags, objections: output.objections, research: output }, STANDARD) : null;

export const runStore: RunStore = {
  async save({ id, owner, by, view, ...rest }) {
    const { companies, status, ...shown } = view;
    const data = { owner, madeBy: by, status, params: json({ ...rest, view: shown }), items: json(companies), finishedAt: status === "running" ? null : new Date() };
    await prisma.pickRun.upsert({ where: { id }, create: { id, ...data }, update: data });
  },

  async load(id) {
    const row = await prisma.pickRun.findUnique({ where: { id } });
    if (!row) return null;
    const { view, ...rest } = row.params as unknown as Omit<SavedRun, "id" | "view" | "owner" | "by"> & { view: Omit<SavedRun["view"], "status" | "companies"> };
    const companies = row.items as unknown as SavedRun["view"]["companies"];
    return { id, owner: row.owner, by: row.madeBy, ...rest, view: { ...view, status: row.status as SavedRun["view"]["status"], companies } };
  },

  researchKey: (company, instructions, owner) => researchKey(company.symbol, instructions, owner),

  async freshResearch(company, key) {
    const row = await prisma.pickResearch.findFirst({
      where: {
        companyId: await companyId(company),
        instructionsKey: key,
        createdAt: { gte: new Date(Date.now() - REUSE_DAYS * 86_400_000) },
      },
      orderBy: { createdAt: "desc" },
    });
    const output = CompanyOutput.safeParse(row?.output);
    return row && output.success ? { output: output.data, researchedAt: row.createdAt } : null;
  },

  async saveResearch(company, key, output) {
    const row = await prisma.pickResearch.create({
      data: { companyId: await companyId(company), instructionsKey: key, output: json(output) },
    });
    return row.createdAt;
  },

  async saveReport(run, company, prepared, output, { researchedAt }) {
    const groups = groupScores({
      record: prepared.record,
      price: priceItems(prepared.priceFacts),
      analyst: analystItem(prepared.analyst),
      technicals: prepared.technicals,
      answers: output.answers,
      questions: PICK_QUESTIONS.map((q) => ({ id: q.id, label: questionLabel(q) })),
    });
    const judgement = judge({ groups, risk: prepared.risk, redFlags: output.redFlags, objections: output.objections, research: output }, STANDARD);
    const report: CompanyResearchView = {
      name: company.name,
      industry: prepared.input.industry,
      questions: PICK_QUESTIONS,
      labels: evidenceLabels(prepared.input.evidence, PICK_QUESTIONS, output),
      output,
      assessment: { groups, risk: prepared.risk, price: prepared.price, pricedAt: prepared.pricedAt.toISOString(), researchedAt: researchedAt.toISOString(), valuation: prepared.valuation },
    };
    const id = await companyId(company);
    const row = await prisma.pickReport.upsert({
      where: { runId_companyId: { runId: run.id, companyId: id } },
      create: { runId: run.id, companyId: id, score: judgement.total, verdict: judgement.verdict, price: prepared.price, nifty: prepared.nifty, report: json(report) },
      update: {}, // a saved report is never changed
    });
    // After a crash the report may already be there; the run must show the one that was kept.
    return judgeAgain(row.report as unknown as CompanyResearchView) ?? judgement;
  },
};

export async function readReport(runId: string, symbol: string): Promise<CompanyResearchView | null> {
  const id = (await savedCompanies([symbol])).get(symbol)?.id;
  const row = id ? await prisma.pickReport.findUnique({ where: { runId_companyId: { runId, companyId: id } } }) : null;
  if (!row) return null;
  const report = row.report as unknown as CompanyResearchView;
  const output = CompanyOutput.safeParse(report.output);
  return output.success ? { ...report, output: output.data } : null;
}

/** What the winners page needs from each finished company of a run. The page works out scores itself, so it always agrees with the report. */
export async function readCards(run: Pick<RunView, "id" | "companies">): Promise<WinnerCard[]> {
  const rows = await prisma.pickReport.findMany({ where: { runId: run.id }, select: { report: true, company: { select: { symbol: true } } } });
  return cardsOf(rows, run);
}

function cardsOf(rows: { report: unknown; company: { symbol: string } }[], run: Pick<RunView, "companies">): WinnerCard[] {
  const reused = new Set(run.companies.filter((c) => c.reused).map((c) => c.symbol));
  return rows.flatMap(({ report, company: { symbol } }) => {
    const { name, industry, assessment, output: raw } = report as unknown as CompanyResearchView;
    const parsed = CompanyOutput.safeParse(raw);
    if (!assessment || !parsed.success) return [];
    const { answers, documents, byCode, redFlags, objections, removedByReview, story } = parsed.data;
    return [{
      symbol, name, industry, reused: reused.has(symbol),
      groups: assessment.groups, risk: assessment.risk, redFlags, objections,
      research: {
        answers: answers.map(({ questionId, score }) => ({ questionId, score })),
        documents: documents.map(({ kind, status }) => ({ kind, status })),
        byCode,
      },
      headline: story.headline, caseAgainst: story.caseAgainst, removedByReview,
      pricedAt: assessment.pricedAt, researchedAt: assessment.researchedAt, valuation: assessment.valuation,
    }];
  });
}

/** The newest runs with their results, newest first. */
export async function recentRuns(owner: Owner): Promise<RecentRun[]> {
  const rows = await prisma.pickRun.findMany({
    where: { owner },
    orderBy: { createdAt: "desc" }, take: RECENT_RUNS,
    select: { id: true, status: true, items: true, createdAt: true, reports: { select: { report: true, company: { select: { symbol: true } } } } },
  });
  return rows.map(({ id, status, items, createdAt, reports }) => {
    const run = { id, status: status as RunView["status"], companies: items as unknown as RunView["companies"] };
    return recentRun(run, createdAt.toISOString(), cardsOf(reports, run));
  });
}

/** The score and fair price gap of every company this owner has a report on, by symbol. */
export async function latestScores(owner: Owner): Promise<Map<string, ReportMetrics>> {
  const rows = await prisma.pickReport.findMany({
    where: { run: { owner } },
    orderBy: { createdAt: "desc" }, distinct: ["companyId"],
    select: { report: true, createdAt: true, company: { select: { symbol: true } } },
  });
  return scoresFrom(rows.flatMap((row) => cardsOf([row], { companies: [] }).map((card) => ({ card, at: row.createdAt.toISOString() }))));
}

/** What the newest report on each of these companies says by today's rules at the standard settings, by company id. */
export async function latestVerdicts(owner: Owner, companyIds: string[]) {
  const rows = await prisma.pickReport.findMany({
    where: { run: { owner }, companyId: { in: companyIds } },
    orderBy: { createdAt: "desc" }, distinct: ["companyId"],
    select: { report: true, createdAt: true, runId: true, companyId: true, company: { select: { symbol: true } } },
  });
  return new Map(rows.flatMap((row) => cardsOf([row], { companies: [] }).map((card) => {
    const { total, verdict } = judge(card, { hold: "medium", risk: "medium" });
    return [row.companyId, { verdict, score: total, at: row.createdAt.toISOString(), runId: row.runId }] as const;
  })));
}

/** Average input tokens of recent research, for the estimate shown before starting. Null before there is any. */
export async function usualInputTokens(): Promise<number | null> {
  const rows = await prisma.pickResearch.findMany({ orderBy: { createdAt: "desc" }, take: ESTIMATE_FROM, select: { output: true } });
  const used = rows.flatMap((r) => { const o = CompanyOutput.safeParse(r.output); return o.success ? [o.data.usage.inputTokens] : []; });
  return used.length ? Math.round(used.reduce((s, n) => s + n, 0) / used.length) : null;
}
