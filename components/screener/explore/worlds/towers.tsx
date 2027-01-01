"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { CheckIcon, FlagIcon, LayersIcon, MinusIcon, RotateCcwIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatChartValue, getPeerColumn } from "@/lib/peer-columns";
import { initialsOf, photoOf } from "@/lib/screener/investor-photos";
import { readOff } from "@/lib/screener/scale";
import { CHOICES, MOST_BLOCKS, MOST_WEIGHT, readMix, STYLES, styleOf, towers, wantsText, writeMix, type Block, type Part, type Style, type Tower } from "@/lib/screener/value";
import { cn } from "@/lib/utils";
import { Pager, useNarrow } from "./parts";
import { Scale } from "./scale";
import { Stage, type Label } from "./stage";
import type { WorldProps } from "./world";

const GAP = 9;
/** The height of a full tower of 100. */
const FULL = 34;
const SEAM = 0.18;
/** One for each block, from the ground up; the second is for a figure that misses its limit. */
const COLORS = ["#3987e5", "#d95926", "#199e70", "#9085e9", "#c98500", "#d55181"];
const FADED = ["#294a77", "#6b3a2b", "#1f5447", "#4c4b79", "#614a1c", "#69354f"];
const COUNTS = ["Not at all", "A little", "Normal", "A lot"];

const label = (key: string) => getPeerColumn(key)!.label;
const figureOf = (p: Part) => (p.value === null ? "No profit or growth of its own" : formatChartValue(getPeerColumn(p.key)!, p.value));

/** One tower for each company, one block for each thing that makes a good price. Taller fits the chosen idea better. */
interface TowersProps extends WorldProps { styleId: string | null; mix: string | null; /** The open company is on the scale. */ weighing: boolean; /** The measures taken off it. */ off: string | null; set: (next: Record<string, string | null>) => void }
export function Towers({ weighing, off, ...props }: TowersProps) {
  const { companies, open, motion, set } = props;
  const taken = useMemo(() => readOff(off), [off]);
  const company = weighing ? companies.find((c) => c.symbol === open) : undefined;
  if (company) return <Scale company={company} off={taken} onOff={(next) => set({ off: next.join(",") || null })} onBack={() => set({ weigh: null, off: null })} motion={motion} />;
  return <Skyline {...props} />;
}

