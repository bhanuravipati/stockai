import type { ReactNode } from "react";
import Link from "next/link";
import { Building2Icon, GaugeIcon, InboxIcon, SlidersHorizontalIcon, UsersIcon } from "lucide-react";
import { SignOutButton } from "@/components/accounts/auth-forms";
import { NavLinks } from "@/components/accounts/nav-links";
import { ThemeToggle } from "@/components/theme-toggle";
import { requireSuper } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export default async function ControlLayout({ children }: { children: ReactNode }) {
  const viewer = await requireSuper(); // each page asks again: a layout is not drawn anew when moving between pages
  const requests = await prisma.accessRequest.count({ where: { handledAt: null } });
  return (
    <div className="flex min-h-svh flex-col bg-background md:flex-row">
      <aside className="flex shrink-0 flex-col gap-4 border-b bg-muted/40 p-3 md:sticky md:top-0 md:h-svh md:w-56 md:border-r md:border-b-0">
        <div className="flex items-center justify-between gap-2 md:pl-2">
          <span className="font-semibold tracking-tight">Control room</span>
          <ThemeToggle />
        </div>
        <NavLinks
          label="Control room"
          className="flex gap-1 overflow-x-auto pb-2 md:flex-col md:pb-0"
          link="flex shrink-0 items-center gap-2 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground [&_svg]:size-4"
          current="bg-foreground text-background hover:bg-foreground hover:text-background"
          items={[
            { href: "/admin", label: "Overview", icon: <GaugeIcon /> },
            { href: "/admin/organizations", label: "Organizations", icon: <Building2Icon /> },
            { href: "/admin/people", label: "People", icon: <UsersIcon /> },
            { href: "/admin/requests", label: "Requests", icon: <InboxIcon />, count: requests },
            { href: "/admin/limits", label: "Limits", icon: <SlidersHorizontalIcon /> },
          ]}
        />
        <div className="flex items-center justify-between gap-2 text-sm md:mt-auto md:flex-col md:items-start">
          <span className="hidden max-w-full truncate px-2 text-xs text-muted-foreground md:block">{viewer.email}</span>
          <Link href="/" className="rounded-md px-2 py-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">Open Nebulion</Link>
          <SignOutButton />
        </div>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
