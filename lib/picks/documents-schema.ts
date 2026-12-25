import { z } from "zod";
import { isSymbol } from "@/lib/portfolio/symbols";
import type { DocumentsReport } from "./documents-view";

const documentKind = z.enum(["annual_report", "transcript", "presentation", "shareholding"]);
const documentStatus = z.enum(["used", "wrong_company", "wrong_period", "wrong_kind", "unreadable"]);
/** Web links come from search results, so only http(s) addresses or null (local file) are allowed. */
const httpUrlOrNull = z.string().regex(/^https?:\/\//i).nullable();

export const FoundDocumentSchema = z.object({
  kind: documentKind,
  title: z.string(),
  period: z.string().nullable(),
  status: documentStatus,
  reason: z.string(),
  url: httpUrlOrNull,
  pages: z.number().int().nonnegative(),
});

export const DocumentsReportSchema = z.object({
  symbol: z.string().refine(isSymbol, "Invalid symbol"),
  name: z.string(),
  documents: z.array(FoundDocumentSchema),
  missing: z.array(documentKind),
  notes: z.array(z.string()),
}) satisfies z.ZodType<DocumentsReport>;
