import type { Metadata } from "next";
import Link from "next/link";
import { DeleteReport } from "@/components/accounts/manage";
import { Section } from "@/components/accounts/shell";
import { when } from "@/components/accounts/usage-bar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { teamReports } from "@/lib/accounts/dashboard";
import { KIND_LABEL } from "@/lib/accounts/usage";
import { requireAdmin } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Team reports — Nebulion" };

export default async function ReportsPage() {
  const viewer = await requireAdmin();
  const reports = await teamReports(prisma, viewer);
  return (
    <Section title="Newest reports">
      {viewer.personal && <p className="mb-4 rounded-lg border bg-muted/50 px-3 py-2 text-sm">You are in your personal space. Switch to {viewer.member.organizationName} in the account menu to open these.</p>}
      {reports.length ? (
        <Table>
          <TableHeader>
            <TableRow><TableHead>Company</TableHead><TableHead>Kind</TableHead><TableHead>Made by</TableHead><TableHead>When</TableHead><TableHead className="text-right">Change</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {reports.map((r) => (
              <TableRow key={r.kind + r.id}>
                <TableCell className="max-w-64 truncate font-medium">{viewer.personal ? r.name : <Link href={r.href} className="rounded-sm underline decoration-foreground/30 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50">{r.name}</Link>}</TableCell>
                <TableCell>{KIND_LABEL[r.kind]}</TableCell>
                <TableCell>{r.by}</TableCell>
                <TableCell className="text-muted-foreground">{when(r.at)}</TableCell>
                <TableCell className="text-right"><DeleteReport kind={r.kind} id={r.id} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <p className="text-sm text-muted-foreground">No reports yet. Every report your team makes shows here.</p>
      )}
    </Section>
  );
}
