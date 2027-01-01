import type { ReactNode } from "react";
import { NavLinks } from "@/components/accounts/nav-links";
import { Backdrop } from "@/components/accounts/shell";
import { UsageBar } from "@/components/accounts/usage-bar";
import { orgOwner } from "@/lib/accounts/space";
import { usageOf } from "@/lib/accounts/usage";
import { requireAdmin } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export default async function TeamLayout({ children }: { children: ReactNode }) {
  const { member } = await requireAdmin();
  const { used, limit } = await usageOf(prisma, orgOwner(member.organizationId));
  return (
    <div className="relative isolate min-h-[calc(100svh-4rem)] overflow-clip">
      <Backdrop />
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-3xl font-semibold tracking-tight wrap-anywhere">{member.organizationName}</h1>
          <div className="w-full sm:w-64">
            <p className="mb-2 text-sm"><span className="font-medium tabular-nums">{used} of {limit}</span> <span className="text-muted-foreground">companies used this month</span></p>
            <UsageBar used={used} limit={limit ?? 0} label="Used this month" />
          </div>
        </div>
        <NavLinks
          label="Team"
          className="flex gap-1 overflow-x-auto overflow-y-hidden border-b"
          link="shrink-0 rounded-t-md border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          current="border-chart-1 text-foreground"
          items={[{ href: "/team", label: "Overview" }, { href: "/team/people", label: "People" }, { href: "/team/reports", label: "Reports" }, { href: "/team/activity", label: "Activity" }]}
        />
        {children}
      </div>
    </div>
  );
}
