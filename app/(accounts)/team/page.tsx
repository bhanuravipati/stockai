import type { Metadata } from "next";
import Link from "next/link";
import { ActivityList } from "@/components/accounts/activity-list";
import { Section } from "@/components/accounts/shell";
import { UsageChart } from "@/components/accounts/usage-chart";
import { buttonVariants } from "@/components/ui/button";
import { teamOverview } from "@/lib/accounts/dashboard";
import { requireAdmin } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Team — Nebulion" };

export default async function TeamPage() {
  const { used, days, people, latest } = await teamOverview(prisma, await requireAdmin());
  const most = Math.max(1, ...people.map((p) => p.used));
  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Section title="Companies researched each day"><UsageChart days={days} height={220} /></Section>
        <Section title="Who researched this month">
          <ul className="flex flex-col gap-4 text-sm">
            {people.slice(0, 8).map((p, i) => (
              <li key={i}>
                <p className="mb-1.5 flex justify-between gap-3"><span className="truncate">{p.name}</span><span className="font-medium tabular-nums">{p.used}</span></p>
                <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-chart-1" style={{ width: `${(p.used / most) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
          {people.length === 1 && <Link href="/team/people" className={`${buttonVariants({ variant: "outline", size: "sm" })} mt-5`}>Invite an operator</Link>}
        </Section>
      </div>
      <Section title="Latest">
        {latest.length ? <ActivityList rows={latest} /> : <p className="text-sm text-muted-foreground">{used ? "" : "Nothing yet. "}Research a company, and it shows here for the whole team.</p>}
      </Section>
    </>
  );
}
