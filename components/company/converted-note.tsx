import type { StatementsAnswer } from "@/lib/statements";
import { formatINR } from "@/lib/format";

const names = new Intl.DisplayNames("en-IN", { type: "currency" });

/** Says that the figures were not in rupees to begin with. Nothing for a company that reports in rupees. */
export function ConvertedNote({ converted }: { converted?: StatementsAnswer<unknown>["converted"] }) {
  if (!converted) return null;
  return (
    <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
      This company reports in another currency ({names.of(converted.currency)}). Every period is shown in rupees at today&apos;s rate,{" "}
      {formatINR(converted.rate)} for 1 {converted.currency}, so older figures are not exactly what they were worth then.
    </p>
  );
}
