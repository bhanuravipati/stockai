import type { Metadata } from "next";
import { ControlPage, Panel } from "@/components/accounts/control";
import { AcceptRequest, CloseRequest } from "@/components/accounts/manage";
import { dayOf } from "@/components/accounts/usage-bar";
import { openRequests } from "@/lib/accounts/dashboard";
import { requireSuper } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Requests — Control room" };

export default async function RequestsPage() {
  const requests = await openRequests(prisma, await requireSuper());
  return (
    <ControlPage title="Requests" about="Companies that asked for access. Creating the organization makes the invitation for the person who asked.">
      {requests.length ? (
        requests.map((r) => (
          <Panel key={r.id} title={r.company} action={<CloseRequest id={r.id} />}>
            <div className="flex flex-col gap-3 text-sm">
              <p className="text-muted-foreground wrap-anywhere">{r.name}, {r.email}, {dayOf(r.createdAt)}</p>
              {r.message && <p className="whitespace-pre-line wrap-anywhere">{r.message}</p>}
              <AcceptRequest id={r.id} />
            </div>
          </Panel>
        ))
      ) : (
        <p className="text-sm text-muted-foreground">No requests waiting.</p>
      )}
    </ControlPage>
  );
}
