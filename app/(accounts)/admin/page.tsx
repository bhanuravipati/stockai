import type { Metadata } from "next";
import Link from "next/link";
import { ControlPage, Figures, Panel, plainLink } from "@/components/accounts/control";
import { OrganizationsTable } from "@/components/accounts/organizations-table";
import { UsageChart } from "@/components/accounts/usage-chart";
import { controlRoom } from "@/lib/accounts/dashboard";
import { requireSuper } from "@/lib/accounts/viewer";
import { recordStatus } from "@/lib/daily-record-store";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Control room — Nebulion" };

const date = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default async function ControlRoomPage() {
  const { organizations, people, requests, used, total, days } = await controlRoom(prisma, await requireSuper());
  const record = await recordStatus().catch(() => null);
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
      <Panel title="Daily market record">
        {record ? (
          <p className="text-sm">
            {record.days} {record.days === 1 ? "day" : "days"} kept since {date.format(record.since)}. Newest: {date.format(record.last.day)}, {record.last.companies.toLocaleString("en-IN")} companies
            {record.last.settled ? "." : ", saved while the market was open. It is replaced after the close, if the app is running then."}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">No day is kept yet. The first one comes with the next refresh of the market.</p>
        )}
        <p className="mt-2 max-w-prose text-sm text-muted-foreground">A day is kept only if the app runs that day, best after 4 pm. A missed day cannot be filled in later.</p>
      </Panel>
      <Panel title="Organizations" flush><OrganizationsTable rows={[...organizations].sort((a, b) => b.used - a.used).slice(0, 10)} /></Panel>
    </ControlPage>
  );
}
