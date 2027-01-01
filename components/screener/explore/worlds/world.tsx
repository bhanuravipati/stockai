"use client";

import { useMemo, type ComponentProps } from "react";
import { useMotionAllowed } from "@/components/sentiment/use-motion";
import type { Explored } from "@/lib/screener/explore";
import { cn } from "@/lib/utils";
import City from "../city";
import { Coins } from "./coins";
import { Follow } from "./follow";
import { Race } from "./race";
import { Stairs } from "./stairs";
import { Towers } from "./towers";

export interface WorldProps { companies: Explored[]; open: string | null; onOpen: (symbol: string | null) => void; motion: boolean }
const WORLDS = {
  follow: { label: "Follow ₹100", asks: "Where does the money go in this trade?", rule: "Each coin is ₹1. Every stop takes its share, and the gold ones left at the end are the profit." },
  value: { label: "Towers", asks: "Who is cheap, and by whose idea?", rule: "Each tower is a company, and each block is one thing that counts. The taller it is, the better it fits." },
  stairs: { label: "Stairs", asks: "Who passes the most checks?", rule: "Each figure is a company. It climbs one step for every check it passes." },
  coins: { label: "Coins", asks: "What do I pay, and what does it keep?", rule: "Each coin is ₹1." },
  race: { label: "Race", asks: "Who grew the fastest?", rule: "Each figure is a company. The further it runs, the more it has grown since the start." },
  city: { label: "City", asks: "What does the whole market look like?", rule: "Each building is a company. Open the guide for what its parts mean." },
} as const;
export type WorldName = keyof typeof WORLDS;

/** The 3D market: six worlds, each with one question. */
export default function World({ world, trade, styleId, mix, weighing, off, ...city }: ComponentProps<typeof City> & { world: WorldName; trade: string | null; styleId: string | null; mix: string | null; weighing: boolean; off: string | null }) {
  const motion = useMotionAllowed();
  const { companies, chosen, open, onOpen, set } = city;
  const inside = useMemo(() => (chosen ? companies.filter((c) => chosen.has(c.symbol)) : companies), [companies, chosen]);
  const shared: WorldProps = { companies: inside, open, onOpen, motion };
  const onScale = world === "value" && weighing && inside.some((c) => c.symbol === open);
  return (
    <div className="min-w-0 space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-6" role="group" aria-label="3D view">
        {(Object.keys(WORLDS) as WorldName[]).map((key) => (
          <button key={key} type="button" aria-pressed={world === key} onClick={() => set({ world: key })} className={cn("rounded-xl border p-3 text-left transition-colors", world === key ? "border-chart-1 bg-chart-1/10" : "bg-card hover:bg-muted/50")}>
            <span className="block text-sm font-medium">{WORLDS[key].label}</span>
            <span className="block text-xs text-muted-foreground">{WORLDS[key].asks}</span>
          </button>
        ))}
      </div>
      {world === "city" ? <City {...city} /> : (
        <section className="space-y-3 rounded-xl border bg-card p-4">
          {world !== "coins" && <p className="text-sm"><strong>{onScale ? "Is it worth its price?" : WORLDS[world].asks}</strong> <span className="text-muted-foreground">{onScale ? "Your ₹100 is on the left, and what it gets is on the right. The heavier side goes down." : WORLDS[world].rule}</span></p>}
          {!inside.length ? <p className="p-8 text-center text-sm text-muted-foreground">No company to show.</p> : world === "follow" ? <Follow {...shared} everyone={companies} trade={trade} set={set} /> : world === "value" ? <Towers {...shared} styleId={styleId} mix={mix} weighing={weighing} off={off} set={set} /> : world === "stairs" ? <Stairs {...shared} /> : world === "coins" ? <Coins {...shared} /> : <Race {...shared} measure={city.measure} set={set} />}
          <p className="text-[11px] text-muted-foreground">Point at anything to read it. {world === "value" ? onScale ? "" : "Click a tower to put that company on the scale." : "Click to open the company."} Drag to look from the side.</p>
        </section>
      )}
    </div>
  );
}
