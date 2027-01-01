import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { agentRunner, failure } from "@/lib/agents/run-agent";
import { askable } from "@/lib/picks/ask-files";
import { AskReply, AskRequest, type AskAccess } from "@/lib/picks/ask-types";
import { runsRoot } from "@/lib/picks/disk";
import { isOwnRun, mayResearch, mayRun } from "@/lib/picks/run-deps";
import { RESEARCH_OFF } from "@/lib/picks/run-response";

const ask = agentRunner("picks", "picks_agent", 4, ["ask"]);
/** One question at a time, kept on globalThis so a dev-server reload does not allow a second. */
const shared = globalThis as unknown as { pickAsking?: boolean };

/** Whose documents can be asked, and whether asking is switched on. Free. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayRun(request, "GET")) return NextResponse.json({ error: "Documents can only be asked on this computer." }, { status: 403 });
  const { id } = await params;
  if (!(await isOwnRun(id, space.owner))) return NextResponse.json({ error: "This run is not known." }, { status: 404 });
  return NextResponse.json({ enabled: mayResearch(request, "GET"), companies: await askable(runsRoot(), id) } satisfies AskAccess);
}

/** Answers one question. SPENDS AI CREDIT. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  if (!mayResearch(request, "POST")) return NextResponse.json({ error: RESEARCH_OFF }, { status: 403 });
  const { id } = await params;
  if (!(await isOwnRun(id, space.owner))) return NextResponse.json({ error: "This run is not known." }, { status: 404 });
  const body = AskRequest.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Type a question of up to 500 characters." }, { status: 400 });
  const known = new Set((await askable(runsRoot(), id)).map((c) => c.symbol));
  const companies = body.data.companies.filter((s) => known.has(s));
  if (!companies.length) return NextResponse.json({ error: "This run has no saved documents for that." }, { status: 404 });
  if (shared.pickAsking) return NextResponse.json({ error: "Another question is still being answered. Try again in a moment." }, { status: 409 });

  shared.pickAsking = true;
  try {
    const { code, stdout, stderr } = await ask(JSON.stringify({ ...body.data, companies, runId: id }));
    if (code !== 0) throw new Error(failure(stderr, code));
    console.info("[picks] a question to the documents:", stderr.match(/^Tokens this question:.*$/m)?.[0] ?? "no token count");
    return NextResponse.json(AskReply.parse(JSON.parse(stdout)));
  } catch (error) {
    console.error("[picks] a question to the documents failed:", error);
    return NextResponse.json({ error: "The documents could not be searched just now. Try again." }, { status: 502 });
  } finally {
    shared.pickAsking = false;
  }
}
