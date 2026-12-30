import type { Metadata } from "next";
import Link from "next/link";
import { ControlPage, Figures, Panel, plainLink } from "@/components/accounts/control";
import { OrganizationsTable } from "@/components/accounts/organizations-table";
import { UsageChart } from "@/components/accounts/usage-chart";
import { controlRoom } from "@/lib/accounts/dashboard";
import { requireSuper } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Control room — Nebulion" };

export default async function ControlRoomPage() {
  const { organizations, people, requests, used, total, days } = await controlRoom(prisma, await requireSuper());
  const waiting = organizations.filter((o) => !o.admins.length && !o.paused);
  const full = organizations.filter((o) => !o.paused && o.used >= o.limit);
  const todo = [
    ...(requests ? [{ href: "/admin/requests", text: `${requests} ${requests === 1 ? "company asks" : "companies ask"} for access` }] : []),
    ...(used >= total * 0.8 ? [{ href: "/admin/limits", text: `${used} of ${total} companies used by everyone together` }] : []),
    ...full.map((o) => ({ href: `/admin/organizations/${o.id}`, text: `${o.name} reached its limit` })),
    ...waiting.map((o) => ({ href: `/admin/organizations/${o.id}`, text: `${o.name} has no admin yet` })),
  ];
  return (
    <ControlPage title="Overview" about="This month, across everyone.">
      <Figures
        items={[
          { label: "Organizations", value: organizations.length },
          { label: "People", value: people },
          { label: "Companies researched", value: used, note: `of ${total} this month` },
          { label: "Open requests", value: requests },
        ]}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Companies researched each day"><UsageChart days={days} /></Panel>
        <Panel title="Needs you">
          {todo.length ? (
            <ul className="flex flex-col gap-2.5 text-sm">{todo.slice(0, 8).map((t) => <li key={t.href + t.text}><Link href={t.href} className={plainLink}>{t.text}</Link></li>)}</ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing is waiting for you.</p>
          )}
        </Panel>
      </div>
      <Panel title="Organizations" flush><OrganizationsTable rows={[...organizations].sort((a, b) => b.used - a.used).slice(0, 10)} /></Panel>
    </ControlPage>
  );
}
