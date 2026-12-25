import type { Converted } from "@/lib/statement-rupees";

/** Says when figures were converted, since they then differ from the company's own rupee accounts. */
export function ConvertedNote({ converted }: { converted?: Converted }) {
  if (!converted) return null;
  return (
    <p className="text-xs text-muted-foreground">
      Yahoo Finance has these figures in {converted.currency}. {converted.ownRates
        ? "Each period is converted at its own exchange rate, so they can differ a little from the company's own rupee accounts."
        : `Some periods could only be converted at today's rate of ₹${converted.rate.toFixed(2)}, so older ones can be well off the company's own rupee accounts.`}
    </p>
  );
}
