/** What `python -m picks_agent.documents` says of one added file. Types only, so client code can import it. */
export type DocumentKind = "annual_report" | "transcript" | "presentation" | "shareholding" | "results_file" | "other_document";
export type DocumentStatus = "used" | "wrong_company" | "wrong_period" | "wrong_kind" | "unreadable";

export interface FoundDocument {
  kind: DocumentKind;
  title: string;
  /** Such as "FY26" or "Q2 FY27"; null when it could not be told. */
  period: string | null;
  status: DocumentStatus;
  /** One plain sentence: why it was used or refused. */
  reason: string;
  /** Always null: a person's own file has no web address. */
  url: null;
  /** Text pages saved; 0 when refused. */
  pages: number;
}

