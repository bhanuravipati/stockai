"use client";

import { useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FinancialTable, type RowDef, type StatementRow } from "@/components/company/financial-table";

/** Years and quarters in tables of their own, so a full year never stands beside three months. */
export function PeriodToggleTable({
  annual,
  quarterly,
  rows,
  atDate = false,
}: {
  annual: StatementRow[];
  quarterly: StatementRow[];
  rows: RowDef[];
  /** Set for a balance sheet, which is a picture of one day and not of a stretch of time. */
  atDate?: boolean;
}) {
  const [period, setPeriod] = useState<"annual" | "quarterly">(annual.length || !quarterly.length ? "annual" : "quarterly");
  const shown = period === "annual" ? annual : quarterly;
  const about = atDate
    ? `Each column is the position on the last day of ${period === "annual" ? "the financial year" : "that quarter"}.`
    : `Each column is ${period === "annual" ? "a full year" : "the three months"} ending in that month.`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Tabs value={period} onValueChange={(v) => setPeriod(v as "annual" | "quarterly")}>
          <TabsList>
            <TabsTrigger value="annual">Yearly</TabsTrigger>
            <TabsTrigger value="quarterly">Quarterly</TabsTrigger>
          </TabsList>
        </Tabs>
        {shown.length > 0 && <p className="text-xs text-muted-foreground">{about}</p>}
      </div>
      {shown.length > 0 ? (
        <FinancialTable statements={shown} rows={rows} />
      ) : (
        <p className="text-sm text-muted-foreground">Yahoo Finance has no {period === "annual" ? "yearly" : "quarterly"} figures here for this company.</p>
      )}
    </div>
  );
}
