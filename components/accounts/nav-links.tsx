"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export interface NavItem { href: string; label: string; icon?: ReactNode; count?: number }

/** The menu of a dashboard. The first link is its front page, so it is current only when it is exactly the page. */
export function NavLinks({ items, label, className, link, current }: { items: NavItem[]; label: string; className?: string; link: string; current: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className={className}>
      {items.map((item, i) => {
        const on = i ? pathname === item.href || pathname.startsWith(`${item.href}/`) : pathname === item.href;
        return (
          <Link key={item.href} href={item.href} aria-current={on ? "page" : undefined} className={cn("outline-none focus-visible:ring-3 focus-visible:ring-ring/50", link, on && current)}>
            {item.icon}
            {item.label}
            {!!item.count && <span className="ml-auto rounded-sm bg-current/15 px-1.5 text-xs tabular-nums">{item.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** The site's header, which the control room does without. */
export function OutsideControl({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return pathname === "/admin" || pathname.startsWith("/admin/") ? null : children;
}
