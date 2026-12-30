import type { teamActivity } from "@/lib/accounts/dashboard";
import { KIND_LABEL } from "@/lib/accounts/usage";
import { when } from "./usage-bar";

export function ActivityList({ rows }: { rows: Awaited<ReturnType<typeof teamActivity>> }) {
  return (
    <ul className="divide-y text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5 first:pt-0 last:pb-0">
          <span className="wrap-anywhere"><span className="font-medium">{r.by}</span> researched <span className="font-medium">{r.symbol}</span> <span className="text-muted-foreground">in {KIND_LABEL[r.kind]}</span></span>
          <time dateTime={r.at.toISOString()} className="text-xs text-muted-foreground">{when(r.at)}</time>
        </li>
      ))}
    </ul>
  );
}
