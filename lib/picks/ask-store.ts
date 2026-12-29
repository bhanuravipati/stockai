/** Questions and answers for each run, kept in this browser only, as there are no accounts. */
import { Exchange } from "./ask-types";

const MOST = 30;
const keyOf = (runId: string) => `nebulion:ask:${runId}`;

export function loadExchanges(runId: string): Exchange[] {
  if (typeof window === "undefined") return [];
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(keyOf(runId)) ?? "[]");
    return Array.isArray(saved) ? saved.flatMap((e) => { const parsed = Exchange.safeParse(e); return parsed.success ? [parsed.data] : []; }) : [];
  } catch {
    return [];
  }
}

export function saveExchanges(runId: string, exchanges: Exchange[]): void {
  if (typeof window === "undefined") return;
  try {
    if (exchanges.length) window.localStorage.setItem(keyOf(runId), JSON.stringify(exchanges.slice(-MOST)));
    else window.localStorage.removeItem(keyOf(runId));
  } catch {
    // Full or unavailable: the chat still works until the page is left.
  }
}
