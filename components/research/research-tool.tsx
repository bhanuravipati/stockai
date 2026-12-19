"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { CompanyPicker } from "@/components/sentiment/company-picker";
import { baseSymbol } from "@/lib/equity/symbol";
import { ResearchView } from "@/components/research/research-view";

/** Choose a company, optionally add documents, then start the research. The URL holds the choice. */
export function ResearchTool() {
  const router = useRouter();
  const raw = useSearchParams().get("symbol");
  const symbol = raw ? baseSymbol(raw) : null;
  const pick = (next: string) => router.replace(`/research?symbol=${encodeURIComponent(baseSymbol(next))}`, { scroll: false });

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 md:px-6">
      <header className="space-y-1 print:hidden">
        <h1 className="text-2xl font-bold tracking-tight">Research</h1>
        <p className="text-sm text-muted-foreground">
          Choose a company, add its PDFs if you have them, and start. A cited report and a score out of 100 are made from its documents and Yahoo Finance, and can be saved as a PDF.
        </p>
      </header>
      <div className="print:hidden">
        <CompanyPicker onPick={pick} />
      </div>
      {symbol ? (
        <ResearchView key={symbol} symbol={symbol} />
      ) : (
        <p className="text-sm text-muted-foreground print:hidden">No company chosen yet.</p>
      )}
    </div>
  );
}
