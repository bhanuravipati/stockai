import { copyFile, mkdir, readdir, rename, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { ownerFolder, type Owner } from "@/lib/accounts/space";
import { checkUpload, safeFileName } from "@/lib/equity/documents";
import { isSymbol } from "@/lib/portfolio/symbols";
import { DOCUMENT_ORDER, type AddedFile } from "./document-slots";
import type { DocumentKind } from "./documents-view";

export { safeFileName };

const DOCUMENT_KINDS = DOCUMENT_ORDER.map((d) => d.kind);

const MAX_SHEET_BYTES = 5 * 1024 * 1024;
const VALID_KINDS: ReadonlySet<string> = new Set(DOCUMENT_KINDS);

export const uploadsRoot = (owner: Owner, env: Record<string, string | undefined> = process.env): string =>
  ownerFolder(owner, env.PICKS_UPLOADS_DIR || "agents/picks/uploads", "picks", env);

export const isDocumentKind = (value: unknown): value is DocumentKind =>
  typeof value === "string" && VALID_KINDS.has(value);

export const kindLimit = (kind: DocumentKind): number => DOCUMENT_ORDER.find((d) => d.kind === kind)!.limit;

/** People keep the shareholding pattern as a spreadsheet, and results are filed as XML; every other document must be a PDF. */
const allowedName = (kind: DocumentKind, name: string): boolean =>
  (kind === "shareholding" ? /\.(pdf|xlsx|csv)$/i : kind === "results_file" ? /\.xml$/i : /\.pdf$/i).test(name);

/** What is wrong with this upload before it is read, or null. */
export function checkPickUpload(kind: DocumentKind, file: { name: string; bytes: Buffer; size?: number }): string | null {
  if (kind === "results_file") {
    if (!allowedName(kind, file.name)) return "Add the XBRL file, which ends in .xml.";
    if (file.bytes.length === 0) return `${file.name} is empty.`;
    return (file.size ?? file.bytes.length) > MAX_SHEET_BYTES ? `${file.name} is too large (the limit is 5 MB).` : null;
  }
  if (kind !== "shareholding" || /\.pdf$/i.test(file.name)) return checkUpload(file, 0);
  if (/\.xls$/i.test(file.name)) return "This is an older Excel file. Open it and save it as .xlsx, then add that.";
  if (!allowedName(kind, file.name)) return "Add an Excel (.xlsx), CSV or PDF file.";
  if (file.bytes.length === 0) return `${file.name} is empty.`;
  if ((file.size ?? file.bytes.length) > MAX_SHEET_BYTES) return `${file.name} is too large (the limit is 5 MB).`;
  if (/\.xlsx$/i.test(file.name) && file.bytes.subarray(0, 2).toString("latin1") !== "PK") return `${file.name} is not an Excel file.`;
  return null;
}

function assertInside(root: string, target: string): string {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(target);
  const rel = path.relative(resolvedRoot, resolvedTarget);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Path escapes uploads root.");
  }
  return resolvedTarget;
}

export function uploadFolder(root: string, symbol: string, kind: DocumentKind): string {
  if (!isSymbol(symbol)) throw new Error("Invalid company symbol.");
  if (!isDocumentKind(kind)) throw new Error("Invalid document kind.");
  return assertInside(root, path.join(root, symbol, kind));
}

export function uploadFilePath(root: string, symbol: string, kind: DocumentKind, name: string): string {
  const cleaned = safeFileName(name);
  if (!cleaned || cleaned === "." || cleaned === ".." || !allowedName(kind, cleaned)) {
    throw new Error("Invalid file name.");
  }
  const folder = uploadFolder(root, symbol, kind);
  return assertInside(root, path.join(folder, cleaned));
}

export async function listUploads(root: string, symbol: string): Promise<AddedFile[]> {
  if (!isSymbol(symbol)) throw new Error("Invalid company symbol.");
  const files: AddedFile[] = [];
  for (const kind of DOCUMENT_KINDS) {
    const folder = uploadFolder(root, symbol, kind);
    const names = await readdir(folder).catch(() => [] as string[]);
    for (const name of names.sort()) {
      if (!allowedName(kind, name) || name.startsWith(".")) continue;
      const filePath = assertInside(root, path.join(folder, name));
      const info = await stat(filePath).catch(() => null);
      if (info?.isFile()) files.push({ kind, name, size: info.size });
    }
  }
  return files;
}

async function moveFile(source: string, destination: string): Promise<void> {
  try {
    await rename(source, destination);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    await copyFile(source, destination);
    await unlink(source);
  }
}

/** Moves an already-checked temp file into place, replacing oldest files when the kind is full. */
export async function storeUpload(
  root: string,
  symbol: string,
  kind: DocumentKind,
  tempPath: string,
  originalName: string
): Promise<AddedFile[]> {
  const folder = uploadFolder(root, symbol, kind);
  const destination = uploadFilePath(root, symbol, kind, originalName);
  const targetName = path.basename(destination);
  await mkdir(folder, { recursive: true });

  const limit = kindLimit(kind);
  const names = await readdir(folder).catch(() => [] as string[]);
  const others: { path: string; mtimeMs: number }[] = [];
  for (const name of names) {
    if (!allowedName(kind, name) || name.startsWith(".") || name === targetName) continue;
    const existing = assertInside(root, path.join(folder, name));
    const info = await stat(existing).catch(() => null);
    if (info?.isFile()) others.push({ path: existing, mtimeMs: info.mtimeMs });
  }
  others.sort((a, b) => a.mtimeMs - b.mtimeMs);
  while (others.length >= limit) {
    const oldest = others.shift();
    if (oldest) await unlink(oldest.path).catch(() => {});
  }

  await moveFile(tempPath, destination);
  return listUploads(root, symbol);
}

export async function removeUpload(
  root: string,
  symbol: string,
  kind: DocumentKind,
  name: string
): Promise<AddedFile[]> {
  const filePath = uploadFilePath(root, symbol, kind, name);
  await unlink(filePath).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  return listUploads(root, symbol);
}
