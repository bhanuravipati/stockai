import Link from "next/link";
import { ChevronDownIcon, FileSearch, Gauge, GitCompareArrows, GraduationCap, LayoutGrid, LineChart, ListChecks, ScanSearch, type LucideIcon } from "lucide-react";
import { AccountMenu } from "@/components/accounts/account-menu";
import { OutsideControl } from "@/components/accounts/nav-links";
import { HeaderSearch } from "@/components/search/header-search";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface ToolEntry {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
  accent: string;
  badge?: string;
}

const TOOLS: ToolEntry[] = [
  {
    href: "/compare",
    icon: GitCompareArrows,
    title: "Compare Stocks",
    description: "Line up companies side by side",
    accent: "bg-chart-1/10 text-chart-1",
  },
  {
    href: "/industry",
    icon: LayoutGrid,
    title: "Industry",
    description: "Browse every company in a sector",
    accent: "bg-chart-5/10 text-chart-5",
  },
  {
    href: "/screens",
    icon: ScanSearch,
    title: "Screens",
    description: "Filter the market by your own conditions",
    accent: "bg-chart-2/10 text-chart-2",
    badge: "New",
  },
  {
    href: "/sentiment",
    icon: Gauge,
    title: "Sentiment",
    description: "See why a stock looks strong or weak",
    accent: "bg-chart-4/10 text-chart-4",
    badge: "New",
  },
  {
    href: "/research",
    icon: FileSearch,
    title: "Research",
    description: "A cited report and score out of 100 for any company",
    accent: "bg-chart-2/10 text-chart-2",
    badge: "New",
  },
  {
    href: "/learn",
    icon: GraduationCap,
    title: "Learn",
    description: "Free interactive lessons on stocks, bonds & commodities",
    accent: "bg-chart-3/10 text-chart-3",
    badge: "New",
  },
  {
    href: "/ready-to-buy",
    icon: ListChecks,
    title: "Ready to Buy",
    description: "Narrow a screen down to up to 10 checked finalists",
    accent: "bg-chart-1/10 text-chart-1",
    badge: "New",
  },
];

export function SiteHeader() {
  return (
    <OutsideControl>
    <header className="sticky top-0 z-40 print:hidden border-b border-border/60 bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/60">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:gap-4 md:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <LineChart className="size-4.5" />
          </span>
          <span className="hidden sm:inline">Nebulion</span>
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "data-popup-open:[&>svg]:rotate-180 [&>svg]:transition-transform")}
          >
            Tools
            <ChevronDownIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-80 p-2">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-2 pt-1 pb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                Explore
              </DropdownMenuLabel>
              {TOOLS.map((tool) => (
                <DropdownMenuItem
                  key={tool.href}
                  render={<Link href={tool.href} />}
                  className="items-start gap-3 rounded-lg p-2.5"
                >
                  <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", tool.accent)}>
                    <tool.icon className="size-4.5" />
                  </span>
                  <span className="flex flex-col gap-0.5 py-0.5">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                      {tool.title}
                      {tool.badge && (
                        <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-semibold">
                          {tool.badge}
                        </Badge>
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground">{tool.description}</span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Link href="/portfolio" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          Portfolio
        </Link>
        <div className="flex flex-1 items-center justify-end gap-2">
          <HeaderSearch />
          <ThemeToggle />
          <AccountMenu />
        </div>
      </div>
    </header>
    </OutsideControl>
  );
}
