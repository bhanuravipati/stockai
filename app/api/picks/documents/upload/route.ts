import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { agentRunner, failure } from "@/lib/agents/run-agent";
import { todayInIndia } from "@/lib/equity/deps";
import { FoundDocumentSchema } from "@/lib/picks/documents-schema";
import { mayRun, snapshotCompanies } from "@/lib/picks/run-deps";
import { takeTurns } from "@/lib/picks/take-turns";
import {
  checkPickUpload,
  isDocumentKind,
  listUploads,
  removeUpload,
  safeFileName,
  storeUpload,
  uploadsRoot,
} from "@/lib/picks/uploads";
import { isSymbol, portfolioSymbol } from "@/lib/portfolio/symbols";

/** Two files are checked at once; more wait their turn. */
const inTurn = takeTurns("documents-check", 2);
const runCheckAgent = agentRunner("picks", "picks_agent.documents", 10);

export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "GET")) {
    return NextResponse.json({ error: "Uploads can only be viewed on this computer." }, { status: 403 });
  }
  const raw = request.nextUrl.searchParams.get("symbol") ?? "";
  const symbol = portfolioSymbol(raw);
  if (!isSymbol(symbol)) {
    return NextResponse.json({ error: "Invalid symbol." }, { status: 400 });
  }
  const [company] = await snapshotCompanies([symbol]);
  if (!company) {
    return NextResponse.json({ error: "Company not found in the market snapshot." }, { status: 400 });
  }
  const files = await listUploads(uploadsRoot(space.owner), symbol);
  return NextResponse.json({ files });
}

export async function POST(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "POST")) {
    return NextResponse.json({ error: "Documents can only be added from this computer." }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }

  const rawSymbol = form.get("symbol");
  const rawKind = form.get("kind");
  const file = form.get("file");

  const symbol = typeof rawSymbol === "string" ? portfolioSymbol(rawSymbol) : "";
  if (!isSymbol(symbol)) {
    return NextResponse.json({ error: "Invalid symbol." }, { status: 400 });
  }
  if (!isDocumentKind(rawKind)) {
    return NextResponse.json({ error: "Invalid document kind." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a file to add." }, { status: 400 });
  }

  const [company] = await snapshotCompanies([symbol]);
  if (!company) {
    return NextResponse.json({ error: "Company not found in the market snapshot." }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const problem = checkPickUpload(rawKind, { name: file.name, bytes, size: file.size });
  if (problem) {
    return NextResponse.json({ error: problem }, { status: 400 });
  }

  const cleanedName = safeFileName(file.name);
  if (!cleanedName) {
    return NextResponse.json({ error: "This file name cannot be used." }, { status: 400 });
  }

  const root = uploadsRoot(space.owner);
  const tempPath = path.join(root, `.tmp-${randomUUID()}${path.extname(cleanedName).toLowerCase()}`);

  try {
    await mkdir(root, { recursive: true });
    await writeFile(tempPath, bytes);

    const stdin = JSON.stringify({
      symbol: company.symbol,
      name: company.name,
      exchange: company.exchange,
      today: todayInIndia(),
      check: { kind: rawKind, path: tempPath, title: file.name },
    });
    const { code, stdout, stderr } = await inTurn(() => runCheckAgent(stdin));
    if (code !== 0) {
      return NextResponse.json({ error: failure(stderr, code) }, { status: 502 });
    }

    let raw: unknown;
    try {
      raw = JSON.parse(stdout);
    } catch {
      return NextResponse.json({ error: "The document checker returned invalid JSON." }, { status: 502 });
    }

    const parsed = FoundDocumentSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "The document checker returned an unexpected format." }, { status: 502 });
    }

    const document = parsed.data;
    if (document.status !== "used") {
      return NextResponse.json({ error: document.reason, document }, { status: 422 });
    }

    const files = await storeUpload(root, symbol, rawKind, tempPath, cleanedName);
    return NextResponse.json({ document, files });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not check the uploaded file.";
    return NextResponse.json({ error: message }, { status: 502 });
  } finally {
    await unlink(tempPath).catch(() => {});
  }
}

export async function DELETE(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "POST")) {
    return NextResponse.json({ error: "Documents can only be removed from this computer." }, { status: 403 });
  }
  const params = request.nextUrl.searchParams;
  const symbol = portfolioSymbol(params.get("symbol") ?? "");
  const kind = params.get("kind") ?? "";
  const name = params.get("name") ?? "";

  if (!isSymbol(symbol)) {
    return NextResponse.json({ error: "Invalid symbol." }, { status: 400 });
  }
  if (!isDocumentKind(kind)) {
    return NextResponse.json({ error: "Invalid document kind." }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: "Missing file name." }, { status: 400 });
  }

  const [company] = await snapshotCompanies([symbol]);
  if (!company) {
    return NextResponse.json({ error: "Company not found in the market snapshot." }, { status: 400 });
  }

  try {
    const files = await removeUpload(uploadsRoot(space.owner), symbol, kind, name);
    return NextResponse.json({ files });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid file name.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
