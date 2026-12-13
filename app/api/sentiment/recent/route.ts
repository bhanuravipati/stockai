import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/** The latest saved analysis of each company, newest first. */
export async function GET() {
  try {
    const rows = await prisma.sentimentReport.findMany({
      distinct: ["companyId"],
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { verdict: true, score: true, createdAt: true, company: { select: { symbol: true, name: true } } },
    });
    return NextResponse.json({
      items: rows.map(({ company, ...row }) => ({ ...company, ...row })),
    });
  } catch (error) {
    console.error("[/api/sentiment/recent] Error:", error);
    return NextResponse.json({ error: "Failed to load recent analyses" }, { status: 500 });
  }
}
