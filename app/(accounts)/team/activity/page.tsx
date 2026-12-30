import type { Metadata } from "next";
import { ActivityList } from "@/components/accounts/activity-list";
import { Section } from "@/components/accounts/shell";
import { teamActivity } from "@/lib/accounts/dashboard";
import { requireAdmin } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Activity — Nebulion" };

export default async function ActivityPage() {
  const rows = await teamActivity(prisma, await requireAdmin());
  return (
    <Section title="Latest 100 companies researched">
      {rows.length ? <ActivityList rows={rows} /> : <p className="text-sm text-muted-foreground">Nothing yet.</p>}
    </Section>
  );
}
