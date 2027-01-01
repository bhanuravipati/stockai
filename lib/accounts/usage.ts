/**
 * How many companies are researched by AI in a month, and the limits on it.
 * A company is taken before its run starts, so that two runs at once cannot both have the last one, and given back when nothing new was made.
 */
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { organizationIn, type Owner, type Space } from "./space";
import { Refused } from "./store";

export type UsageKind = "sentiment" | "research" | "portfolio" | "picks";
export const KIND_LABEL: Record<UsageKind, string> = { sentiment: "Sentiment", research: "Research", portfolio: "Portfolio check", picks: "Ready to Buy" };

/** Until the super admin changes them. */
export const STANDARD = { organization: 20, person: 2, total: 300 };
export type LimitSet = typeof STANDARD;

const INDIA = 5.5 * 3_600_000;
/** Any number that nothing else locks with. */
const LOCK = 730_512;

/** The first moment of this month in India. */
export function monthStart(now = new Date()): Date {
  const here = new Date(now.getTime() + INDIA);
  return new Date(Date.UTC(here.getUTCFullYear(), here.getUTCMonth(), 1) - INDIA);
}

/** One entry for each day of this month up to today, with how many companies were researched on it. */
export function byDay(times: Date[], now = new Date()): { day: string; companies: number }[] {
  const start = monthStart(now).getTime();
  const dayOf = (t: Date) => Math.floor((t.getTime() - start) / 86_400_000);
  const month = new Date(now.getTime() + INDIA).toLocaleString("en-IN", { month: "short", timeZone: "UTC" });
  const days = Array.from({ length: dayOf(now) + 1 }, (_, i) => ({ day: `${i + 1} ${month}`, companies: 0 }));
  for (const t of times) if (days[dayOf(t)]) days[dayOf(t)].companies++;
  return days;
}

type Db = Pick<PrismaClient, "limits" | "organization" | "usage">;

export async function readLimits(db: Pick<PrismaClient, "limits">): Promise<LimitSet> {
  const saved = await db.limits.findUnique({ where: { id: 1 } });
  return saved ? { organization: saved.organization, person: saved.person, total: saved.total } : STANDARD;
}

/** What this owner may use in a month. Null for the product's own runs, which only the total holds. */
export async function limitOf(db: Db, owner: Owner): Promise<number | null> {
  if (owner === null) return null;
  const [limits, id] = [await readLimits(db), organizationIn(owner)];
  if (!id) return limits.person;
  return (await db.organization.findUnique({ where: { id }, select: { monthlyLimit: true } }))?.monthlyLimit ?? limits.organization;
}

export async function usageOf(db: Db, owner: Owner, now = new Date()) {
  const [used, limit] = await Promise.all([db.usage.count({ where: { owner, createdAt: { gte: monthStart(now) } } }), limitOf(db, owner)]);
  return { used, limit };
}

const companies = (n: number) => `${n} ${n === 1 ? "company" : "companies"}`;

/** Why these cannot be researched now, or null. */
export function overLimit(asked: number, used: number, limit: number | null, usedByAll: number, total: number, team: boolean): string | null {
  if (limit !== null && used + asked > limit) {
    const left = Math.max(0, limit - used);
    const who = team ? "Your organization has" : "You have";
    return left
      ? `${who} ${companies(left)} left to research this month, and this needs ${asked}.`
      : `${who} used all of this month's AI research (${companies(limit)}). It starts again on the 1st.${team ? " Your admin can ask for more." : ""}`;
  }
  return usedByAll + asked > total ? "AI research is full for this month, for everyone. Saved reports and company pages still work." : null;
}

/** Why this owner cannot have `asked` more companies researched this month, or null. */
export async function problemWith(db: Db, owner: Owner, asked: number): Promise<string | null> {
  const [{ used, limit }, usedByAll, { total }] = await Promise.all([usageOf(db, owner), db.usage.count({ where: { createdAt: { gte: monthStart() } } }), readLimits(db)]);
  return overLimit(asked, used, limit, usedByAll, total, !!organizationIn(owner));
}

/** Takes one for each company, or none and says why. Those already taken for this `ref` do not count twice. */
export async function take(prisma: PrismaClient, { owner, by }: Space, kind: UsageKind, ref: string, symbols: string[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK})`;
    const had = new Set((await tx.usage.findMany({ where: { ref }, select: { symbol: true } })).map((u) => u.symbol));
    const asked = [...new Set(symbols)].filter((s) => !had.has(s));
    if (!asked.length) return;
    const problem = await problemWith(tx, owner, asked.length);
    if (problem) throw new Refused(problem);
    await tx.usage.createMany({ data: asked.map((symbol) => ({ owner, madeBy: by, kind, ref, symbol })) });
  });
}

/** Never throws: a company counted by mistake must not fail a finished run. */
export async function giveBack(prisma: PrismaClient, ref: string, symbols: string[]): Promise<void> {
  if (!symbols.length) return;
  await prisma.usage.deleteMany({ where: { ref, symbol: { in: symbols } } }).catch((error) => console.error("[usage] could not give back:", error));
}

/** For a run of one company: `wrap` the work, so that a failure gives it back, or `undo` when it never started. */
export async function takeOne(prisma: PrismaClient, space: Space, kind: UsageKind, symbol: string) {
  const ref = randomUUID();
  await take(prisma, space, kind, ref, [symbol]);
  const undo = () => giveBack(prisma, ref, [symbol]);
  return {
    undo,
    wrap: <A extends unknown[]>(work: (...args: A) => Promise<void>) => async (...args: A) => {
      try {
        await work(...args);
      } catch (error) {
        await undo();
        throw error;
      }
    },
  };
}

/** The answer when a limit is reached. Null for any other error. */
export const limitReached = (error: unknown) => (error instanceof Refused ? Response.json({ error: error.message }, { status: 429 }) : null);
