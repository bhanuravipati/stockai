"use client";

import Link from "next/link";
import { RotateCcwIcon } from "lucide-react";
import {
  MAX_FINALISTS,
  type ExclusionReason,
} from "@/lib/picks/finalists";
import type { PartId, RankedRow } from "@/lib/picks/types";
import type { Ownership } from "@/lib/yfinance";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPercent } from "@/lib/format";
import { formatPeerValue } from "@/lib/peer-columns";
import {
  EXCLUSION_LABELS,
  PART_LABELS,
  formatScore,
  peerColumn,
} from "./labels";

const PART_IDS: PartId[] = ["quality", "growth", "value", "safety"];

const MARKET_CAP_COL = peerColumn("marketCap");
const PE_COL = peerColumn("peRatio");
const PB_COL = peerColumn("priceToBook");
const ROE_COL = peerColumn("roe");
const ROA_COL = peerColumn("roa");
const OP_MARGIN_COL = peerColumn("operatingMargin");
const REV_GROWTH_COL = peerColumn("revenueGrowth");
const EARN_GROWTH_COL = peerColumn("earningsGrowth");
const DEBT_COL = peerColumn("debtToEquity");
const NET_INCOME_COL = peerColumn("netIncome");

interface CompareStepProps {
  industries: string[];
  matches: RankedRow[];
  dropped: string[];
  finalistSymbols: Set<string>;
  excludedReasons: Map<string, ExclusionReason>;
  selectedSymbols: Set<string>;
  isCustomPick: boolean;
  ignoredPickCount: number;
  ownership: Record<string, Ownership | null>;
  ownershipLoading: boolean;
  onTogglePick: (symbol: string) => void;
  onResetPicks: () => void;
}

function formatHolding(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return formatPercent(value * 100);
}

