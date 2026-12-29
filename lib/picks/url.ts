/** The page's choices live in the link, so a copied link shows the same view. Instructions are never part of it. */
import { isSymbol, portfolioSymbol } from "@/lib/portfolio/symbols";
import { MAX_FINALISTS } from "./finalists";

const HOLDS = ["short", "medium", "long"] as const;
const RISKS = ["low", "medium", "high"] as const;

export interface PickState {
  q: string;
  drop: string[];
  ind: string[];
  /** Null until the investor changes the preselected companies; empty when they unticked them all. */
  pick: string[] | null;
  hold: (typeof HOLDS)[number];
  risk: (typeof RISKS)[number];
  /** True once submitted: the page shows the selection on its own. */
  review: boolean;
}

const unique = (values: string[]) => [...new Set(values)];
const symbols = (value: string | null) => unique((value ?? "").split(",").map(portfolioSymbol).filter(isSymbol));
const oneOf = <T extends string>(allowed: readonly T[], value: string | null, fallback: T) => allowed.find((a) => a === value) ?? fallback;

export function readState(params: URLSearchParams): PickState {
  return {
    q: params.get("q") ?? "",
    drop: symbols(params.get("drop")),
    // One parameter for each industry: a name may itself contain a comma.
    ind: unique(params.getAll("ind").filter(Boolean)),
    pick: params.has("pick") ? symbols(params.get("pick")).slice(0, MAX_FINALISTS) : null,
    hold: oneOf(HOLDS, params.get("hold"), "medium"),
    risk: oneOf(RISKS, params.get("risk"), "medium"),
    review: params.get("review") === "1",
  };
}

type Settings = Pick<PickState, "hold" | "risk">;

/** The two settings a run's pages share, as the end of a link: "?hold=long", or nothing when both are standard. */
export function settingsQuery({ hold, risk }: Settings): string {
  const query = writeState({ q: "", drop: [], ind: [], pick: null, review: false, hold, risk });
  return query && `?${query}`;
}

export function writeState({ q, drop, ind, pick, hold, risk, review }: PickState): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (drop.length) params.set("drop", drop.join(","));
  for (const industry of ind) params.append("ind", industry);
  if (pick !== null) params.set("pick", pick.join(","));
  if (hold !== "medium") params.set("hold", hold);
  if (risk !== "medium") params.set("risk", risk);
  if (review) params.set("review", "1");
  return params.toString();
}
