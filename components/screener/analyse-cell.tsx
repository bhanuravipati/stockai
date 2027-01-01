import Link from "next/link";
import { ClockIcon, Loader2Icon } from "lucide-react";
import { formatRelativeDate } from "@/lib/format";
import { cellOf, type QueueJob } from "@/lib/screener/analyse";

const quiet = "text-xs text-muted-foreground";

/** What one tool says about one company: the run under way, or its last report. */
export function AnalyseCell<R extends { at: string; score: number | null }>({ job, report, href, label, tone, score }: {
  job?: QueueJob;
  report: R | null;
  href: (report: R) => string;
  label: (report: R) => string;
  tone: (report: R) => string;
  score: (score: number) => string;
}) {
  const cell = cellOf(job, report);
  const saved = (r: R) => (
    <Link href={href(r)} className="group block">
      <span className={`text-sm font-medium group-hover:underline ${tone(r)}`}>
        {label(r)}
        {r.score !== null && <span className="ml-1.5 tabular-nums">{score(r.score)}</span>}
      </span>
      <span className={`block ${quiet}`}>{formatRelativeDate(r.at)}</span>
    </Link>
  );
  switch (cell.kind) {
    case "none":
      return <span className={quiet}>Not yet</span>;
    case "queued":
      return <span className={`flex items-center gap-1.5 ${quiet}`}><ClockIcon className="size-3.5" aria-hidden /> Waiting</span>;
    case "running":
      return <span className="flex items-center gap-1.5 text-xs font-medium"><Loader2Icon className="size-3.5 animate-spin" aria-hidden /> Step {cell.step} of {cell.of}</span>;
    case "failed":
      return (
        <div className="max-w-44 space-y-1">
          {cell.report && saved(cell.report)}
          <p className="line-clamp-3 text-xs break-words text-destructive" title={cell.error}>{cell.error.startsWith("Not started") ? "" : "Last run failed. "}{cell.error}</p>
        </div>
      );
    case "report":
      return saved(cell.report);
  }
}
