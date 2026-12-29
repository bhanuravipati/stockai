"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { CompanyResultItem } from "@/components/search/company-result-item";
import { useCompanySearch } from "@/components/search/use-company-search";
import { Button } from "@/components/ui/button";
import { Command, CommandDialog, CommandEmpty, CommandInput, CommandList } from "@/components/ui/command";

export function CompanyPicker({ onPick, chosen }: { onPick: (symbol: string) => void; chosen?: string | null }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { results, loading } = useCompanySearch(query);

  return (
    <>
      <Button variant="outline" className="w-full max-w-sm justify-start gap-2 text-muted-foreground" onClick={() => setOpen(true)}>
        <Search className="size-4" />
        {chosen ?? "Choose a company"}
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Choose a company" description="Search by name or symbol">
        <Command shouldFilter={false}>
          <CommandInput value={query} onValueChange={setQuery} placeholder="Search by company name or symbol..." />
          <CommandList>
            {!loading && query.trim().length > 0 && <CommandEmpty>No companies found.</CommandEmpty>}
            {results.map((company) => (
              <CompanyResultItem
                key={company.symbol}
                company={company}
                onSelect={(symbol) => {
                  setOpen(false);
                  setQuery("");
                  onPick(symbol);
                }}
              />
            ))}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
