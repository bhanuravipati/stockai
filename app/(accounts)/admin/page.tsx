import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CancelInvitation, CloseRequest, InviteForm, NewOrganizationForm, PauseButton, RemoveMember } from "@/components/accounts/manage";
import { PanelPage, Section } from "@/components/accounts/shell";
import { Badge } from "@/components/ui/badge";
import { overview } from "@/lib/accounts/store";
import { requireViewer } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Organizations — Nebulion" };

export default async function AdminPage() {
  const viewer = await requireViewer("/admin");
  if (!viewer.superAdmin) redirect("/");
  const { organizations, requests } = await overview(prisma, viewer);
  return (
    <PanelPage title="Organizations" about="Create an organization and invite its admin. The admin invites the operators.">
      <Section title="New organization">
        <NewOrganizationForm />
      </Section>
      {organizations.map((o) => (
        <Section key={o.id} title={o.name}>
          <div className="flex flex-col gap-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={o.pausedAt ? "destructive" : o._count.members ? "secondary" : "outline"}>
                {o.pausedAt ? "Paused" : o._count.members ? "Active" : "Waiting for its admin"}
              </Badge>
              <span className="text-muted-foreground">
                {o._count.members} {o._count.members === 1 ? "person" : "people"}
              </span>
              <span className="ml-auto">
                <PauseButton id={o.id} paused={!!o.pausedAt} />
              </span>
            </div>
            <ul className="flex flex-col gap-1">
              {o.members.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2">
                  {m.user.name} <span className="text-muted-foreground">{m.user.email}, admin</span>
                  <RemoveMember id={m.id} />
                </li>
              ))}
              {o.invitations.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-2">
                  {i.email} <span className="text-muted-foreground">invited as admin, not joined yet</span>
                  <CancelInvitation id={i.id} />
                </li>
              ))}
            </ul>
            {!o.pausedAt && (
              <details>
                <summary className="w-fit cursor-pointer text-muted-foreground hover:text-foreground">Invite an admin, or make a new link</summary>
                <div className="pt-3">
                  <InviteForm organizationId={o.id} who="admin" />
                </div>
              </details>
            )}
          </div>
        </Section>
      ))}
      <Section title="Requests from companies">
        {requests.length ? (
          <ul className="flex flex-col gap-3 text-sm">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 border-b pb-3 last:border-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-medium">{r.company}</p>
                  <p className="text-muted-foreground">
                    {r.name}, {r.email}
                  </p>
                  {r.message && <p className="break-words whitespace-pre-line">{r.message}</p>}
                </div>
                <CloseRequest id={r.id} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No requests waiting.</p>
        )}
      </Section>
    </PanelPage>
  );
}
