"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserRoundIcon } from "lucide-react";
import useSWR from "swr";
import { buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/accounts/auth-client";
import { PERSONAL_COOKIE } from "@/lib/accounts/space-cookie";
import { fetcher } from "@/lib/swr-fetcher";

type Me = { me: { name: string; email: string; role: string; organization: string | null; space: "personal" | "organization" | null; home: string } | null };

const PANEL: Record<string, string> = { "/admin": "Organizations", "/team": "Team" };

/** A full load, so that nothing from the other space stays on the page. */
function workIn(space: "personal" | "organization") {
  document.cookie = `${PERSONAL_COOKIE}=${space === "personal" ? "1; max-age=31536000" : "; max-age=0"}; path=/; samesite=lax`;
  window.location.assign("/");
}

export function AccountMenu() {
  const { data, error } = useSWR<Me>("/api/me", fetcher);
  const pathname = usePathname();
  if (!data && !error) return <span className="h-7 w-16" aria-hidden />;
  const me = data?.me;
  if (!me) {
    return pathname === "/sign-in" ? null : (
      <Link href="/sign-in" className={buttonVariants({ size: "sm" })}>
        Sign in
      </Link>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={buttonVariants({ variant: "ghost", size: "sm" })} aria-label={`Account: ${me.name}`}>
        <UserRoundIcon />
        <span className="hidden max-w-28 truncate md:inline">{me.name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span className="truncate text-sm font-medium text-foreground">{me.email}</span>
            <span className="text-xs font-normal text-muted-foreground">{me.organization ? `${me.role} at ${me.organization}` : me.role}</span>
            {me.space && <span className="text-xs font-normal text-muted-foreground">Now in: {me.space === "personal" ? "your personal space" : me.organization}</span>}
          </DropdownMenuLabel>
          {PANEL[me.home] && <DropdownMenuItem render={<Link href={me.home} />}>{PANEL[me.home]}</DropdownMenuItem>}
          {me.space === "organization" && <DropdownMenuItem onClick={() => workIn("personal")}>Go to your personal space</DropdownMenuItem>}
          {me.space === "personal" && <DropdownMenuItem onClick={() => workIn("organization")}>Go to {me.organization}</DropdownMenuItem>}
          <DropdownMenuItem render={<Link href="/account" />}>Account</DropdownMenuItem>
          <DropdownMenuItem onClick={() => authClient.signOut().then(() => window.location.assign("/"))}>Sign out</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
