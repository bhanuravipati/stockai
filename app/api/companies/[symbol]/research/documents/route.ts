import { mkdir, readdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { checkUpload, companyFolder, documentsRoot, safeFileName } from "@/lib/equity/documents";
import type { Owner } from "@/lib/accounts/space";
import { baseSymbol } from "@/lib/equity/symbol";
import { runAllowed } from "@/lib/sentiment/run-access";

type Context = { params: Promise<{ symbol: string }> };

// Documents are written to this machine's disk, so the same guard as starting a run applies: local host, switch on, same origin.
const allowed = (request: NextRequest, method: "GET" | "POST") =>
  runAllowed(process.env, { host: request.headers.get("host"), origin: request.headers.get("origin"), method }, "EQUITY_RUN_ENABLED");

async function list(folder: string) {
  const names = await readdir(folder).catch(() => [] as string[]);
  const files = await Promise.all(
    names
      .filter((n) => /\.pdf$/i.test(n))
      .map(async (name) => {
        const info = await stat(path.join(folder, name));
        return { name, size: info.size, addedAt: info.mtime.toISOString() };
      })
  );
  return files.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

const folderOf = async (owner: Owner, params: Context["params"]) => companyFolder(documentsRoot(owner), baseSymbol((await params).symbol));

/** The PDFs kept for this company, which the next research run will read. */
export async function GET(request: NextRequest, { params }: Context) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!allowed(request, "GET")) return NextResponse.json({ canUpload: false, files: [] });
  try {
    return NextResponse.json({ canUpload: true, files: await list(await folderOf(space.owner, params)) });
  } catch {
    return NextResponse.json({ error: "Not a company symbol." }, { status: 400 });
  }
}

export async function POST(request: NextRequest, { params }: Context) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!allowed(request, "POST")) return NextResponse.json({ error: "Adding documents is switched off here." }, { status: 403 });
  try {
    const folder = await folderOf(space.owner, params);
    const uploads = (await request.formData()).getAll("files").filter((f): f is File => f instanceof File);
    if (!uploads.length) return NextResponse.json({ error: "Choose at least one PDF." }, { status: 400 });

    const have = new Set((await list(folder)).map((f) => f.name));
    const incoming = await Promise.all(uploads.map(async (f) => ({ name: safeFileName(f.name), size: f.size, bytes: Buffer.from(await f.arrayBuffer()) })));
    let count = have.size;
    for (const file of incoming) {
      const problem = checkUpload(file, count);
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
      if (!have.has(file.name)) count++;
    }
    await mkdir(folder, { recursive: true });
    for (const file of incoming) await writeFile(path.join(folder, file.name), file.bytes);
    return NextResponse.json({ canUpload: true, files: await list(folder) });
  } catch (error) {
    console.error("[/api/research/documents] Error:", error);
    return NextResponse.json({ error: "Could not save the documents" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!allowed(request, "POST")) return NextResponse.json({ error: "Removing documents is switched off here." }, { status: 403 });
  try {
    const folder = await folderOf(space.owner, params);
    const name = safeFileName(request.nextUrl.searchParams.get("name") ?? "");
    if (!name) return NextResponse.json({ error: "Say which document." }, { status: 400 });
    await unlink(path.join(folder, name)).catch(() => undefined);
    return NextResponse.json({ canUpload: true, files: await list(folder) });
  } catch {
    return NextResponse.json({ error: "Could not remove the document" }, { status: 500 });
  }
}
