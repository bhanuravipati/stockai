import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CancelInvitation, InviteForm, RemoveMember } from "@/components/accounts/manage";
import { PanelPage, Section } from "@/components/accounts/shell";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ROLE_LABEL, type Role } from "@/lib/accounts/roles";
import { team } from "@/lib/accounts/store";
import { requireViewer } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Team — Nebulion" };

export default async function TeamPage() {
  const viewer = await requireViewer("/team");
  if (viewer.member?.role !== "admin") redirect("/account");
  const { organizationId, organizationName } = viewer.member;
  const { members, invitations } = await team(prisma, viewer, organizationId);
  return (
    <PanelPage title={organizationName} about="The people in your organization.">
      <Section title="Invite an operator">
        <InviteForm organizationId={organizationId} who="operator" />
      </Section>
      <Section title="People">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="text-right">Change</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((m) => (
              <TableRow key={m.id}>
                <TableCell>{m.user.name}</TableCell>
                <TableCell>{m.user.email}</TableCell>
                <TableCell>
                  <Badge variant={m.role === "admin" ? "default" : "secondary"}>{ROLE_LABEL[m.role as Role]}</Badge>
                </TableCell>
                <TableCell className="text-right">{m.role === "operator" && <RemoveMember id={m.id} />}</TableCell>
              </TableRow>
            ))}
            {invitations.map((i) => (
              <TableRow key={i.id}>
                <TableCell className="text-muted-foreground">Invited, not joined yet</TableCell>
                <TableCell>{i.email}</TableCell>
                <TableCell>
                  <Badge variant="outline">{ROLE_LABEL[i.role as Role]}</Badge>
                </TableCell>
                <TableCell className="text-right">{i.role === "operator" && <CancelInvitation id={i.id} />}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    </PanelPage>
  );
}
