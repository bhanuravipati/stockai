"use client";

import { useState } from "react";
import useSWR from "swr";
import { CheckIcon, PlusIcon } from "lucide-react";
import { formatChartValue, getPeerColumn, type PeerColumnDef } from "@/lib/peer-columns";
import { QUESTIONS, type Question } from "@/lib/screener/city";
import type { FamilyWire } from "@/lib/screener/family-figures";
import { FAMILIES, leadOf, SHARED, type Choice, type Family } from "@/lib/screener/families";
import { fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";

/** A lower price for the same business is better, though P/B on its own may mean little. */
const lowerIsBetter = (c: PeerColumnDef) => c.invert || (c.group === "Valuation" && c.format === "ratio");
const count = (n: number) => n.toLocaleString("en-IN");

/** Which industry a screen looks at, and what matters in it. */
export function IndustryFilter({ choice, used, onChoose, onCondition, onIdea }: {
  choice: Choice;
  /** Metrics the screen that was run already asks about. */
  used: string[];
  onChoose: (next: Choice) => void;
  /** Adds a condition to the screen and runs it. */
  onCondition: (condition: string) => void;
  /** Runs a ready screen in place of the present one. */
  onIdea: (query: string) => void;
}) {
  const { data } = useSWR<FamilyWire>("/api/companies/screen/industries", fetcher, { revalidateOnFocus: false });
  const [several, setSeveral] = useState(choice.families.length > 1);
  const { families, only } = choice;

  function pick(family: Family) {
    const has = families.includes(family);
    const next = several ? (has ? families.filter((f) => f !== family) : [...families, family]) : has && families.length === 1 ? [] : [family];
    onChoose({ families: next, only: only.filter((name) => next.some((f) => f.industries.includes(name))) });
  }
  const narrow = (name: string) => onChoose({ families, only: only.includes(name) ? only.filter((o) => o !== name) : [...only, name] });

  const inside = families.flatMap((f) => f.industries.filter((i) => data?.families[f.key]?.industries[i]).map((name) => ({ name, n: data!.families[f.key].industries[name] })));
  const lead = families.length === 1 ? families[0] : null;
  const ready = leadOf(choice)?.ideas ?? [];
  /** Metrics asked about that a chosen family does not have, and which families these are. */
  const absent = used.flatMap((key) => {
    const without = families.filter((f) => data?.families[f.key]?.silent.includes(key));
    return without.length ? [{ label: getPeerColumn(key)!.label, without: without.map((f) => f.label).join(" and ") }] : [];
  });

  return (
    <section aria-label="Industry" className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium">Industry</h2>
        <button type="button" aria-pressed={several} onClick={() => { if (several && families.length > 1) onChoose({ families: families.slice(0, 1), only: only.filter((o) => families[0].industries.includes(o)) }); setSeveral(!several); }} className={cn("inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-muted", several ? "bg-muted font-medium" : "text-muted-foreground")}>
          {several && <CheckIcon className="size-3" />}Pick several
        </button>
      </div>
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0" role="group" aria-label="Industry families">
        <Pill on={!families.length} label="All companies" n={data?.all.count} onClick={() => onChoose({ families: [], only: [] })} />
        {FAMILIES.map((f) => <Pill key={f.key} on={families.includes(f)} label={f.label} n={data?.families[f.key].count} onClick={() => pick(f)} />)}
      </div>

      {!families.length && <div className="border-t pt-3"><Ready ideas={QUESTIONS} onIdea={onIdea} /></div>}
      {families.length > 0 && (
        <div className="space-y-4 border-t pt-3">
          {inside.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Narrow to">
              <span className="mr-1 text-xs text-muted-foreground">Narrow to</span>
              {inside.map(({ name, n }) => <Pill key={name} small on={only.includes(name)} label={name} n={n} onClick={() => narrow(name)} />)}
            </div>
          )}
          {lead ? (
            <>
              <p className="max-w-prose text-sm">{lead.how}</p>
              {data && <Strip family={lead} data={data} used={used} onCondition={onCondition} />}
            </>
          ) : data && <SideBySide families={families} data={data} />}
          {absent.length > 0 && (
            <p role="status" className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
              {absent.map((a) => `${a.without}: no ${a.label} there, so a condition on it leaves them out.`).join(" ")}{ready.length > 0 && " The ready screens below fit."}
            </p>
          )}
          {ready.length > 0 && <Ready ideas={ready} onIdea={onIdea} />}
          {lead?.missing && <p className="text-xs text-muted-foreground">{lead.missing}</p>}
        </div>
      )}
    </section>
  );
}

