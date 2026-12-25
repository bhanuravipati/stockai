/** Which of a company's documents are here, and which are still wanted. No fetching, so the page can use it. */
import type { DocumentKind, DocumentsReport, FoundDocument } from "./documents-view";

export interface AddedFile { kind: DocumentKind; name: string; size: number }

export const DOCUMENT_ORDER: { kind: DocumentKind; label: string; hint: string; optional?: true }[] = [
  { kind: "annual_report", label: "Annual report", hint: "The latest full-year report" },
  { kind: "transcript", label: "Earnings call transcript", hint: "The latest call; add the one before it too if you have it" },
  { kind: "presentation", label: "Investor presentation", hint: "From the latest results" },
  { kind: "shareholding", label: "Shareholding pattern", hint: "Excel, CSV or PDF", optional: true },
];

/** asked: nobody has looked yet. not_found: our search looked and found none. */
export type SlotState = "yours" | "found" | "asked" | "not_found";

export interface DocumentSlot {
  kind: DocumentKind;
  label: string;
  hint: string;
  /** Never counts as missing, and never holds up research. */
  optional: boolean;
  state: SlotState;
  files: AddedFile[];
  found: FoundDocument[];
}

export function documentSlots(files: AddedFile[], report: DocumentsReport | null): DocumentSlot[] {
  return DOCUMENT_ORDER.map(({ kind, label, hint, optional }) => {
    const mine = files.filter((f) => f.kind === kind);
    const found = (report?.documents ?? []).filter(
      (d) => d.kind === kind && d.status === "used" && !(d.url === null && mine.some((f) => f.name === d.title)),
    );
    const state: SlotState = mine.length ? "yours" : found.length ? "found" : report ? "not_found" : "asked";
    return { kind, label, hint, optional: !!optional, state, files: mine, found };
  });
}

export const missingKinds = (files: AddedFile[], report: DocumentsReport | null): DocumentKind[] =>
  documentSlots(files, report).filter((s) => !s.optional && (s.state === "asked" || s.state === "not_found")).map((s) => s.kind);

/** True once every company's documents are complete or have been searched for, or the person chose to skip. */
export const documentsReady = (
  symbols: string[], files: Record<string, AddedFile[]>, reports: Record<string, DocumentsReport>, skipped: boolean,
): boolean => skipped || symbols.every((s) => !!reports[s] || missingKinds(files[s] ?? [], null).length === 0);
