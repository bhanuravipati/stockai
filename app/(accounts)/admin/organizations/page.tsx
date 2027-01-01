import type { Metadata } from "next";
import { ControlPage, Panel } from "@/components/accounts/control";
import { NewOrganizationForm } from "@/components/accounts/manage";
import { OrganizationsTable } from "@/components/accounts/organizations-table";
import { listOrganizations } from "@/lib/accounts/dashboard";
import { requireSuper } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Organizations — Control room" };

export default async function OrganizationsPage() {
  const rows = await listOrganizations(prisma, await requireSuper());
  return (
    <ControlPage title="Organizations" about="You invite the admin. The admin invites the operators.">
      <Panel title="New organization"><NewOrganizationForm /></Panel>
      <Panel title="All organizations" flush><OrganizationsTable rows={rows} /></Panel>
    </ControlPage>
  );
}
