import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ControlPage, Figures, Panel } from "@/components/accounts/control";
import { CancelInvitation, InviteForm, OrganizationLimitForm, PauseButton, RemoveMember } from "@/components/accounts/manage";
import { UsageChart } from "@/components/accounts/usage-chart";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { oneOrganization } from "@/lib/accounts/dashboard";
import { ROLE_LABEL, type Role } from "@/lib/accounts/roles";
import { requireSuper } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";
import { dayOf } from "@/components/accounts/usage-bar";

export const metadata: Metadata = { title: "Organization — Control room" };

export default async function OrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const o = await oneOrganization(prisma, await requireSuper(), (await params).id);
  if (!o) notFound();
  return (
    <ControlPage title={o.name} about={`Since ${dayOf(o.createdAt)}`} action={<PauseButton id={o.id} paused={!!o.pausedAt} />}>
      {o.pausedAt && <p className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm">Paused since {dayOf(o.pausedAt)}. Its people can sign in only to their own space, and its reports are kept.</p>}
      <Figures
        items={[
          { label: "Used this month", value: o.used, note: `of ${o.limit} companies` },
          { label: "Left", value: Math.max(0, o.limit - o.used) },
          { label: "People", value: o.members.length },
          { label: "Limit", value: o.limit, note: o.monthlyLimit === null ? "The standard one" : `Its own. The standard one is ${o.standard}` },
        ]}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel title="Companies researched each day"><UsageChart days={o.days} /></Panel>
        <Panel title="Monthly limit"><OrganizationLimitForm id={o.id} limit={o.monthlyLimit} standard={o.standard} /></Panel>
      </div>
      <Panel title="People" flush>
        <Table>
          <TableHeader>
            <TableRow><TableHead className="pl-4">Name</TableHead><TableHead>Email</TableHead><TableHead>Role</TableHead><TableHead className="pr-4 text-right">Change</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {o.members.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="pl-4">{m.user.name}</TableCell>
                <TableCell>{m.user.email}</TableCell>
                <TableCell><Badge variant={m.role === "admin" ? "default" : "secondary"}>{ROLE_LABEL[m.role as Role]}</Badge></TableCell>
                <TableCell className="pr-4 text-right">{m.role === "admin" && <RemoveMember id={m.id} />}</TableCell>
              </TableRow>
            ))}
            {o.invitations.map((i) => (
              <TableRow key={i.id}>
                <TableCell className="pl-4 text-muted-foreground">Invited, not joined yet</TableCell>
                <TableCell>{i.email}</TableCell>
                <TableCell><Badge variant="outline">Admin</Badge></TableCell>
                <TableCell className="pr-4 text-right"><CancelInvitation id={i.id} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
      {!o.pausedAt && <Panel title="Invite an admin, or make a new link"><InviteForm organizationId={o.id} who="admin" /></Panel>}
    </ControlPage>
  );
}
