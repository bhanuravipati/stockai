/** What the two dashboards show. Every function checks who is asking; the super admin gets counts, never a company or a report. */
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { organizationIn, orgOwner } from "./space";
import type { Viewer } from "./roles";
import { mustBeSuper, Refused } from "./store";
import { byDay, monthStart, readLimits, usageOf, type LimitSet, type UsageKind } from "./usage";

const PAGE = 50;
const LATEST = 100;
/** A row for each kind of report, whichever table it is saved in. */
export type ReportKind = "sentiment" | "research" | "portfolio" | "picks";
export interface TeamReport { kind: ReportKind; id: string; symbol: string; name: string; by: string; at: Date; href: string }

const thisMonth = () => ({ createdAt: { gte: monthStart() } });

/** The organization this viewer runs. */
function ownTeam(viewer: Viewer | null): string {
  if (viewer?.member?.role !== "admin") throw new Refused("Only the organization's admin can do this.");
  return viewer.member.organizationId;
}

// The super admin

export async function controlRoom(prisma: PrismaClient, viewer: Viewer | null) {
  mustBeSuper(viewer);
  const [organizations, people, requests, limits, usage] = await Promise.all([
    listOrganizations(prisma, viewer),
    prisma.user.count({ where: { superAdmin: false } }),
    prisma.accessRequest.count({ where: { handledAt: null } }),
    readLimits(prisma),
    prisma.usage.findMany({ where: thisMonth(), select: { createdAt: true } }),
  ]);
  return { organizations, people, requests, total: limits.total, used: usage.length, days: byDay(usage.map((u) => u.createdAt)) };
}

export async function listOrganizations(prisma: PrismaClient, viewer: Viewer | null) {
  mustBeSuper(viewer);
  const [rows, used, limits] = await Promise.all([
    prisma.organization.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { members: true } }, members: { where: { role: "admin" }, select: { user: { select: { name: true } } } } },
    }),
    prisma.usage.groupBy({ by: ["owner"], where: { ...thisMonth(), owner: { startsWith: "org-" } }, _count: true }),
    readLimits(prisma),
  ]);
  const usedBy = new Map(used.map((u) => [organizationIn(u.owner), u._count]));
  return rows.map((o) => ({
    id: o.id, name: o.name, paused: !!o.pausedAt, people: o._count.members, admins: o.members.map((m) => m.user.name),
    used: usedBy.get(o.id) ?? 0, limit: o.monthlyLimit ?? limits.organization,
  }));
}

export async function oneOrganization(prisma: PrismaClient, viewer: Viewer | null, id: string) {
  mustBeSuper(viewer);
  const organization = await prisma.organization.findUnique({
    where: { id },
    include: {
      members: { orderBy: { createdAt: "asc" }, select: { id: true, role: true, user: { select: { name: true, email: true } } } },
      invitations: { where: { role: "admin", closedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, email: true } },
    },
  });
  if (!organization) return null;
  const owner = orgOwner(id);
  const [{ used, limit }, rows, limits] = await Promise.all([
    usageOf(prisma, owner),
    prisma.usage.findMany({ where: { owner, ...thisMonth() }, select: { createdAt: true } }),
    readLimits(prisma),
  ]);
  return { ...organization, used, limit: limit ?? 0, standard: limits.organization, days: byDay(rows.map((r) => r.createdAt)) };
}

export async function listPeople(prisma: PrismaClient, viewer: Viewer | null, search: string, page: number) {
  mustBeSuper(viewer);
  const has = { contains: search, mode: "insensitive" as const };
  const where = { superAdmin: false, ...(search && { OR: [{ name: has }, { email: has }] }) };
  const [rows, count] = await Promise.all([
    prisma.user.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE,
      select: { id: true, name: true, email: true, createdAt: true, pausedAt: true, member: { select: { role: true, organization: { select: { id: true, name: true } } } } },
    }),
    prisma.user.count({ where }),
  ]);
  const used = await prisma.usage.groupBy({ by: ["madeBy"], where: { ...thisMonth(), madeBy: { in: rows.map((r) => r.id) } }, _count: true });
  const usedBy = new Map(used.map((u) => [u.madeBy, u._count]));
  return { people: rows.map((r) => ({ ...r, used: usedBy.get(r.id) ?? 0 })), count, pages: Math.max(1, Math.ceil(count / PAGE)) };
}

export async function openRequests(prisma: PrismaClient, viewer: Viewer | null) {
  mustBeSuper(viewer);
  return prisma.accessRequest.findMany({ where: { handledAt: null }, orderBy: { createdAt: "desc" }, take: LATEST });
}

export async function setLimits(prisma: PrismaClient, viewer: Viewer | null, limits: LimitSet) {
  mustBeSuper(viewer);
  await prisma.limits.upsert({ where: { id: 1 }, create: { id: 1, ...limits }, update: limits });
}

/** Null goes back to the standard limit. */
export async function setOrganizationLimit(prisma: PrismaClient, viewer: Viewer | null, id: string, monthlyLimit: number | null) {
  mustBeSuper(viewer);
  await prisma.organization.update({ where: { id }, data: { monthlyLimit } });
}

