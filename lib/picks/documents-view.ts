/** What `python -m picks_agent.documents` prints. Types only, so client code can import it. */
export type DocumentKind = "annual_report" | "transcript" | "presentation" | "shareholding";
export type DocumentStatus = "used" | "wrong_company" | "wrong_period" | "wrong_kind" | "unreadable";

export interface FoundDocument {
  kind: DocumentKind;
  title: string;
  /** Such as "FY26" or "Q2 FY27"; null when it could not be told. */
  period: string | null;
  status: DocumentStatus;
  /** One plain sentence: why it was used or refused. */
  reason: string;
  /** A web address, or null for the user's own file. */
  url: string | null;
  /** Text pages saved; 0 when refused. */
  pages: number;
}

export interface DocumentsReport {
  symbol: string;
  name: string;
  documents: FoundDocument[];
  /** Kinds with no usable document. */
  missing: DocumentKind[];
  /** Such as a search that failed, which is not the same as finding nothing. */
  notes: string[];
}
