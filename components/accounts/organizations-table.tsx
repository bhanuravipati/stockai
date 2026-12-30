import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { listOrganizations } from "@/lib/accounts/dashboard";
import { plainLink } from "./control";
import { UsageBar } from "./usage-bar";

export function OrganizationsTable({ rows }: { rows: Awaited<ReturnType<typeof listOrganizations>> }) {
  if (!rows.length) return <p className="p-4 text-sm text-muted-foreground">No organizations yet.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Organization</TableHead>
          <TableHead>Admin</TableHead>
          <TableHead className="text-right">People</TableHead>
          <TableHead className="w-48">Used this month</TableHead>
          <TableHead className="pr-4">Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((o) => (
          <TableRow key={o.id}>
            <TableCell className="max-w-64 truncate pl-4"><Link href={`/admin/organizations/${o.id}`} className={plainLink}>{o.name}</Link></TableCell>
            <TableCell className="max-w-48 truncate text-muted-foreground">{o.admins.join(", ") || "Not joined yet"}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{o.people}</TableCell>
            <TableCell>
              <span className="flex items-center gap-3">
                <UsageBar used={o.used} limit={o.limit} label={`Used by ${o.name}`} className="w-20" />
                <span className="font-mono text-xs tabular-nums">{o.used} of {o.limit}</span>
              </span>
            </TableCell>
            <TableCell className="pr-4"><Badge variant={o.paused ? "destructive" : o.people ? "secondary" : "outline"}>{o.paused ? "Paused" : o.people ? "Active" : "Waiting"}</Badge></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
