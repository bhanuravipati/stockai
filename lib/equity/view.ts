/** How a research report's labels, order and links are shown. */
export type Band = "closer_look" | "mixed" | "be_careful" | "not_enough_data";
export type Evidence = "strong" | "partial" | "thin";
export type CategoryId =
  | "valuation" | "fundamentals" | "growth" | "resilience" | "management" | "shareholding" | "products" | "economy" | "analysts";

const BAND_LABEL: Record<Band, string> = {
  closer_look: "Worth a closer look",
  mixed: "Mixed",
  be_careful: "Be careful",
  not_enough_data: "Not enough data",
};

export const bandLabel = (band: Band): string => BAND_LABEL[band];

export function bandTone(band: Band): "gain" | "neutral" | "loss" | "muted" {
  if (band === "closer_look") return "gain";
  if (band === "mixed") return "neutral";
  if (band === "be_careful") return "loss";
  return "muted";
}

const EVIDENCE_LABEL: Record<Evidence, string> = { strong: "Strong evidence", partial: "Partial evidence", thin: "Thin evidence" };
export const evidenceLabel = (evidence: Evidence): string => EVIDENCE_LABEL[evidence];

export const categoryOrder: CategoryId[] = [
  "valuation", "fundamentals", "growth", "resilience", "management", "shareholding", "products", "economy", "analysts",
];

/** A category with no score is not scored; it is never shown as 0. */
export const categoryState = (category: { score: number | null }): "scored" | "not_scored" =>
  category.score === null ? "not_scored" : "scored";

/** Report text is untrusted: only http(s) links and local documents are ever linked. */
export function isSafeSource(url: string): boolean {
  if (/^https?:\/\//i.test(url)) return true;
  return url.startsWith("/docs/") && !url.split("/").includes("..");
}

export function sourceHref(source: { url?: string | null; [key: string]: unknown }): string | null {
  return source.url && isSafeSource(source.url) ? source.url : null;
}
