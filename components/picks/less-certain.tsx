import { Badge } from "@/components/ui/badge";

/** For an answer our checks found wrong too often to count. It is shown, and moves no points. */
export function LessCertain() {
  return (
    <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-400">
      Less certain
    </Badge>
  );
}
