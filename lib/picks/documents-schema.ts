import { z } from "zod";
import type { FoundDocument } from "./documents-view";

const documentKind = z.enum(["annual_report", "transcript", "presentation", "shareholding", "results_file", "other_document"]);
const documentStatus = z.enum(["used", "wrong_company", "wrong_period", "wrong_kind", "unreadable"]);

export const FoundDocumentSchema = z.object({
  kind: documentKind,
  title: z.string(),
  period: z.string().nullable(),
  status: documentStatus,
  reason: z.string(),
  url: z.null(),
  pages: z.number().int().nonnegative(),
}) satisfies z.ZodType<FoundDocument>;
