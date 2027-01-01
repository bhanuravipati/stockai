"use client";

import { useMemo, useState } from "react";
import { canStack, COINS, pageOf, stacks, TALLEST_STACK, type CoinKind } from "@/lib/screener/worlds";
import { cn } from "@/lib/utils";
import { Pager, useNarrow } from "./parts";
import { Stage, type Label } from "./stage";
import type { WorldProps } from "./world";

const GAP = 9;
const THICK = 0.36;
const GOLD = ["#e9bd4b", "#a87f1d"];
const GREY = ["#5a6272", "#434a58"];

/** One stack for each company, one coin for each rupee. */
export function Coins({ companies, open, onOpen, motion }: WorldProps) {
  const narrow = useNarrow();
  const size = narrow ? 4 : 10;
  const able = useMemo(() => companies.filter((c) => canStack(c, "kept")), [companies]);
  const [wanted, setKind] = useState<CoinKind>("price");
  const kind = able.length ? wanted : "price";
  const [turned, setPage] = useState(0);
  const from = kind === "kept" ? able : companies;
  const page = Math.min(turned, Math.max(0, Math.ceil(from.length / size) - 1));
  const shown = useMemo(() => stacks(pageOf(from, page, size, open), kind), [from, page, size, open, kind]);
  const usual = kind === "price" && shown.some((s) => s.usual);

  const { picture, labels } = useMemo(() => {
    const xOf = (i: number) => (i - (shown.length - 1) / 2) * GAP;
    const wide = Math.max(shown.length, 4) * GAP;
    const tallest = Math.max(20, ...shown.map((s) => Math.max(s.coins, Math.min(TALLEST_STACK, s.usual ?? 0))));
    const high = tallest * THICK;
    const pieces = shown.flatMap((s, i) => Array.from({ length: s.coins }, (_, n) => ({
      key: `${s.company.symbol}:${n}`, id: s.company.symbol, x: xOf(i), y: n * THICK, z: 0, w: 6, h: THICK,
      // Every tenth coin is darker, so a stack can be counted.
      color: (n < s.gold ? GOLD : GREY)[(n + 1) % 10 ? 0 : 1], wait: i * 70 + n * 9,
    })));
    const props = [{ x: 0, y: -0.8, z: 0, w: wide + 6, h: 0.8, d: 14, color: "#2c3444" }];
    const plates = shown.flatMap((s, i) => (kind === "price" && s.usual ? [{ x: xOf(i), y: Math.min(TALLEST_STACK, s.usual) * THICK, z: 0, w: 7.2, h: 0.16, d: 7.2, color: "#ffffff", clear: 0.55 }] : []));
    const labels: Label[] = shown.flatMap((s, i) => {
      const top = kind === "kept" ? s.gold * THICK + 2.2 : s.coins * THICK + 0.6;
      const tone = s.company.symbol === open ? ("strong" as const) : ("plain" as const);
      return [
        { key: `v${s.company.symbol}`, x: xOf(i), y: top, z: kind === "kept" ? 3.2 : 3, text: `${!narrow && kind === "kept" && s.amount && s.amount >= 0 ? "Keeps " : ""}${s.note}${s.coins >= TALLEST_STACK && kind === "price" ? " ↑" : ""}`, tone },
        { key: `n${s.company.symbol}`, x: xOf(i), y: -0.8, z: 7.4, side: "under" as const, text: <span className="block max-w-18 truncate">{s.company.symbol}</span>, tone: s.company.symbol === open ? "strong" as const : "soft" as const },
      ];
    });
    return { picture: { pieces, props: [...props, ...plates], view: { x: 0, y: high / 2 - 0.5, z: 0, w: wide + 14, h: high + 16, from: [0, 0.3, 1] as [number, number, number] }, ms: 480 }, labels };
  }, [shown, narrow, kind, open]);

  const say = (symbol: string) => {
    const s = shown.find((x) => x.company.symbol === symbol);
    if (!s) return null;
    return (
      <>
        <p className="font-medium">{s.company.name}</p>
        {s.amount === null ? <p>{s.note === "Loss" ? "It made a loss, so there is no price for ₹1 of profit." : "We do not have this figure."}</p>
          : kind === "price" ? <p>You pay {s.note} for each ₹1 it earned in the last 12 months.{s.usual && ` ₹${s.usual.toFixed(0)} is usual in ${s.company.industry}.`}</p>
            : <p>{s.amount < 0 ? `It ${s.note.toLowerCase()} on every ₹100 of sales.` : `Of every ₹100 of sales it keeps ${s.note}. The rest goes on costs, interest and tax.`}</p>}
      </>
    );
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex rounded-lg border p-0.5" role="group" aria-label="What the coins show">
          {(Object.keys(COINS) as CoinKind[]).filter((k) => k === "price" || able.length).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setPage(0); }} className={cn("rounded-md px-2.5 py-1 text-xs", kind === k ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}>{COINS[k].label}</button>)}
        </div>
        <Pager page={page} size={size} total={from.length} onPage={setPage} />
      </div>
      <p className="text-sm"><strong>{COINS[kind].title}</strong> <span className="text-muted-foreground">{COINS[kind].rule}{usual && " The white plate is what is usual in its industry."}</span></p>
      <Stage shape="coin" picture={picture} labels={labels} open={open} motion={motion} about={say} onOpen={onOpen} title={COINS[kind].title} />
      <p className="text-[11px] text-muted-foreground">Every tenth coin is darker, to help you count.{kind === "price" ? " A tall stack can mean people expect fast growth, and a short one that they expect trouble. Stacks stop at 100 coins." : able.length < companies.length ? " Banks and other finance companies are left out: a share of sales says little about them." : ""}</p>
    </div>
  );
}
