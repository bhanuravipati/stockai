/** Checks the counts the page sends along when it starts a run. They are only shown, so bad ones are dropped and the run goes on. */
import { z } from "zod";
import { isSymbol } from "@/lib/portfolio/symbols";
import type { RunFunnel } from "./run-view";

const count = z.number().int().min(0).max(100_000);
const RunFunnelSchema: z.ZodType<RunFunnel> = z.object({
  screened: count,
  matched: count,
  inIndustries: count,
  leftOut: z.array(z.object({
    symbol: z.string().refine(isSymbol),
    name: z.string().max(200),
    reason: z.enum(["too_little_data", "made_a_loss", "below_average", "not_top_three", "over_the_limit", "not_chosen"]),
  })).max(500),
});

export const readFunnel = (value: unknown): RunFunnel | undefined => RunFunnelSchema.safeParse(value).data;
