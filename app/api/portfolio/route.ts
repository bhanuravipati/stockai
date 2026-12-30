import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";
import { readReport, savedCompanies } from "@/lib/portfolio/deps";
import { cleanSymbols } from "@/lib/portfolio/symbols";
import { isRecent } from "@/lib/sentiment/run-access";

/** The latest saved check of each company in the list. Never spends AI credit. */
export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  try {
    const symbols = cleanSymbols((request.nextUrl.searchParams.get("symbols") ?? "").split(","));
    const companies = await savedCompanies(symbols);
    const rows = await prisma.healthReport.findMany({
      where: { owner: space.owner, companyId: { in: [...companies.values()].map((c) => c.id) } },
      orderBy: [{ companyId: "asc" }, { createdAt: "desc" }],
      distinct: ["companyId"],
    });
    const byCompany = new Map(rows.map((r) => [r.companyId, readReport(r.report)]));
    return NextResponse.json({
      companies: symbols.map((symbol) => {
        const company = companies.get(symbol);
        const report = company ? byCompany.get(company.id) : null;
        return {
          symbol,
          name: company?.name ?? null,
          // The company list's own name first: Yahoo's differs, and one sector must not count as two.
          sector: company?.sector ?? report?.sector ?? null,
          check: report
            ? {
                createdAt: report.createdAt,
                recent: isRecent({ researchIncluded: true, createdAt: report.createdAt }, new Date()),
                health: report.health,
                sentiment: report.sentiment,
                confidence: report.confidence,
                nowScore: report.nowScore,
                recordScore: report.recordScore,
                headline: report.narrative.headline?.text ?? null,
                redFlags: report.redFlags.length,
                segments: report.segments.map(({ id, score }) => ({ id, score })),
                againstNifty: report.figures.againstNifty,
              }
            : null,
        };
      }),
    });
  } catch (error) {
    console.error("[/api/portfolio] Error:", error);
    return NextResponse.json({ error: "Failed to load the portfolio" }, { status: 500 });
  }
}
