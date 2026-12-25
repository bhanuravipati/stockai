import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { readReport, savedCompanies } from "@/lib/portfolio/deps";
import { cleanSymbols } from "@/lib/portfolio/symbols";

/** One company's latest health report and its earlier scores. Never spends AI credit. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ symbol: string }> }) {
  try {
    const [symbol] = cleanSymbols([(await params).symbol]);
    const company = symbol ? (await savedCompanies([symbol])).get(symbol) : null;
    if (!company) return NextResponse.json({ report: null, history: [] });
    const [latest, history] = await Promise.all([
      prisma.healthReport.findFirst({ where: { companyId: company.id }, orderBy: { createdAt: "desc" } }),
      prisma.healthReport.findMany({
        where: { companyId: company.id }, orderBy: { createdAt: "desc" }, take: 12, select: { createdAt: true, health: true, sentiment: true },
      }),
    ]);
    return NextResponse.json({ report: latest ? readReport(latest.report) : null, history });
  } catch (error) {
    console.error("[/api/portfolio/symbol] Error:", error);
    return NextResponse.json({ error: "Failed to load the health report" }, { status: 500 });
  }
}
