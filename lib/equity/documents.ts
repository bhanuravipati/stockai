/** Rules for the PDFs a person adds for one company. The research agent reads whatever is in that company's folder. */
import { readdir } from "node:fs/promises";
import path from "node:path";
import { ownerFolder, type Owner } from "@/lib/accounts/space";

export const MAX_FILES = 10;
export const MAX_BYTES = 50 * 1024 * 1024;
const SYMBOL = /^[A-Z0-9&_-]{1,30}$/;

/** The documents folder the agent reads. The product's own is the one `agents/equity/equity_agent/server.py` names; a run is told of any other. */
export const documentsRoot = (owner: Owner, env: Record<string, string | undefined> = process.env): string =>
  ownerFolder(owner, env.EQUITY_DOCS_DIR || "research_spec/stock_doc", "research", env);

export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[<>:"|?*\u0000-\u001f]/g, "_").replace(/^\.+/, "").trim();
  return cleaned.replace(/\.pdf$/i, ".pdf");
}

export function companyFolder(root: string, symbol: string): string {
  if (!SYMBOL.test(symbol)) throw new Error("Not a company symbol.");
  return path.join(root, symbol);
}

/** What is wrong with this upload, or null when it can be kept. */
export function checkUpload(file: { name: string; bytes: Buffer; size?: number }, already: number): string | null {
  if (!/\.pdf$/i.test(safeFileName(file.name))) return "Only PDF files can be added.";
  if ((file.size ?? file.bytes.length) > MAX_BYTES) return `${file.name} is too large (the limit is ${MAX_BYTES / 1024 / 1024} MB).`;
  if (file.bytes.length === 0) return `${file.name} is empty.`;
  if (file.bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return `${file.name} is not a PDF.`;
  if (already >= MAX_FILES) return `At most ${MAX_FILES} documents can be kept for one company.`;
  return null;
}

/** The folder to give the agent for this company: only when the person has added a PDF for it. */
export async function uploadedFolder(root: string, symbol: string): Promise<string | undefined> {
  const folder = companyFolder(root, symbol);
  const names = await readdir(folder).catch(() => [] as string[]);
  return names.some((n) => /\.pdf$/i.test(n)) ? folder : undefined;
}