function Skyline({ companies, open, motion, styleId, mix, set }: Omit<TowersProps, "weighing" | "off">) {
  const onOpen = (symbol: string) => set({ co: symbol, weigh: "1" });
  const narrow = useNarrow();
  const size = narrow ? 4 : 10;
  const style = styleOf(styleId);
  const blocks = useMemo(() => readMix(mix, style), [mix, style]);
  const changed = writeMix(blocks) !== writeMix(style.blocks);
  const [safe, setSafe] = useState(false);
  const [turned, setTurned] = useState({ of: "", page: 0 });

  const everyone = useMemo(() => towers(companies, blocks, style), [companies, blocks, style]);
  const all = useMemo(() => (safe ? everyone.filter((t) => !t.flags.length).map((t, i) => ({ ...t, rank: i + 1 })) : everyone), [everyone, safe]);
  const flagged = everyone.length - (safe ? all.length : everyone.filter((t) => !t.flags.length).length);
  // Another idea starts at its first page again.
  const page = turned.of === style.id ? Math.min(turned.page, Math.max(0, Math.ceil(all.length / size) - 1)) : 0;
  const shown = useMemo(() => {
    const list = all.slice(page * size, (page + 1) * size);
    const wanted = page === 0 && open && !list.some((t) => t.company.symbol === open) ? all.find((t) => t.company.symbol === open) : undefined;
    return wanted ? [...list.slice(0, size - 1), wanted] : list;
  }, [all, page, size, open]);

  const { picture, labels } = useMemo(() => {
    const xOf = (i: number) => (i - (shown.length - 1) / 2) * GAP;
    const wide = Math.max(shown.length, 4) * GAP;
    const pieces = shown.flatMap((t, i) => {
      const floors = t.parts.map((_, n) => t.parts.slice(0, n).reduce((sum, p) => sum + p.height, 0));
      return t.parts.map((p, n) => {
        const n0 = blocks.findIndex((b) => b.key === p.block);
        return { key: `${t.company.symbol}:${p.block}`, id: t.company.symbol, x: xOf(i), y: (floors[n] / 100) * FULL, z: 0, w: 5.6, h: Math.max(0.05, (p.height / 100) * FULL - SEAM), color: (p.meets === false ? FADED : COLORS)[n0 % COLORS.length], wait: i * 40 };
      });
    });
    const labels: Label[] = shown.flatMap((t, i) => {
      const tone = t.company.symbol === open ? ("strong" as const) : ("plain" as const);
      return [
        { key: `v${t.company.symbol}`, x: xOf(i), y: (t.total / 100) * FULL + 0.6, z: 2.8, text: <span className="inline-flex items-center gap-1">{t.flags.length > 0 && <FlagIcon className="size-3 fill-current text-[#e66767]" aria-label="Has a warning" />}#{t.rank}{!narrow && ` · ${Math.round(t.total)}`}</span>, tone },
        { key: `n${t.company.symbol}`, x: xOf(i), y: -0.8, z: 7.4, side: "under" as const, text: <span className={cn("block truncate", narrow ? "max-w-11" : "max-w-18")}>{t.company.symbol}</span>, tone: t.company.symbol === open ? ("strong" as const) : ("soft" as const) },
      ];
    });
    const props = [{ x: 0, y: -0.8, z: 0, w: wide + 6, h: 0.8, d: 14, color: "#2c3444" }];
    return { picture: { pieces, props, view: { x: 0, y: FULL / 2 - 0.5, z: 0, w: wide + 14, h: FULL + 14, from: [0, 0.3, 1] as [number, number, number] }, ms: 550 }, labels };
  }, [shown, blocks, open, narrow]);

  const change = (next: Block[]) => { const text = writeMix(next); set({ mix: text === writeMix(style.blocks) ? null : text }); };
  const weigh = (key: string, weight: number) => { const next = blocks.map((b) => (b.key === key ? { ...b, weight } : b)); if (next.some((b) => b.weight)) change(next); };
  const say = (symbol: string) => { const t = shown.find((x) => x.company.symbol === symbol); return t && <About tower={t} blocks={blocks} />; };
  const first = all[0];
  const photo = photoOf(style.id);

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto pb-1 md:flex-wrap" role="group" aria-label="Whose idea of a good price">
        {STYLES.map((s) => {
          return <button key={s.id} type="button" aria-pressed={s.id === style.id} onClick={() => set({ style: s.id === STYLES[0].id ? null : s.id, mix: null })} className={cn("inline-flex shrink-0 items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-xs transition-colors", s.id === style.id ? "border-chart-1 bg-chart-1/15 font-medium" : "hover:bg-muted")}><Face style={s} />{s.name}</button>;
        })}
      </div>
      <div className="flex items-center gap-3 rounded-lg bg-muted/50 px-4 py-2.5">
        <Face style={style} large />
        <div className="min-w-0" aria-live="polite">
        <p className="text-sm"><strong>{style.idea}</strong>{changed && <span className="text-muted-foreground"> Changed by you.</span>}</p>
        {first && <p className="text-xs text-muted-foreground">Fits best here: <button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={() => onOpen(first.company.symbol)}>{first.company.name}</button>, with {Math.round(first.total)} of 100.{first.flags.length > 0 && ` But look out: ${first.flags[0][0].toLowerCase()}${first.flags[0].slice(1)}.`}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Pager page={page} size={size} total={all.length} onPage={(p) => setTurned({ of: style.id, page: p })} order="best fit first" names={["Better fits", "Lesser fits"]} />
        <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" className="accent-chart-1" checked={safe} onChange={(e) => setSafe(e.target.checked)} />Leave out the {flagged.toLocaleString("en-IN")} with a warning <FlagIcon className="size-3 fill-current text-destructive" aria-hidden /></label>
      </div>
      {shown.length ? <Stage shape="block" picture={picture} labels={labels} open={open} motion={motion} about={say} onOpen={onOpen} title={`${shown.length} companies as towers, by ${style.name}`} />
        : <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No company here has enough of these figures. {style.leavesOut && `${style.leavesOut.says}.`}</p>}

      <Mix blocks={blocks} companies={companies} onWeigh={weigh} onChange={change} />
      {changed && <Button size="sm" variant="outline" onClick={() => set({ mix: null })}><RotateCcwIcon />Back to {style.name}</Button>}

      <div className="space-y-1 text-[11px] text-muted-foreground">
        <p>{blocks.some((b) => b.wants) ? "A bright block meets the limit, a dark one does not. " : ""}Within that, a block is taller the better the company stands among those on your screen. Banks and lenders are asked questions that suit them. When over a third of a profit came from outside the business, such as from selling land, only the rest is counted, so its P/E here differs from the one on its page. A company with too few figures has no tower.{style.leavesOut && ` ${style.leavesOut.says}.`}</p>
        <p>{style.note}</p>
        <p>{style.id !== "balanced" && "Our reading of published rules. Not made, checked or endorsed by the investor. "}A tall tower is a place to start reading, not advice to buy.</p>
        {photo && <p>Photo of {style.name}: <a href={photo.from} target="_blank" rel="noreferrer" className="underline underline-offset-2">{photo.by}</a>, <a href={photo.terms} target="_blank" rel="noreferrer" className="underline underline-offset-2">{photo.licence}</a>, cropped.</p>}
      </div>
    </div>
  );
}

/** A free photo where there is one, else initials. */
function Face({ style, large }: { style: Style; large?: boolean }) {
  const photo = photoOf(style.id);
  const size = large ? "size-14 text-base" : "size-7 text-[10px]";
  // The name stands beside it, so it is not read out twice.
  if (photo) return <Image src={photo.src} alt="" width={large ? 56 : 28} height={large ? 56 : 28} unoptimized className={cn("shrink-0 rounded-full object-cover", size)} />;
  return <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full bg-chart-1/20 font-semibold", size)}>{style.id === "balanced" ? <LayersIcon className={large ? "size-6" : "size-3.5"} /> : initialsOf(style.name)}</span>;
}

function Mix({ blocks, companies, onWeigh, onChange }: { blocks: Block[]; companies: WorldProps["companies"]; onWeigh: (key: string, weight: number) => void; onChange: (next: Block[]) => void }) {
  const limits = useMemo(() => blocks.map((b) => wantsText(b.wants, b.key, companies)), [blocks, companies]);
  const used = new Set(blocks.map((b) => b.key));
  return (
    <section aria-label="What counts, and how much" className="rounded-lg border p-3">
      <h4 className="mb-2 text-sm font-medium">What counts, and how much <span className="font-normal text-muted-foreground">Move these to make your own idea of a good price.</span></h4>
      <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {blocks.map((b, i) => (
          <li key={b.key} className="flex items-center gap-2 text-xs">
            <span className="size-3 shrink-0 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} aria-hidden />
            <span className={cn("min-w-0 flex-1", !b.weight && "text-muted-foreground line-through")} title={getPeerColumn(b.key)!.about}>{label(b.key)}{limits[i] && <span className="block text-[11px] text-muted-foreground">wants {limits[i]}</span>}</span>
            <input type="range" min={0} max={MOST_WEIGHT} step={1} value={b.weight} onChange={(e) => onWeigh(b.key, Number(e.target.value))} aria-label={`How much ${label(b.key)} counts`} aria-valuetext={COUNTS[b.weight]} className="w-20 accent-chart-1 sm:w-24" />
            <span className="w-14 text-muted-foreground">{COUNTS[b.weight]}</span>
            <button type="button" aria-label={`Take out ${label(b.key)}`} disabled={!blocks.some((o) => o !== b && o.weight)} onClick={() => onChange(blocks.filter((o) => o !== b))} className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"><XIcon className="size-3" /></button>
          </li>
        ))}
      </ul>
      {blocks.length < MOST_BLOCKS && (
        <select value="" aria-label="Add something that counts" onChange={(e) => onChange([...blocks, { key: e.target.value, weight: 2 }])} className="mt-3 h-7 max-w-full rounded-md border border-input bg-background px-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
          <option value="" disabled>Add something that counts…</option>
          {CHOICES.map((g) => <optgroup key={g.label} label={g.label}>{g.keys.filter((k) => !used.has(k)).map((k) => <option key={k} value={k}>{label(k)}</option>)}</optgroup>)}
        </select>
      )}
    </section>
  );
}

function About({ tower: t, blocks }: { tower: Tower; blocks: Block[] }) {
  return (
    <>
      <p className="font-medium">{t.company.name}</p>
      <p className="mb-1.5 text-muted-foreground">#{t.rank}, {Math.round(t.total)} of 100</p>
      <ul className="space-y-0.5">
        {[...t.parts].reverse().map((p) => {
          const Icon = p.meets === null ? MinusIcon : p.meets ? CheckIcon : XIcon;
          return <li key={p.block} className="flex items-start gap-1.5"><span className="mt-1 size-2 shrink-0 rounded-[2px]" style={{ background: COLORS[blocks.findIndex((b) => b.key === p.block) % COLORS.length] }} /><span className="min-w-0 flex-1">{label(p.key)} <strong>{figureOf(p)}</strong><span className="block text-muted-foreground">{p.wants ? `wants ${p.wants}` : p.value === null ? "counts as last" : `better than ${Math.round(p.place * 100)}% here`}</span></span><Icon className="mt-0.5 size-3 shrink-0" aria-label={p.meets === null ? "No limit" : p.meets ? "Meets the limit" : "Misses the limit"} /></li>;
        })}
        {t.missing.length > 0 && <li className="text-muted-foreground">Not counted: {t.missing.map(label).join(", ")}</li>}
      </ul>
      {t.flags.map((f) => <p key={f} className="mt-1.5 flex items-start gap-1.5"><FlagIcon className="mt-0.5 size-3 shrink-0 fill-current text-destructive" aria-hidden />{f}</p>)}
    </>
  );
}
