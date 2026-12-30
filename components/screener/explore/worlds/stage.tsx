"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { makeStage, type Name, type Picture, type Shape, type Stage as Scene } from "./stage-scene";

export interface Label extends Name { text: ReactNode; tone?: "plain" | "strong" | "soft" }
const PLACE = { over: "translate(-50%, -100%)", under: "translate(-50%, 0)", right: "translate(0, -50%)" };

/** The 3D window with its names and the words beside the pointer. `picture` and `labels` must keep their identity while nothing changes. */
export function Stage({ shape, picture, labels, open, motion, about, onOpen, title, children }: {
  shape: Shape; picture: Omit<Picture, "names">; labels: Label[]; open: string | null; motion: boolean;
  /** What is said of a company under the pointer. */
  about: (id: string) => ReactNode;
  onOpen: (id: string) => void; title: string; children?: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const held = useRef(new Map<string, HTMLElement>());
  const pick = useRef(onOpen);
  useEffect(() => { pick.current = onOpen; }, [onOpen]);
  const [flat, setFlat] = useState(false);
  const [hover, setHover] = useState<{ id: string; x: number; y: number; width: number } | null>(null);

  useEffect(() => {
    const place = host.current;
    if (!place) return;
    const names = held.current;
    const stage = makeStage(place, shape, {
      motion,
      name: (key, spot) => {
        const el = names.get(key);
        if (!el) return;
        el.style.opacity = spot ? "1" : "0";
        if (spot) el.style.transform = `translate(${spot.x}px, ${spot.y}px) ${PLACE[(el.dataset.side as keyof typeof PLACE) ?? "over"]}`;
      },
      onHover: (id, spot) => setHover(id ? { id, ...spot, width: place.clientWidth } : null),
      onPick: (id) => pick.current(id),
    });
    scene.current = stage;
    if (!stage) setFlat(true);
    return () => { stage?.dispose(); scene.current = null; };
  }, [shape, motion]);
  useEffect(() => scene.current?.show({ ...picture, names: labels }), [picture, labels, motion]);
  useEffect(() => scene.current?.mark(open), [open, motion]);

  if (flat) return <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">This device cannot draw in 3D. The Explorer shows the same companies.</p>;
  return (
    <div ref={host} role="group" aria-label={title} className="dark relative h-[42svh] min-h-72 overflow-hidden rounded-lg bg-linear-to-b from-[#0b1222] to-[#1c2436] text-foreground md:h-[62svh]">
      {labels.map((l) => (
        <span key={l.key} data-side={l.side ?? "over"} ref={(el) => { if (el) held.current.set(l.key, el); else held.current.delete(l.key); }} className={cn("pointer-events-none absolute top-0 left-0 rounded-md px-1.5 py-0.5 text-center text-[11px] leading-tight whitespace-nowrap opacity-0 tabular-nums", l.tone === "strong" ? "bg-foreground font-semibold text-background" : l.tone === "soft" ? "text-foreground/70" : "bg-background/75 font-medium")}>{l.text}</span>
      ))}
      {hover && (
        <div className="pointer-events-none absolute z-20 w-max max-w-64 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg" style={{ top: hover.y, left: hover.x, transform: `translate(${hover.x > hover.width / 2 ? "calc(-100% - 14px)" : "14px"}, ${hover.y < 130 ? "0" : "-60%"})` }}>{about(hover.id)}</div>
      )}
      {children}
    </div>
  );
}
