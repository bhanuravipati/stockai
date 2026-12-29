/** The whole screener snapshot, with sector and industry kept (readScreenUniverse strips them). Server only. */
import { prisma } from "@/lib/db";
import { snapshotRowToPeerMetrics, type PeerFetchResult } from "@/lib/yfinance";

export interface Universe {
  rows: PeerFetchResult[];
  dataAsOf: Date | null;
}

export async function readUniverse(): Promise<Universe> {
  const saved = await prisma.screenerMetric.findMany();
  const dataAsOf = saved.reduce<Date | null>((newest, row) => (newest && newest > row.fundamentalsUpdatedAt ? newest : row.fundamentalsUpdatedAt), null);
  return { rows: saved.map(snapshotRowToPeerMetrics), dataAsOf };
}
