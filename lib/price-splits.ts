/** Repairs a known Yahoo fault: a share split is recorded, but the prices before it (or before 1 January of its year) were never adjusted. */

export interface SplitEvent {
  date: Date | string | number;
  numerator: number;
  denominator: number;
}

/** From `date` on prices are right; earlier ones must be divided by `factor`. */
export interface SplitGap {
  date: string;
  factor: number;
}

interface Bar {
  date: string;
  close: number;
  open?: number;
  high?: number;
  low?: number;
  volume?: number;
}

const CLOSE_ENOUGH = 0.06; // the share also moves on the day itself
export const MULTIPLES = [1, 2, 3, 4, 5, 10]; // a bonus given with the split, which Yahoo may leave out
const LATE_DAYS = 5;

const day = (d: Date | string | number) => new Date(d).toISOString().slice(0, 10);
const round = (n: number) => Math.round(n * 100) / 100;

/** Gaps between daily closes that a recorded split of the same year explains. A demerger or a crash has no such split and stays. */
export function splitGaps(daily: { date: string; close: number }[], splits: SplitEvent[]): SplitGap[] {
  const gaps: SplitGap[] = [];
  for (const split of splits) {
    const size = split.numerator / split.denominator;
    if (!Number.isFinite(size) || size <= 0 || size === 1) continue;
    const on = day(split.date);
    const last = day(new Date(on).getTime() + LATE_DAYS * 86_400_000);
    for (let i = 1; i < daily.length; i++) {
      const { date, close } = daily[i];
      if (date < `${on.slice(0, 4)}-01-01` || date > last || !close || gaps.some((g) => g.date === date)) continue;
      const ratio = daily[i - 1].close / close;
      const factor = MULTIPLES.map((m) => (size > 1 ? size * m : size / m)).find((f) => Math.abs(ratio / f - 1) <= CLOSE_ENOUGH);
      if (factor) gaps.push({ date, factor });
    }
  }
  return gaps;
}

/** `bars` oldest first, of any length; each runs until the next one starts. */
export function applyGaps<T extends Bar>(bars: T[], gaps: SplitGap[]): T[] {
  if (!gaps.length) return bars;
  return bars.map((bar, i) => {
    const end = bars[i + 1]?.date ?? "9999";
    const product = (some: SplitGap[]) => some.reduce((all, g) => all * g.factor, 1);
    const whole = product(gaps.filter((g) => end <= g.date));
    const inside = product(gaps.filter((g) => bar.date < g.date && g.date < end));
    if (whole === 1 && inside === 1) return bar;
    const next = { ...bar, close: round(bar.close / whole) };
    if (bar.open !== undefined) next.open = round(bar.open / whole / inside);
    if (inside === 1) {
      if (bar.high !== undefined) next.high = round(bar.high / whole);
      if (bar.low !== undefined) next.low = round(bar.low / whole);
      if (bar.volume !== undefined) next.volume = Math.round(bar.volume * whole);
    } else if (bar.high !== undefined && bar.low !== undefined && next.open !== undefined) {
      // The highest and lowest price may stand on either side of the gap.
      next.high = Math.max(round(bar.high / whole / inside), next.open, next.close);
      next.low = Math.min(round(bar.low / whole), next.open, next.close);
    }
    return next;
  });
}
