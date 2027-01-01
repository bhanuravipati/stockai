/** Which of a company's documents the person has added. No fetching, so the page can use it. */
import type { DocumentKind } from "./documents-view";

export interface AddedFile { kind: DocumentKind; name: string; size: number }

/** `limit` is how many files are kept, and `WANTED` in agents/picks/picks_agent/documents.py reads as many. */
export const DOCUMENT_ORDER: { kind: DocumentKind; label: string; hint: string; limit: number; required?: true }[] = [
  { kind: "annual_report", label: "Annual report", hint: "The latest full-year report", limit: 1, required: true },
  { kind: "transcript", label: "Earnings call transcript", hint: "The latest call, and the one before it if you have it", limit: 2 },
  { kind: "presentation", label: "Investor presentation", hint: "From the latest results", limit: 1 },
  { kind: "shareholding", label: "Shareholding pattern", hint: "Excel, CSV or PDF", limit: 1 },
  { kind: "results_file", label: "Results data file", hint: "The consolidated XBRL file (.xml) of the latest quarter from NSE or BSE, and the same quarter last year. Gives exact sales and profit", limit: 2 },
  { kind: "other_document", label: "Other documents", hint: "Anything else about this company, such as a credit rating report. Up to 3 PDFs", limit: 3 },
];

export interface DocumentSlot {
  kind: DocumentKind;
  label: string;
  hint: string;
  limit: number;
  /** Research cannot start without it. */
  required: boolean;
  files: AddedFile[];
}

export const documentSlots = (files: AddedFile[]): DocumentSlot[] =>
  DOCUMENT_ORDER.map((slot) => ({ ...slot, required: !!slot.required, files: files.filter((f) => f.kind === slot.kind) }));

export const hasRequired = (files: AddedFile[]): boolean => documentSlots(files).every((s) => !s.required || s.files.length > 0);

/** The companies research cannot start for yet. */
export const withoutRequired = (symbols: string[], files: Record<string, AddedFile[]>): string[] => symbols.filter((s) => !hasRequired(files[s] ?? []));

/** Said by the page and by the server. */
export const needsAnnualReport = (names: string[]): string =>
  `Add the annual report of ${new Intl.ListFormat("en", { type: "conjunction" }).format(names)}. Research cannot start without it.`;
