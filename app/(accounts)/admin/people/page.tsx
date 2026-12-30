import type { Metadata } from "next";
import Link from "next/link";
import { ControlPage, Panel, plainLink } from "@/components/accounts/control";
import { PausePerson } from "@/components/accounts/manage";
import { dayOf } from "@/components/accounts/usage-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listPeople } from "@/lib/accounts/dashboard";
import { ROLE_LABEL, type Role } from "@/lib/accounts/roles";
import { requireSuper } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "People — Control room" };

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

export default async function PeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireSuper();
  const asked = await searchParams;
  const search = one(asked.q).trim().slice(0, 100);
  const page = Math.min(10_000, Math.max(1, Math.trunc(Number(one(asked.page))) || 1));
  const { people, count, pages } = await listPeople(prisma, viewer, search, page);
  const to = (n: number) => `/admin/people?${new URLSearchParams({ ...(search && { q: search }), page: String(n) })}`;
  return (
    <ControlPage
      title="People"
      about={`${count} ${count === 1 ? "account" : "accounts"}${search ? ` matching “${search}”` : ""}`}
      action={
        <form className="flex items-center gap-2" role="search">
          <input name="q" type="search" defaultValue={search} placeholder="Name or email" aria-label="Find a person" className="h-9 w-56 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30" />
          <Button type="submit" variant="outline" className="h-9">Find</Button>
        </form>
      }
    >
      <Panel title="Accounts" flush>
        {people.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Name</TableHead><TableHead>Email</TableHead><TableHead>Works in</TableHead><TableHead>Joined</TableHead>
                <TableHead className="text-right">Researched this month</TableHead><TableHead className="pr-4 text-right">Change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {people.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="max-w-48 truncate pl-4">{p.name} {p.pausedAt && <Badge variant="destructive">Paused</Badge>}</TableCell>
                  <TableCell className="max-w-64 truncate">{p.email}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {p.member ? <><Link href={`/admin/organizations/${p.member.organization.id}`} className={plainLink}>{p.member.organization.name}</Link>, {ROLE_LABEL[p.member.role as Role].toLowerCase()}</> : "On their own"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{dayOf(p.createdAt)}</TableCell>
                  <TableCell className="text-right font-mono tabular-nums">{p.used}</TableCell>
                  <TableCell className="pr-4 text-right"><PausePerson id={p.id} paused={!!p.pausedAt} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">{search ? "Nobody matches that." : "Nobody has signed up yet."}</p>
        )}
      </Panel>
      {pages > 1 && (
        <p className="flex items-center gap-4 text-sm">
          {page > 1 && <Link href={to(page - 1)} className={plainLink}>Newer</Link>}
          <span className="text-muted-foreground">Page {page} of {pages}</span>
          {page < pages && <Link href={to(page + 1)} className={plainLink}>Older</Link>}
        </p>
      )}
    </ControlPage>
  );
}
