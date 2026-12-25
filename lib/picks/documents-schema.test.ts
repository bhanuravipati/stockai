import assert from "node:assert/strict";
import { test } from "node:test";
import { DocumentsReportSchema } from "./documents-schema";

const validReport = {
  symbol: "M&M",
  name: "Sample Company",
  documents: [
    {
      kind: "annual_report" as const,
      title: "Annual Report FY26",
      period: "FY26",
      status: "used" as const,
      reason: "Matched company and period.",
      url: "https://example.com/annual.pdf",
      pages: 140,
    },
    {
      kind: "transcript" as const,
      title: "Local transcript",
      period: null,
      status: "wrong_period" as const,
      reason: "Older than the latest quarter.",
      url: null,
      pages: 0,
    },
  ],
  missing: ["presentation" as const, "shareholding" as const],
  notes: ["One search failed."],
};

test("accepts a valid DocumentsReport with http(s) and null URLs", () => {
  const parsed = DocumentsReportSchema.safeParse(validReport);
  assert.ok(parsed.success, parsed.success ? "" : parsed.error.message);
  assert.equal(parsed.data.documents.length, 2);
  assert.equal(parsed.data.documents[0].url, "https://example.com/annual.pdf");
  assert.equal(parsed.data.documents[1].url, null);

  const httpParsed = DocumentsReportSchema.safeParse({
    ...validReport,
    documents: [{ ...validReport.documents[0], url: "http://example.com/doc.pdf" }],
  });
  assert.equal(httpParsed.success, true);
});

test("accepts every valid DocumentKind and DocumentStatus", () => {
  const kinds = ["annual_report", "transcript", "presentation", "shareholding"] as const;
  const statuses = ["used", "wrong_company", "wrong_period", "wrong_kind", "unreadable"] as const;
  for (const kind of kinds) {
    for (const status of statuses) {
      const parsed = DocumentsReportSchema.safeParse({
        ...validReport,
        documents: [{ ...validReport.documents[0], kind, status }],
        missing: [kind],
      });
      assert.equal(parsed.success, true, `${kind}/${status}`);
    }
  }
});

test("rejects unsafe URL schemes", () => {
  for (const badUrl of ["javascript:alert(1)", "file:///tmp/a.pdf", "ftp://example.com/a.pdf", "data:application/pdf,hi"]) {
    const parsed = DocumentsReportSchema.safeParse({
      ...validReport,
      documents: [{ ...validReport.documents[0], url: badUrl }],
    });
    assert.equal(parsed.success, false, `expected rejection for ${badUrl}`);
  }
});

test("rejects unknown kind, unknown status, negative pages, and non-integer pages", () => {
  assert.equal(
    DocumentsReportSchema.safeParse({
      ...validReport,
      documents: [{ ...validReport.documents[0], kind: "brochure" }],
    }).success,
    false
  );
  assert.equal(
    DocumentsReportSchema.safeParse({
      ...validReport,
      documents: [{ ...validReport.documents[0], status: "skipped" }],
    }).success,
    false
  );
  assert.equal(
    DocumentsReportSchema.safeParse({
      ...validReport,
      documents: [{ ...validReport.documents[0], pages: -1 }],
    }).success,
    false
  );
  assert.equal(
    DocumentsReportSchema.safeParse({
      ...validReport,
      documents: [{ ...validReport.documents[0], pages: 1.5 }],
    }).success,
    false
  );
  assert.equal(
    DocumentsReportSchema.safeParse({
      ...validReport,
      missing: ["unknown_kind"],
    }).success,
    false
  );
});

test("rejects invalid symbols", () => {
  for (const bad of ["", "../etc", "lower", "A/B"]) {
    assert.equal(
      DocumentsReportSchema.safeParse({ ...validReport, symbol: bad }).success,
      false,
      `expected rejection for symbol=${bad}`
    );
  }
});
