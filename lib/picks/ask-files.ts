/** The document pages a run saved, read straight from its folder. */
import { z } from "zod";
import { isSymbol } from "@/lib/portfolio/symbols";
import type { AskableCompany, DocumentPage } from "./ask-types";
import { isRunId, readJson, readRunInput, safeJoin } from "./disk";

/** Page id → kind of document. */
const PageKinds = z.record(z.string(), z.string());
const Sources = z.object({ sources: z.array(z.object({ id: z.string(), title: z.string() })), passages: z.record(z.string(), z.string()) });

async function pageKinds(root: string, runId: string, symbol: string): Promise<Record<string, string> | null> {
  if (!isRunId(runId) || !isSymbol(symbol)) return null;
  const file = safeJoin(root, runId, symbol, "documents", "pages.json");
  const raw = file && (await readJson(file));
  const parsed = raw && raw.ok ? PageKinds.safeParse(raw.data) : null;
  return parsed?.success && Object.keys(parsed.data).length ? parsed.data : null;
}

/** The companies of a run whose documents can be asked. */
export async function askable(root: string, runId: string): Promise<AskableCompany[]> {
  const input = await readRunInput(root, runId);
  if (!input) return [];
  const found = await Promise.all(input.companies.map(async ({ symbol, name }) => {
    const kinds = await pageKinds(root, runId, symbol);
    return kinds ? [{ symbol, name, pages: Object.keys(kinds).length }] : [];
  }));
  return found.flat();
}

/** Every saved page of the person's documents. Web pages the research read are not among them. */
export async function readPages(root: string, runId: string, symbol: string): Promise<(DocumentPage & { id: string })[]> {
  const kinds = await pageKinds(root, runId, symbol);
  const file = kinds && safeJoin(root, runId, symbol, "sources.json");
  const raw = file && (await readJson(file));
  const parsed = raw && raw.ok ? Sources.safeParse(raw.data) : null;
  if (!kinds || !parsed?.success) return [];
  const { sources, passages } = parsed.data;
  const titles = new Map(sources.map((s) => [s.id, s.title]));
  return Object.entries(kinds).flatMap(([id, kind]) => (Object.hasOwn(passages, id) ? [{ id, kind, title: titles.get(id) ?? id, text: passages[id] }] : []));
}

export async function readPage(root: string, runId: string, symbol: string, page: string): Promise<DocumentPage | null> {
  const found = (await readPages(root, runId, symbol)).find((p) => p.id === page);
  return found ? { title: found.title, kind: found.kind, text: found.text } : null;
}
