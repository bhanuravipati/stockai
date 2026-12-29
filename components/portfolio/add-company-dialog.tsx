"use client";

import { useState } from "react";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { CompanyResultItem } from "@/components/search/company-result-item";
import { useCompanySearch } from "@/components/search/use-company-search";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { addCompany } from "@/lib/portfolio/storage";
import { MAX_COMPANIES, portfolioSymbol } from "@/lib/portfolio/symbols";

/** Stays open so several companies can be added in one go. */
export function AddCompanyDialog({ symbols }: { symbols: string[] }) {
  const [query, setQuery] = useState("");
  const { results, loading } = useCompanySearch(query);
  const full = symbols.length >= MAX_COMPANIES;
  const added = new Set(symbols);
  const shown = results.filter((r) => !added.has(portfolioSymbol(r.symbol)));

  return (
    <Dialog onOpenChange={(open) => !open && setQuery("")}>
      <DialogTrigger
        render={
          <Button size="lg" variant="outline" disabled={full} className="h-10 gap-2 rounded-full border-r-line bg-r-raised px-5">
            <PlusIcon className="size-4" aria-hidden /> {full ? `${MAX_COMPANIES} companies is the limit` : "Add companies"}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add companies to your portfolio</DialogTitle>
          <DialogDescription>Search by name or symbol. {symbols.length} of {MAX_COMPANIES} added.</DialogDescription>
        </DialogHeader>
        <Command shouldFilter={false} className="rounded-lg! border">
          <CommandInput value={query} onValueChange={setQuery} placeholder="Search NSE and BSE companies..." />
          <CommandList className="max-h-80">
            {loading && (
              <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" aria-hidden /> Searching...
              </p>
            )}
            {!loading && query.trim() && !shown.length && <CommandEmpty>{results.length ? "Already in your portfolio." : "No companies found."}</CommandEmpty>}
            {!loading && !full && shown.map((company) => (
              <CompanyResultItem key={company.symbol} company={company} onSelect={(symbol) => addCompany(symbol, company.name)} />
            ))}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
