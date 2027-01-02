"use client";

import { useId, useState } from "react";
import { HandIcon, MaximizeIcon, MinusIcon, PlusIcon, ScanSearchIcon, SearchIcon, SquareDashedMousePointerIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Explored } from "@/lib/screener/explore";
import { findByName } from "@/lib/screener/zoom";
import { cn } from "@/lib/utils";

/** What dragging does on the map. */
export type Tool = "move" | "select";
const TOOLS = [
  { key: "select", label: "Select", about: "Drag a box to keep a group", Icon: SquareDashedMousePointerIcon },
  { key: "move", label: "Move", about: "Drag to move the map", Icon: HandIcon },
] as const;

export function ToolSwitch({ tool, onTool, small }: { tool: Tool; onTool: (tool: Tool) => void; small?: boolean }) {
  return (
    <div className="flex rounded-lg border p-0.5" role="group" aria-label="What dragging does">
      {TOOLS.map(({ key, label, about, Icon }) => (
        <button key={key} type="button" aria-pressed={tool === key} aria-label={small ? label : undefined} title={about} onClick={() => onTool(key)} className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-xs", small && "px-1.5 py-0.5", tool === key ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>
          <Icon className="size-3.5" aria-hidden />{!small && label}
        </button>
      ))}
    </div>
  );
}

export function ZoomButtons({ onZoom, onReset, onPicks, onAll, home, closest, widest, small }: {
  onZoom: (by: number) => void; onReset: () => void;
  /** Left out when nothing is picked. */
  onPicks?: () => void;
  /** Zero and everybody. */
  onAll: () => void;
  home: boolean; closest: boolean; widest: boolean; small?: boolean;
}) {
  const size = small ? "size-6" : "size-7";
  return (
    <div className="flex items-center gap-1">
      {onPicks && !small && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onPicks}><ScanSearchIcon className="size-3.5" />Zoom to my picks</Button>}
      <Button size="icon" variant="outline" className={size} disabled={widest} aria-label="Zoom out" title="Zoom out" onClick={() => onZoom(1 / 1.6)}><MinusIcon className="size-3.5" /></Button>
      <Button size="icon" variant="outline" className={size} disabled={closest} aria-label="Zoom in" title="Zoom in" onClick={() => onZoom(1.6)}><PlusIcon className="size-3.5" /></Button>
      <Button size={small ? "icon" : "sm"} variant="outline" className={small ? size : "h-7 text-xs"} disabled={home} aria-label="Back to the first view" title="Back to the first view" onClick={onReset}><MaximizeIcon className="size-3.5" />{!small && "Reset"}</Button>
      {!small && <Button size="sm" variant="outline" className="h-7 text-xs" disabled={widest} title="From zero to the most extreme company" onClick={onAll}>All values</Button>}
    </div>
  );
}

/** Type a name, and the map goes there. */
export function FindCompany({ companies, onFind }: { companies: Explored[]; onFind: (company: Explored) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [shown, setShown] = useState(false);
  const [at, setAt] = useState(0);
  const found = shown ? findByName(companies, text) : [];
  const asked = shown && text.trim() !== "";
  function choose(company: Explored | undefined) {
    if (!company) return;
    setText("");
    setShown(false);
    onFind(company);
  }
  return (
    <div className="relative">
      <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        type="text" value={text} placeholder="Find a company" autoComplete="off" spellCheck={false}
        role="combobox" aria-label="Find a company on the map" aria-expanded={found.length > 0} aria-controls={id} aria-autocomplete="list" aria-activedescendant={found[at] ? `${id}-${at}` : undefined}
        onChange={(e) => { setText(e.target.value); setShown(true); setAt(0); }}
        onFocus={() => setShown(true)}
        onBlur={() => setShown(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setShown(false);
          else if (e.key === "Enter") { e.preventDefault(); choose(found[at]); }
          else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && found.length) { e.preventDefault(); setAt((at + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length); }
        }}
        className="h-7 w-44 rounded-md border border-input bg-background pr-2 pl-7 text-xs outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      />
      {asked && (
        <div className="absolute top-full left-0 z-30 mt-1 w-64 overflow-hidden rounded-lg border bg-popover text-xs text-popover-foreground shadow-lg">
          <ul id={id} role="listbox" aria-label="Companies on this screen">
            {found.map((c, i) => (
              // The press must not take the focus away, or the list would close before the click.
              <li key={c.symbol} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerDown={(e) => e.preventDefault()} onClick={() => choose(c)} onPointerMove={() => setAt(i)} className={cn("cursor-pointer px-3 py-1.5", i === at && "bg-muted")}>
                <span className="block truncate font-medium">{c.name}</span>
                <span className="block truncate text-muted-foreground">{c.symbol} · {c.industry}</span>
              </li>
            ))}
          </ul>
          {!found.length && <p className="px-3 py-2 text-muted-foreground">Not among the companies on this screen.</p>}
        </div>
      )}
    </div>
  );
}
