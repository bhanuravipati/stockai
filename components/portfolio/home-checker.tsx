"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { ActivityIcon, ArrowRightIcon, Loader2Icon, XIcon } from "lucide-react";
import { AddCompanyDialog } from "@/components/portfolio/add-company-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { startCheck } from "@/lib/portfolio/start";
import { removeCompany, usePortfolio } from "@/lib/portfolio/storage";
import type { CompanyRow } from "@/lib/portfolio/view";
import { fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";

const CHIPS = 6;

/** The portfolio checker on the home page: choose companies here, watch and read them on /portfolio. */
export function HomeChecker() {
  const router = useRouter();
  const companies = usePortfolio();
  const symbols = companies?.map((c) => c.symbol) ?? [];
  const query = symbols.length ? `?symbols=${encodeURIComponent(symbols.join(","))}` : null;
  const saved = useSWR<{ companies: CompanyRow[] }>(query && `/api/portfolio${query}`, fetcher, { keepPreviousData: true });
  const run = useSWR<{ canRun: boolean }>("/api/portfolio/check", fetcher);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Companies checked in the last day are left out, so a click does not pay for the same answer again.
  const due = saved.data?.companies.filter((c) => symbols.includes(c.symbol) && !c.check?.recent).map((c) => c.symbol) ?? [];
  const canStart = !!run.data?.canRun && due.length > 0;

  async function check() {
    setStarting(true);
    setProblem(null);
    const failed = await startCheck(due);
    if (!failed) return router.push("/portfolio");
    setProblem(failed);
    setStarting(false);
  }

  return (
    <section aria-labelledby="home-checker" className="research glass depth w-full max-w-xl space-y-3 rounded-2xl border p-5 text-left">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-chart-2/15 text-chart-2"><ActivityIcon className="size-5" aria-hidden /></span>
        <div>
          <h2 id="home-checker" className="font-semibold">Portfolio health check</h2>
          <p className="text-sm text-muted-foreground">Add your companies and see which look strong, which look weak, and why.</p>
        </div>
      </div>

      {symbols.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {companies!.slice(0, CHIPS).map((c) => (
            <li key={c.symbol} title={c.name} className="flex items-center gap-1 rounded-full border border-r-line bg-r-raised py-1 pr-1 pl-3 font-mono text-xs">
              {c.symbol}
              <button type="button" aria-label={`Remove ${c.name}`} onClick={() => removeCompany(c.symbol)} className="rounded-full p-0.5 text-muted-foreground hover:text-foreground">
                <XIcon className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
          {symbols.length > CHIPS && <li className="py-1 text-xs text-muted-foreground">and {symbols.length - CHIPS} more</li>}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <AddCompanyDialog symbols={symbols} />
        {canStart && (
          <Button size="lg" onClick={check} disabled={starting} className="h-10 gap-2 rounded-full bg-r-accent px-5 text-r-on-accent hover:bg-r-accent/90">
            {starting && <Loader2Icon className="size-4 animate-spin" aria-hidden />}
            Check health of {due.length} {due.length === 1 ? "company" : "companies"}
            <span className="text-xs font-normal opacity-75">uses AI credit</span>
          </Button>
        )}
        {symbols.length > 0 && !canStart && (
          <Link href="/portfolio" className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-10 gap-1.5 rounded-full px-4")}>
            View portfolio <ArrowRightIcon className="size-4" aria-hidden />
          </Link>
        )}
      </div>
      {symbols.length > 0 && run.data && !run.data.canRun && <p className="text-xs text-muted-foreground">New health checks are switched off on this computer.</p>}
      {problem && <p role="alert" className="text-sm text-r-bad">{problem}</p>}
    </section>
  );
}
