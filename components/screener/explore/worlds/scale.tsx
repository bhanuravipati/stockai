"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeftIcon, FlagIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Explored } from "@/lib/screener/explore";
import { MOST_COUNTED, PAID, tiltOf, weigh, weightsOf } from "@/lib/screener/scale";
import { flagsOf } from "@/lib/screener/value";
import { cn } from "@/lib/utils";
import { useNarrow } from "./parts";
import { Stage, type Label } from "./stage";
import type { Piece } from "./stage-scene";

const COLORS: Record<string, string> = { profit: "#3987e5", assets: "#d95926", cash: "#199e70", growth: "#9085e9", past: "#c98500" };
const PRICE = "#a3acbd";
const WOOD = "#667085";
/** Half the beam, the height it rests at, and how far the pans hang below it. */
const ARM = 17;
const TOP = 30;
const HANG = 25;
/** The height of the fuller pan. */
const FULL = 17;
const rupees = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;

/** ₹100 of price on the left, what it gets on the right. The heavier side goes down. */
export function Scale({ company, off, onOff, onBack, motion }: { company: Explored; off: string[]; onOff: (off: string[]) => void; onBack: () => void; motion: boolean }) {
  const narrow = useNarrow();
  const weights = useMemo(() => weightsOf(company), [company]);
  const result = useMemo(() => weigh(weights, off), [weights, off]);
  const flags = useMemo(() => flagsOf(company), [company]);
  /** The company whose weights are already on: the scale first stands level, then tips. */
  const [tipped, setTipped] = useState<string | null>(null);
  useEffect(() => { const timer = setTimeout(() => setTipped(company.symbol), 700); return () => clearTimeout(timer); }, [company.symbol]);
  const settled = !motion || tipped === company.symbol;

  const scene = useMemo(() => {
    if (!result) return null;
    const tilt = settled ? tiltOf(result.gets) : 0;
    const unit = FULL / Math.max(PAID, result.gets);
    // The right end goes down when the beam turns below zero.
    const end = (side: 1 | -1) => ({ x: side * ARM * Math.cos(tilt), y: TOP + side * ARM * Math.sin(tilt) });
    const [left, right] = [end(-1), end(1)];
    const part = (key: string, more: Omit<Piece, "key" | "id" | "z"> & { z?: number }): Piece => ({ key, id: "", z: 0, ...more });
    const pan = (name: string, at: { x: number; y: number }) => [
      ...[-5, 5].map((dx) => part(`${name}${dx}`, { x: at.x + dx, y: at.y - HANG, w: 0.18, h: HANG, color: WOOD })),
      part(`${name}bar`, { x: at.x, y: at.y - 0.1, w: 10.2, d: 0.4, h: 0.35, color: WOOD }),
      part(`${name}pan`, { x: at.x, y: at.y - HANG - 0.6, w: 11.5, d: 9, h: 0.6, color: WOOD }),
    ];
    const pieces: Piece[] = [
      part("post", { x: 0, y: 0, w: 1.4, h: TOP, color: WOOD }),
      part("beam", { x: 0, y: TOP, w: 2 * ARM + 1, d: 1.2, h: 0.8, turn: tilt, color: "#8a94a8" }),
      ...pan("left", left), ...pan("right", right),
      { key: "price", id: "price", x: left.x, y: left.y - HANG, z: 0, w: 7, h: PAID * unit, color: PRICE },
    ];
    const labels: Label[] = [
      { key: "pay", x: left.x, y: left.y - HANG + PAID * unit + 0.6, z: 3.5, text: <>You pay <strong>₹{PAID}</strong></> },
      { key: "get", x: right.x, y: right.y - HANG + result.gets * unit + 0.6, z: 3.5, text: <>You get <strong>{rupees(result.gets)}</strong></>, tone: "strong" },
    ];
    let floor = right.y - HANG;
    for (const w of result.on) {
      const h = w.part * unit;
      if (h > 0) pieces.push({ key: w.id, id: w.id, x: right.x, y: floor, z: 0, w: 7, h: Math.max(0.05, h - 0.12), color: COLORS[w.id] });
      if (!narrow && h > 1.3) labels.push({ key: `n${w.id}`, x: right.x + 6.6, y: floor + h / 2, z: 3.5, side: "right", text: w.label, tone: "soft" });
      floor += h;
    }
    return { labels, picture: { pieces, props: [{ x: 0, y: -0.8, z: 0, w: 54, h: 0.8, d: 16, color: "#2c3444" }], view: { x: narrow ? 0 : 2, y: TOP / 2 + 1, z: 0, w: narrow ? 50 : 66, h: TOP + 12, from: [0, 0.16, 1] as [number, number, number] }, ms: 900 } };
  }, [result, settled, narrow]);

  const about = (id: string) => {
    if (id === "price") return <><p className="font-medium">The price</p><p>₹{PAID} of {company.name}&apos;s shares.</p></>;
    const w = weights.find((x) => x.id === id);
    return w && <><p className="font-medium">{w.label}: {rupees(w.worth!)} for each ₹{PAID}</p><p>{w.says}.</p></>;
  };
  const usable = weights.filter((w) => w.worth !== null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button size="sm" variant="outline" onClick={onBack}><ArrowLeftIcon />Back to the towers</Button>
        <h3 className="min-w-0 text-base font-semibold">{company.name} on the scale</h3>
      </div>
      <div className="rounded-lg bg-muted/50 px-4 py-2.5 text-sm" aria-live="polite">
        {result ? (
          <>
            <p><strong>{result.side === "worth" ? "What you get weighs more." : result.side === "price" ? "The price weighs more." : "The two sides are about level."}</strong> For each ₹{PAID} you pay, these measures count {rupees(result.gets)}.</p>
            {result.apart && <p className="text-xs text-muted-foreground">They do not agree, so do not lean on the total: {rupees(result.apart[0].counted!)} by {result.apart[0].label.toLowerCase()}, but {rupees(result.apart[1].counted!)} by {result.apart[1].label.toLowerCase()}.</p>}
          </>
        ) : <p>We know too little to weigh this company. It takes at least two measures.</p>}
        {flags.map((f) => <p key={f} className="mt-1 flex items-start gap-1.5 text-xs"><FlagIcon className="mt-0.5 size-3 shrink-0 fill-current text-destructive" aria-hidden />{f}.</p>)}
      </div>
      {scene && <Stage shape="block" picture={scene.picture} labels={scene.labels} open={null} motion={motion} about={about} onOpen={() => {}} title={`A scale: ₹${PAID} of price against ${rupees(result!.gets)} of worth`} />}
      <section aria-label="What is on the scale" className="rounded-lg border p-3">
        <h4 className="mb-2 text-sm font-medium">What is on the scale <span className="font-normal text-muted-foreground">Take a measure off, and see if the scale still tips the same way.</span></h4>
        <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
          {weights.map((w) => {
            const on = w.worth !== null && !off.includes(w.id);
            const last = on && usable.filter((u) => !off.includes(u.id)).length <= 2;
            return (
              <li key={w.id}>
                <label className={cn("flex items-start gap-2 text-xs", w.worth === null && "text-muted-foreground")}>
                  <input type="checkbox" className="mt-0.5 accent-chart-1" checked={on} disabled={w.worth === null || last} onChange={() => onOff(on ? [...off, w.id] : off.filter((id) => id !== w.id))} />
                  <span className="mt-0.5 size-3 shrink-0 rounded-sm" style={{ background: COLORS[w.id] }} aria-hidden />
                  <span className="min-w-0 flex-1"><span className="font-medium">{w.label}</span><span className="block text-[11px] text-muted-foreground">{w.says}.</span></span>
                  <strong className="tabular-nums">{w.worth === null ? "—" : rupees(w.worth)}</strong>
                </label>
              </li>
            );
          })}
        </ul>
      </section>
      <p className="text-[11px] text-muted-foreground">Each measure counts the same, and at most {rupees(MOST_COUNTED)}. A company can be dear against its industry for good reasons, or cheap for bad ones. This is a way of looking, not our Fair Price and not advice to buy or sell.</p>
    </div>
  );
}
