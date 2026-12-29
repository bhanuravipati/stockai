"use client";

import Link from "next/link";
import useSWR from "swr";
import { ArrowLeftIcon, DownloadIcon } from "lucide-react";
import { HealthReportView, type PastCheck } from "@/components/portfolio/health-report-view";
import { fraunces } from "@/components/research/fonts";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { HealthReport } from "@/lib/portfolio/types";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";

/** Opens the print dialog, named so that "Save as PDF" suggests a good file name. */
function downloadPdf(report: HealthReport) {
  const before = document.title;
  document.title = `${report.symbol}-health-${report.createdAt.slice(0, 10)}`;
  window.addEventListener("afterprint", () => (document.title = before), { once: true });
  window.print();
}

export function HealthReportPage({ symbol }: { symbol: string }) {
  const { data, error, isLoading } = useSWR<{ report: HealthReport | null; history: PastCheck[] }>(`/api/portfolio/${encodeURIComponent(symbol)}`, fetcher);
  return (
    <div className={`research ${fraunces.variable} mx-auto max-w-6xl space-y-6 px-4 py-8 text-r-ink md:px-6`}>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/portfolio" className="inline-flex items-center gap-1.5 text-sm text-r-soft hover:text-r-ink"><ArrowLeftIcon className="size-4" aria-hidden /> Portfolio</Link>
        {data?.report && <Button variant="outline" className="gap-2 rounded-full border-r-line bg-r-raised px-4" onClick={() => downloadPdf(data.report!)}><DownloadIcon className="size-4" aria-hidden /> Download PDF</Button>}
      </div>
      {isLoading && <Skeleton className="h-96 w-full rounded-3xl" />}
      {error && <p role="alert" className="text-r-bad">{extractErrorMessage(error, "Failed to load the health report")}</p>}
      {data && (data.report ? <HealthReportView report={data.report} history={data.history} /> : (
        <div className="rounded-3xl border border-dashed border-r-line bg-r-surface p-10 text-center">
          <h1 className="font-display text-2xl font-semibold">No health report for {symbol} yet</h1>
          <p className="mt-2 text-sm text-r-soft">Add it to your portfolio and check its health.</p>
        </div>
      ))}
    </div>
  );
}
