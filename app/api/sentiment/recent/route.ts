import { NextRequest, NextResponse } from "next/server";
import { signInFirst, spaceFrom } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

/** The latest saved analysis of each company, newest first. */
export async function GET(request: NextRequest) {
  const space = await spaceFrom(request);
  if (!space) return signInFirst();
  try {
    const rows = await prisma.sentimentReport.findMany({
      where: { owner: space.owner },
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
