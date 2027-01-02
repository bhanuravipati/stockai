"use client";

import { useCallback, useMemo, useState } from "react";
import { formatPeerValue, getPeerColumn } from "@/lib/peer-columns";
import type { Explored } from "@/lib/screener/explore";
import { grouped, treemap, type Tile } from "@/lib/screener/shapes";
import { Tip, TintLegend } from "./parts";
import { figure, figures, fitted, spotOf, tintOf, toggled, useCanvas, useDark, type ChartProps, type Draw } from "./shared";

const HEAD = 15;
const inside = (t: Tile, s: { x: number; y: number }) => s.x >= t.x && s.x < t.x + t.w && s.y >= t.y && s.y < t.y + t.h;

/** Industries as blocks, companies as tiles: size is market cap, colour is the metric. */
export function Heatmap({ companies, chosen, picked, onPick, open, onOpen, tintKey }: ChartProps & { tintKey: string }) {
  const dark = useDark();
  const column = getPeerColumn(tintKey)!;
  const [hover, setHover] = useState<{ company: Explored; x: number; y: number } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const tint = useMemo(() => tintOf(figures(companies, column), dark), [companies, column, dark]);

  const blocks = useMemo(() => {
    const cap = (c: Explored) => c.marketCap ?? 0;
    const groups = grouped(companies.filter((c) => cap(c) > 0), (c) => c.industry, cap);
    return treemap(groups.map((g) => g.size), { x: 0, y: 0, w: size.width, h: size.height }).map((tile, i) => {
      const head = tile.h > 40 && tile.w > 44 ? HEAD : 0;
      return { ...groups[i], tile, head, tiles: treemap(groups[i].items.map(cap), { x: tile.x + 1, y: tile.y + head + 1, w: tile.w - 2, h: tile.h - head - 2 }) };
    });
  }, [companies, size]);

  const draw = useCallback<Draw>((ctx, width, height, ink) => {
    if (width !== size.width || height !== size.height) return setSize({ width, height });
    ctx.textAlign = "left";
    for (const block of blocks) {
      if (block.head) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = picked.industries.includes(block.name) ? ink.accent : ink.soft;
        ctx.fillText(fitted(ctx, block.name, block.tile.w - 8), block.tile.x + 3, block.tile.y + 11);
      }
      block.items.forEach((company, i) => {
        const t = block.tiles[i];
        ctx.globalAlpha = !chosen || chosen.has(company.symbol) ? 1 : 0.28;
        ctx.fillStyle = tint.of(figure(company, column));
        ctx.fillRect(t.x + 0.5, t.y + 0.5, Math.max(0.5, t.w - 1), Math.max(0.5, t.h - 1));
        if (company.symbol === open) { ctx.lineWidth = 2; ctx.strokeStyle = ink.text; ctx.strokeRect(t.x + 1, t.y + 1, t.w - 2, t.h - 2); }
        if (t.w < 42 || t.h < 18) return;
        const [r, g, b] = (/\d+,\d+,\d+/.exec(tint.of(figure(company, column)))?.[0] ?? "120,120,120").split(",").map(Number);
        ctx.fillStyle = r * 0.3 + g * 0.59 + b * 0.11 > 140 ? "#111" : "#fff";
        ctx.fillText(fitted(ctx, company.symbol, t.w - 8), t.x + 4, t.y + 13);
        if (t.h > 32) ctx.fillText(fitted(ctx, formatPeerValue(column, company[column.key] as number | undefined), t.w - 8), t.x + 4, t.y + 26);
      });
    }
  }, [blocks, chosen, column, open, picked.industries, size, tint]);
  const { ref, width } = useCanvas(draw);

  function under(spot: { x: number; y: number }) {
    const block = blocks.find((b) => inside(b.tile, spot));
    const at = block?.tiles.findIndex((t) => inside(t, spot)) ?? -1;
    return { block, company: at >= 0 ? block!.items[at] : null };
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="relative min-h-0 flex-1">
        <canvas
          ref={ref}
          role="img"
          aria-label={`${companies.length} companies in blocks by industry, coloured by ${column.label}`}
          className="absolute inset-0 h-full w-full cursor-pointer"
          onPointerMove={(e) => { const s = spotOf(e); const { company } = under(s); setHover(company && { company, ...s }); }}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const { block, company } = under({ x: e.clientX - box.left, y: e.clientY - box.top });
            if (company) onOpen(company.symbol); else if (block) onPick(toggled(picked, block.name));
          }}
        />
        {hover && <Tip company={hover.company} columns={[column, getPeerColumn("marketCap")!]} x={hover.x} y={hover.y} width={width} />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TintLegend tint={tint} column={column} />
        <p className="text-[11px] text-muted-foreground">Click an industry&apos;s name to keep only that one.</p>
      </div>
    </div>
  );
}