export function CompareStep({
  industries,
  matches,
  dropped,
  finalistSymbols,
  excludedReasons,
  selectedSymbols,
  isCustomPick,
  ignoredPickCount,
  ownership,
  ownershipLoading,
  onTogglePick,
  onResetPicks,
}: CompareStepProps) {
  const droppedSet = new Set(dropped);
  const selectedCount = selectedSymbols.size;
  const atPickLimit = selectedCount >= MAX_FINALISTS;

  return (
    <section aria-labelledby="step-compare-heading" className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="step-compare-heading" className="text-lg font-semibold tracking-tight">
            3. Compare
          </h2>
          <p className="text-sm text-muted-foreground">
            Each company is ranked against its whole industry in the snapshot. Up to 3 qualifiers per industry are preselected (max {MAX_FINALISTS} in total).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">
            {selectedCount} / {MAX_FINALISTS} selected
          </Badge>
          {isCustomPick && (
            <Button size="xs" variant="outline" onClick={onResetPicks}>
              <RotateCcwIcon />
              Reset to top 3
            </Button>
          )}
        </div>
      </div>

      {ignoredPickCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {ignoredPickCount} {ignoredPickCount === 1 ? "symbol" : "symbols"} from the link{" "}
          {ignoredPickCount === 1 ? "is" : "are"} not in the chosen industries and{" "}
          {ignoredPickCount === 1 ? "was" : "were"} ignored.
        </p>
      )}

      {selectedCount === 0 && (
        <div className="rounded-lg border border-dashed bg-card p-5 text-sm text-muted-foreground">
          No finalists selected. {isCustomPick
            ? "Tick companies below or reset to the automatic top 3."
            : "None of the companies in your chosen industries qualified."}
        </div>
      )}

      {industries.map((industry) => {
        const rows = matches
          .filter((r) => r.company.industry === industry && !droppedSet.has(r.company.symbol))
          .sort((a, b) => {
            const aFin = finalistSymbols.has(a.company.symbol) ? 1 : 0;
            const bFin = finalistSymbols.has(b.company.symbol) ? 1 : 0;
            if (aFin !== bFin) return bFin - aFin;
            return (
              (b.score ?? -1) - (a.score ?? -1) ||
              (b.company.marketCap ?? 0) - (a.company.marketCap ?? 0)
            );
          });

        const qualifiedCount = rows.filter((r) => finalistSymbols.has(r.company.symbol)).length;

        return (
          <div key={industry} className="space-y-2 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold">{industry}</h3>
              <p className="text-xs text-muted-foreground">
                {rows.length} {rows.length === 1 ? "company" : "companies"} · {qualifiedCount} preselected
              </p>
            </div>

            {rows.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">
                No matching companies left in this industry.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">Pick</TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead className="text-right">Rank</TableHead>
                    {PART_IDS.map((partId) => (
                      <TableHead key={partId} className="text-right">
                        {PART_LABELS[partId]}
                      </TableHead>
                    ))}
                    <TableHead className="text-right">Market Cap</TableHead>
                    <TableHead className="text-right">P/E</TableHead>
                    <TableHead className="text-right">P/B</TableHead>
                    <TableHead className="text-right">ROE</TableHead>
                    <TableHead className="text-right">Op. Margin / ROA</TableHead>
                    <TableHead className="text-right">Rev. Growth</TableHead>
                    <TableHead className="text-right">Earn. Growth</TableHead>
                    <TableHead className="text-right">Debt / Eq</TableHead>
                    <TableHead className="text-right">Net Income</TableHead>
                    <TableHead>Shareholding</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const { symbol, name } = row.company;
                    const checked = selectedSymbols.has(symbol);
                    const disabled = !checked && atPickLimit;
                    const isFinalist = finalistSymbols.has(symbol);
                    const reason = excludedReasons.get(symbol);
                    const own = ownership[symbol];

                    return (
                      <TableRow
                        key={symbol}
                        data-state={checked ? "selected" : undefined}
                      >
                        <TableCell>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => onTogglePick(symbol)}
                            aria-label={`Select ${name}`}
                            className="size-4 accent-primary disabled:cursor-not-allowed disabled:opacity-40"
                          />
                        </TableCell>
                        <TableCell className="min-w-44">
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center gap-1.5">
                              <Link
                                href={`/company/${encodeURIComponent(symbol)}`}
                                className="font-medium hover:underline"
                              >
                                {name}
                              </Link>
                              {row.financial && (
                                <Badge variant="outline" className="text-[10px]">
                                  Financial
                                </Badge>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-xs text-muted-foreground">
                                {symbol}
                              </span>
                              {row.usesSector && (
                                <Badge variant="secondary" className="text-[10px]">
                                  Compared with its sector
                                </Badge>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {row.score === null ? "—" : `${formatScore(row.score)} / 100`}
                        </TableCell>
                        {PART_IDS.map((partId) => (
                          <TableCell
                            key={partId}
                            className="text-right text-muted-foreground tabular-nums"
                          >
                            {formatScore(row.parts[partId])}
                          </TableCell>
                        ))}
                        <TableCell className="text-right tabular-nums">
                          {formatPeerValue(MARKET_CAP_COL, row.company.marketCap)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatPeerValue(PE_COL, row.company.peRatio)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatPeerValue(PB_COL, row.company.priceToBook)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatPeerValue(ROE_COL, row.company.roe)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.financial
                            ? row.company.roa == null
                              ? "—"
                              : `${formatPeerValue(ROA_COL, row.company.roa)} ROA`
                            : formatPeerValue(OP_MARGIN_COL, row.company.operatingMargin)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatPeerValue(REV_GROWTH_COL, row.company.revenueGrowth)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatPeerValue(EARN_GROWTH_COL, row.company.earningsGrowth)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.financial
                            ? "—"
                            : formatPeerValue(DEBT_COL, row.company.debtToEquity)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatPeerValue(NET_INCOME_COL, row.company.netIncome)}
                        </TableCell>
                        <TableCell className="min-w-44 text-xs text-muted-foreground">
                          {own ? (
                            <div className="space-y-0.5 tabular-nums">
                              <div>Insiders (mostly promoters): {formatHolding(own.insidersPercentHeld)}</div>
                              <div>Institutions: {formatHolding(own.institutionsPercentHeld)}</div>
                            </div>
                          ) : !(symbol in ownership) ? (
                            // Only some rows are fetched: say so, so it does not read as "no data".
                            <span>{ownershipLoading ? "Loading…" : "Not loaded"}</span>
                          ) : (
                            <span>—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-1">
                            {isFinalist && checked && (
                              <Badge variant="default">Finalist</Badge>
                            )}
                            {isFinalist && !checked && (
                              <Badge variant="outline">Unselected</Badge>
                            )}
                            {!isFinalist && checked && (
                              <>
                                <Badge variant="secondary">Selected manually</Badge>
                                {reason && (
                                  <span className="text-xs text-muted-foreground">
                                    {EXCLUSION_LABELS[reason]}
                                  </span>
                                )}
                              </>
                            )}
                            {!isFinalist && !checked && reason && (
                              <Badge variant="outline">{EXCLUSION_LABELS[reason]}</Badge>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        );
      })}
    </section>
  );
}
