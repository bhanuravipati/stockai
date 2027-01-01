/** Which addresses need an account. A visitor has the landing page, our research and the sign-in pages. Pages are open unless listed; API routes are closed unless listed. */
export type Need = "nothing" | "account" | "super";

const ACCOUNT_PAGES = /^\/(company|compare|industry|learn|portfolio|ready-to-buy|screens|sentiment|research|account|team)(\/|$)/;
const SUPER_PAGES = /^\/admin(\/|$)/;

const OPEN_API = [
  /^\/api\/auth\//,
  /^\/api\/me$/,
  /^\/api\/cron\//, // checks CRON_SECRET itself
  /^\/api\/search$/,
  /^\/api\/screener\/compile$/, // the screener agent, another program without an account, checks its queries here; it reads no data
  /^\/api\/learn\//,
  /^\/api\/companies\/(compare|industry)$/,
  /^\/api\/companies\/(?!screen$)[^/]+$/,
  /^\/api\/companies\/[^/]+\/(balance-sheet|cagr|cash-flow|history|income-statement|live|news|peers|ratios)$/,
];

/** These take large files, which the proxy would cut at 10 MB, so they check for themselves with `spaceFrom`. */
export const CHECKS_ITSELF = [/^\/api\/picks\/documents\/upload$/, /^\/api\/companies\/[^/]+\/research\/documents$/];

export function needs(pathname: string): Need {
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    if (pathname.startsWith("/api/admin/")) return "super";
    return OPEN_API.some((open) => open.test(pathname)) ? "nothing" : "account";
  }
  let path: string;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return "account";
  }
  if (SUPER_PAGES.test(path)) return "super";
  return ACCOUNT_PAGES.test(path) ? "account" : "nothing";
}

/** Where to go after signing in. Only an address on this site; anything else is dropped. */
export function safeNext(next: unknown): string | null {
  if (typeof next !== "string" || !next.startsWith("/")) return null;
  try {
    const url = new URL(next, "http://here.invalid");
    return url.origin === "http://here.invalid" && !url.pathname.startsWith("//") ? url.pathname + url.search : null;
  } catch {
    return null;
  }
}
