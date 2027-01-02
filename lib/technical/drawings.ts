/** What a person drew on a company's chart. Kept in this browser, like the other saved lists. */
import { z } from "zod";

const KEY = "nebulion:drawings";
const drawing = z.object({
  name: z.string(),
  points: z.array(z.object({ timestamp: z.number(), value: z.number() })).min(1),
  text: z.string().optional(),
});
export type Drawing = z.infer<typeof drawing>;
const saved = z.record(z.string(), z.array(drawing).catch([]));

function all(): Record<string, Drawing[]> {
  if (typeof window === "undefined") return {};
  try { return saved.parse(JSON.parse(localStorage.getItem(KEY) ?? "{}")); } catch { return {}; }
}
export const readDrawings = (symbol: string): Drawing[] => all()[symbol] ?? [];

/** False when the browser has no room or does not allow it. */
export function saveDrawings(symbol: string, drawings: Drawing[]): boolean {
  const { [symbol]: _, ...others } = all();
  void _;
  try { localStorage.setItem(KEY, JSON.stringify(drawings.length ? { ...others, [symbol]: drawings } : others)); return true; } catch { return false; }
}
