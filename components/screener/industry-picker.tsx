"use client";

import { useState } from "react";
import { Popover } from "@base-ui/react/popover";
import useSWR from "swr";
import { CheckIcon, ChevronDownIcon, FactoryIcon, SearchIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FamilyWire } from "@/lib/screener/family-figures";
import { FAMILIES, nameOf, withFamily, withIndustry, type Choice } from "@/lib/screener/families";
import { fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";

const NOBODY: Choice = { families: [], only: [] };

/** The industry filter beside the charts: the same choice as the one above the screen, in a small place. */
export function IndustryPicker({ choice, onChoose }: { choice: Choice; onChoose: (next: Choice) => void }) {
  const { data } = useSWR<FamilyWire>("/api/companies/screen/industries", fetcher, { revalidateOnFocus: false });
  const [wanted, setWanted] = useState(false);
  const [text, setText] = useState("");
  const { families, only } = choice;
  const several = wanted || families.length > 1;

  const asked = text.trim().toLowerCase();
  const fits = (name: string) => name.toLowerCase().includes(asked);
  const rows = FAMILIES.flatMap((family) => {
    const on = families.includes(family);
    const listed = family.industries.filter((i) => data?.families[family.key]?.industries[i]);
    // A search looks inside every family; without one, only a chosen family opens.
    const inside = asked ? listed.filter(fits) : on && listed.length > 1 ? listed : [];
    return !asked || fits(family.label) || inside.length ? [{ family, on, inside }] : [];
  });

  return (
    <div className="flex items-center gap-1">
      <Popover.Root onOpenChange={(open) => { if (!open) setText(""); }}>
        <Popover.Trigger render={<Button size="sm" variant="outline" className={cn("max-w-72", families.length > 0 && "border-chart-1 bg-chart-1/15")} />}>
          <FactoryIcon />
          <span className="truncate">{families.length ? nameOf(choice) : "All industries"}</span>
          <ChevronDownIcon />
        </Popover.Trigger>
        <Popover.Portal>
          {/* Fixed, as the bar it hangs from stays in view: placed in the page, the first focus would scroll the chart away. */}
          <Popover.Positioner positionMethod="fixed" align="start" sideOffset={6} className="z-50">
            <Popover.Popup aria-label="Choose an industry" className="w-80 max-w-[calc(100vw-2rem)] rounded-lg border bg-popover text-popover-foreground shadow-lg outline-none">
              <div className="flex items-center gap-2 border-b p-2">
                <div className="relative flex-1">
                  <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Find, such as steel" aria-label="Find an industry" autoComplete="off" spellCheck={false} className="h-8 w-full rounded-md border border-input bg-background pr-2 pl-7 text-xs outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50" />
                </div>
                <button type="button" aria-pressed={several} onClick={() => { if (families.length > 1) onChoose(withFamily(choice, families[0], false)); setWanted(!several); }} className={cn("inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-xs hover:bg-muted", several ? "bg-muted font-medium" : "text-muted-foreground")}>
                  {several && <CheckIcon className="size-3" />}Pick several
                </button>
              </div>
              <div className="max-h-[min(22rem,55vh)] overflow-y-auto p-1">
                {!asked && <Row on={!families.length} label="All industries" n={data?.all.count} onClick={() => onChoose(NOBODY)} />}
                {rows.map(({ family, on, inside }) => (
                  <div key={family.key}>
                    <Row on={on} label={family.label} n={data?.families[family.key]?.count} onClick={() => onChoose(withFamily(choice, family, several))} />
                    {inside.length > 0 && (
                      <div role="group" aria-label={`Inside ${family.label}`} className="mb-1 ml-4 border-l pl-1">
                        {inside.map((name) => <Row key={name} small on={only.includes(name)} label={name} n={data!.families[family.key].industries[name]} onClick={() => onChoose(withIndustry(choice, name, several))} />)}
                      </div>
                    )}
                  </div>
                ))}
                {!rows.length && <p className="px-2 py-3 text-xs text-muted-foreground">No industry by that name.</p>}
              </div>
              <p className="border-t px-3 py-2 text-[11px] text-muted-foreground">The charts change to what matters in the industry you choose.</p>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      {families.length > 0 && <Button size="icon" variant="ghost" className="size-7" aria-label="Show all industries" title="Show all industries" onClick={() => onChoose(NOBODY)}><XIcon className="size-3.5" /></Button>}
    </div>
  );
}

function Row({ on, label, n, small, onClick }: { on: boolean; label: string; n?: number; small?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("flex w-full items-center gap-2 rounded-md px-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none", small ? "py-1 text-xs" : "py-1.5 text-sm", on && "font-medium")}>
      <CheckIcon className={cn("size-3.5 shrink-0 text-chart-1", !on && "invisible")} aria-hidden />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {n !== undefined && <span className="text-xs text-muted-foreground tabular-nums">{n.toLocaleString("en-IN")}</span>}
    </button>
  );
}
