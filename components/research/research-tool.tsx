"use client";

import { useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { CompanyPicker } from "@/components/sentiment/company-picker";
import { fraunces } from "@/components/research/fonts";
import { fetcher } from "@/lib/swr-fetcher";
import { baseSymbol } from "@/lib/equity/symbol";
import { ResearchView } from "@/components/research/research-view";

/** Choose a company, optionally add documents, then start the research. The URL holds the choice. */
export function ResearchTool() {
  const router = useRouter();
  const raw = useSearchParams().get("symbol");
  const symbol = raw ? baseSymbol(raw) : null;
  const company = useSWR<{ company: { name: string } | null }>(symbol ? `/api/companies/${encodeURIComponent(symbol)}` : null, fetcher);
  const name = company.data?.company?.name ?? null;
  const pick = (next: string) => router.replace(`/research?symbol=${encodeURIComponent(baseSymbol(next))}`, { scroll: false });

  return (
    <div className={`research ${fraunces.variable} mx-auto max-w-6xl space-y-8 px-4 py-10 md:px-6`}>
      <header className="space-y-3 print:hidden">
        <p className="text-xs font-semibold tracking-[0.2em] text-r-accent uppercase">Nebulion Research</p>
        <h1 className="font-display text-4xl leading-tight font-semibold tracking-tight text-r-ink md:text-5xl">
          Is it a strong company
          <br className="hidden sm:block" /> at a good price?
        </h1>
        <p className="max-w-2xl text-[15px] leading-relaxed text-r-soft">
          Choose a company, add its PDFs if you have them, and start. You get a cited report and a score out of 100, built from the documents and Yahoo
          Finance, that you can save as a PDF.
        </p>
        <div className="pt-1">
          <CompanyPicker onPick={pick} chosen={name ? `${name} (${symbol})` : symbol} />
        </div>
      </header>
      {symbol ? <ResearchView key={symbol} symbol={symbol} /> : null}
    </div>
  );
}