/** Pausing signs the person out everywhere; `createAuth` refuses new sign-ins. Their data is kept. */
export async function setPersonPaused(prisma: PrismaClient, viewer: Viewer | null, id: string, paused: boolean) {
  mustBeSuper(viewer);
  const { count } = await prisma.user.updateMany({ where: { id, superAdmin: false }, data: { pausedAt: paused ? new Date() : null } });
  if (!count) throw new Refused("This person cannot be paused.");
  if (paused) await prisma.session.deleteMany({ where: { userId: id } });
}

// The organization's admin

const namesOf = async (prisma: PrismaClient, ids: (string | null)[]) => {
  const rows = await prisma.user.findMany({ where: { id: { in: ids.filter((i) => i !== null) } }, select: { id: true, name: true } });
  const names = new Map(rows.map((r) => [r.id, r.name]));
  return (id: string | null) => names.get(id ?? "") ?? "Someone who left";
};

export async function teamOverview(prisma: PrismaClient, viewer: Viewer | null) {
  const id = ownTeam(viewer);
  const owner = orgOwner(id);
  const [{ used, limit }, rows, members, latest] = await Promise.all([
    usageOf(prisma, owner),
    prisma.usage.findMany({ where: { owner, ...thisMonth() }, select: { madeBy: true, createdAt: true } }),
    prisma.member.findMany({ where: { organizationId: id }, orderBy: { createdAt: "asc" }, select: { user: { select: { id: true, name: true } } } }),
    teamActivity(prisma, viewer, 5),
  ]);
  const by = new Map(members.map((m) => [m.user.id, { name: m.user.name, used: 0 }]));
  let gone = 0;
  for (const { madeBy } of rows) {
    const person = by.get(madeBy ?? "");
    if (person) person.used++;
    else gone++;
  }
  const people = [...by.values(), ...(gone ? [{ name: "People who left", used: gone }] : [])].sort((a, b) => b.used - a.used);
  return { used, limit: limit ?? 0, days: byDay(rows.map((r) => r.createdAt)), people, latest };
}

export async function teamActivity(prisma: PrismaClient, viewer: Viewer | null, take = LATEST) {
  const rows = await prisma.usage.findMany({ where: { owner: orgOwner(ownTeam(viewer)) }, orderBy: { createdAt: "desc" }, take });
  const name = await namesOf(prisma, rows.map((r) => r.madeBy));
  return rows.map((r) => ({ id: r.id, by: name(r.madeBy), kind: r.kind as UsageKind, symbol: r.symbol, at: r.createdAt }));
}

/** The newest reports of the organization, of every kind. */
export async function teamReports(prisma: PrismaClient, viewer: Viewer | null): Promise<TeamReport[]> {
  const owner = orgOwner(ownTeam(viewer));
  const newest = { orderBy: { createdAt: "desc" }, take: LATEST } as const;
  const select = { id: true, createdAt: true, madeBy: true, company: { select: { symbol: true, name: true } } } as const;
  const [sentiment, research, portfolio, picks] = await Promise.all([
    prisma.sentimentReport.findMany({ where: { owner }, ...newest, select }),
    prisma.equityReport.findMany({ where: { owner }, ...newest, select }),
    prisma.healthReport.findMany({ where: { owner }, ...newest, select }),
    prisma.pickReport.findMany({ where: { run: { owner } }, ...newest, select: { id: true, createdAt: true, runId: true, run: { select: { madeBy: true } }, company: select.company } }),
  ]);
  const rows = [
    ...sentiment.map((r) => ({ ...r, kind: "sentiment" as const, href: `/company/${encodeURIComponent(r.company.symbol)}/sentiment` })),
    ...research.map((r) => ({ ...r, kind: "research" as const, href: `/company/${encodeURIComponent(r.company.symbol)}/research` })),
    ...portfolio.map((r) => ({ ...r, kind: "portfolio" as const, href: `/portfolio/${encodeURIComponent(r.company.symbol)}` })),
    ...picks.map((r) => ({ ...r, madeBy: r.run.madeBy, kind: "picks" as const, href: `/ready-to-buy/run/${r.runId}/${encodeURIComponent(r.company.symbol)}` })),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, LATEST);
  const name = await namesOf(prisma, rows.map((r) => r.madeBy));
  return rows.map((r) => ({ kind: r.kind, id: r.id, symbol: r.company.symbol, name: r.company.name, by: name(r.madeBy), at: r.createdAt, href: r.href }));
}

export async function deleteReport(prisma: PrismaClient, viewer: Viewer | null, kind: ReportKind, id: string) {
  const owner = orgOwner(ownTeam(viewer));
  const { count } = await {
    sentiment: () => prisma.sentimentReport.deleteMany({ where: { id, owner } }),
    research: () => prisma.equityReport.deleteMany({ where: { id, owner } }),
    portfolio: () => prisma.healthReport.deleteMany({ where: { id, owner } }),
    picks: () => prisma.pickReport.deleteMany({ where: { id, run: { owner } } }),
  }[kind]();
  if (!count) throw new Refused("This report is not there any more.");
}
