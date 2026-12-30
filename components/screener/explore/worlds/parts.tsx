"use client";

import { useSyncExternalStore } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

const QUERY = "(max-width: 640px)";
const listen = (change: () => void) => { const q = window.matchMedia(QUERY); q.addEventListener("change", change); return () => q.removeEventListener("change", change); };
export const useNarrow = () => useSyncExternalStore(listen, () => window.matchMedia(QUERY).matches, () => false);

export function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (page: number) => void }) {
  if (total <= size) return null;
  const n = (v: number) => v.toLocaleString("en-IN");
  return (
    <div className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
      <Button size="icon-sm" variant="ghost" aria-label="Larger companies" disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeftIcon /></Button>
      {n(page * size + 1)} to {n(Math.min(total, (page + 1) * size))} of {n(total)}, largest first
      <Button size="icon-sm" variant="ghost" aria-label="Smaller companies" disabled={(page + 1) * size >= total} onClick={() => onPage(page + 1)}><ChevronRightIcon /></Button>
    </div>
  );
}
