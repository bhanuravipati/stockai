"use client";

import type { EquityReport } from "@/lib/equity/types";

/** One or more source references, once each: a number that jumps to the Sources list, or the plain name when it is not listed. */
export function Refs({ cites, numbers, className = "" }: { cites: { filePath: string; sectionId: string }[]; numbers: Map<string, number>; className?: string }) {
  const seen = new Set<string>();
  const unique = cites.filter((c) => !seen.has(`${c.filePath}#${c.sectionId}`) && seen.add(`${c.filePath}#${c.sectionId}`));
  return (
    <span className={`text-[11px] leading-snug text-r-soft ${className}`}>
      Source{unique.length > 1 ? "s" : ""}{" "}
      {unique.map((c, i) => {
        const n = numbers.get(`${c.filePath}#${c.sectionId}`);
        return (
          <span key={i}>
            {i > 0 && ", "}
            {n ? (
              <a href={`#source-${n}`} className="rounded bg-r-accent/10 px-1 font-mono text-r-accent hover:underline print:no-underline">{n}</a>
            ) : (
              <span>{c.filePath.replace(/^\/docs\//, "")}</span>
            )}
          </span>
        );
      })}
    </span>
  );
}

export function Claims({ items, numbers }: { items: EquityReport["thesisFor"]; numbers: Map<string, number> }) {
  if (!items.length) return <p className="text-sm text-r-soft">Nothing found.</p>;
  return (
    <ul className="space-y-3.5">
      {items.map((claim, i) => (
        <li key={i} className="text-[15px] leading-relaxed text-r-ink">
          {claim.text}
          <Refs cites={claim.citations} numbers={numbers} className="mt-1 block" />
        </li>
      ))}
    </ul>
  );
}
