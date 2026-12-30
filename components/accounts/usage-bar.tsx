import { cn } from "@/lib/utils";

/** How much of a month's limit is used. */
export function UsageBar({ used, limit, label, className }: { used: number; limit: number; label: string; className?: string }) {
  const share = limit ? Math.min(100, (used / limit) * 100) : 100;
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-muted", className)} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={Math.max(limit, used)} aria-valuenow={used} aria-valuetext={`${used} of ${limit}`}>
      <div className={cn("h-full rounded-full", share >= 100 ? "bg-loss" : share >= 80 ? "bg-chart-3" : "bg-chart-1")} style={{ width: `${share}%` }} />
    </div>
  );
}

/** A day and time in India, the same on the server and in the browser. */
export const when = (at: Date) => at.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const dayOf = (at: Date) => at.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
