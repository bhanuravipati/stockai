import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";
import { parseReport } from "@/lib/equity/research";

/** The latest saved research report and earlier scores. This route never spends AI credit. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ symbol: string }> }) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  try {
    const { symbol } = await params;
    const company = await prisma.company.findUnique({ where: { symbol: symbol.toUpperCase() } });
    if (!company) return NextResponse.json({ report: null, createdAt: null, history: [] });

    const [latest, history] = await Promise.all([
      prisma.equityReport.findFirst({ where: { owner: space.owner, companyId: company.id }, orderBy: { createdAt: "desc" } }),
      prisma.equityReport.findMany({
        where: { owner: space.owner, companyId: company.id },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { createdAt: true, score: true, band: true },
      }),
    ]);
    return NextResponse.json({
      report: latest ? parseReport(latest.report) : null,
      createdAt: latest?.createdAt.toISOString() ?? null,
      history: history.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    });
  } catch (error) {
    console.error("[/api/research] Error:", error);
    return NextResponse.json({ error: "Failed to load the research report" }, { status: 500 });
  }
}