function Ready({ ideas, onIdea }: { ideas: Question[]; onIdea: (query: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs text-muted-foreground">Ready screens</span>
      {ideas.map((i) => (
        <button key={i.id} type="button" title={i.query} onClick={() => onIdea(i.query)} className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted">{i.label}</button>
      ))}
    </div>
  );
}

function Pill({ on, label, n, small, onClick }: { on: boolean; label: string; n?: number; small?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("shrink-0 rounded-full border whitespace-nowrap hover:bg-muted", small ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs", on && "border-chart-1 bg-chart-1/15 font-medium")}>
      {label}{n !== undefined && <span className="ml-1.5 tabular-nums text-muted-foreground">{count(n)}</span>}
    </button>
  );
}

/** The five figures that matter, at the middle company. Each can become a condition. */
function Strip({ family, data, used, onCondition }: { family: Family; data: FamilyWire; used: string[]; onCondition: (condition: string) => void }) {
  const { middle, count: n } = data.families[family.key];
  return (
    <div className="space-y-1.5">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {family.watch.flatMap((key) => {
          const column = getPeerColumn(key)!;
          const value = middle[key];
          if (value === undefined) return [];
          const all = data.all.middle[key];
          const condition = `${column.label} ${lowerIsBetter(column) ? "<" : ">"} ${Number(value.toPrecision(3))}`;
          return (
            <li key={key} className="flex flex-col rounded-lg border p-3" title={column.about}>
              <span className="text-xs text-muted-foreground">{column.label}</span>
              <span className="mt-0.5 text-lg font-semibold tabular-nums">{formatChartValue(column, value)}</span>
              {all !== undefined && <span className="text-[11px] text-muted-foreground tabular-nums">All companies {formatChartValue(column, all)}</span>}
              {used.includes(key)
                ? <span className="mt-2 text-[11px] text-muted-foreground">In your screen</span>
                : <button type="button" aria-label={`Add ${condition}`} onClick={() => onCondition(condition)} className="mt-2 inline-flex items-center gap-1 self-start text-[11px] text-chart-1 hover:underline"><PlusIcon className="size-3" />Keep the {lowerIsBetter(column) ? "lower" : "higher"} half</button>}
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-muted-foreground">Each figure is the middle one of the {count(n)} companies in {family.label}: half are above it, half below.</p>
    </div>
  );
}

function SideBySide({ families, data }: { families: Family[]; data: FamilyWire }) {
  const columns = SHARED.map((k) => getPeerColumn(k)!);
  const rows = [...families.map((f) => ({ name: f.label, middle: data.families[f.key].middle })), { name: "All companies", middle: data.all.middle }];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <caption className="mb-1.5 text-left text-[11px] text-muted-foreground">The middle company of each</caption>
        <thead><tr className="text-muted-foreground"><th className="py-1 text-left font-normal">Industry</th>{columns.map((c) => <th key={c.key} title={c.about} className="py-1 pl-3 text-right font-normal whitespace-nowrap">{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-t">
              <th scope="row" className="py-1.5 text-left font-medium whitespace-nowrap">{r.name}</th>
              {columns.map((c) => <td key={c.key} className="py-1.5 pl-3 text-right tabular-nums">{r.middle[c.key] === undefined ? "–" : formatChartValue(c, r.middle[c.key])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
