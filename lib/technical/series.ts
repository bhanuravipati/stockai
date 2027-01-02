/** The lines behind the signals, one value for each bar; NaN where there is not enough before it. Pure and client-safe. */

export function sma(values: number[], days: number): number[] {
  let sum = 0;
  return values.map((v, i) => {
    sum += v;
    if (i >= days) sum -= values[i - days];
    return i >= days - 1 ? sum / days : NaN;
  });
}

export function ema(values: number[], days: number): number[] {
  const weight = 2 / (days + 1);
  let last = values[0];
  return values.map((v) => (last += weight * (v - last)));
}

/** Wilder's RSI on every day; its last value is `rsi` in `lib/picks/technicals.ts`. */
export function rsiLine(closes: number[], days = 14): number[] {
  let [up, down] = [0, 0];
  return closes.map((close, i) => {
    if (!i) return NaN;
    const move = close - closes[i - 1];
    const [gain, loss] = [Math.max(move, 0), Math.max(-move, 0)];
    if (i <= days) { up += gain / days; down += loss / days; } else { up = (up * (days - 1) + gain) / days; down = (down * (days - 1) + loss) / days; }
    if (i < days) return NaN;
    return up === 0 && down === 0 ? 50 : down === 0 ? 100 : 100 - 100 / (1 + up / down);
  });
}

export function macdLines(closes: number[]): { macd: number[]; signal: number[] } {
  const slow = ema(closes, 26);
  const macd = ema(closes, 12).map((v, i) => v - slow[i]);
  return { macd, signal: ema(macd, 9) };
}

export function bands(closes: number[], days = 20): { middle: number[]; spread: number[] } {
  const middle = sma(closes, days);
  const spread = middle.map((m, i) => (Number.isNaN(m) ? NaN : Math.sqrt(closes.slice(i - days + 1, i + 1).reduce((t, c) => t + (c - m) ** 2, 0) / days)));
  return { middle, spread };
}

/** The highest of the `days` before each bar, that bar left out. */
export function highestBefore(values: number[], days: number): number[] {
  // Places of values that could still become the highest, largest first.
  const queue: number[] = [];
  let head = 0;
  return values.map((v, i) => {
    while (head < queue.length && queue[head] < i - days) head++;
    const top = i >= days ? values[queue[head]] : NaN;
    while (queue.length > head && values[queue[queue.length - 1]] <= v) queue.pop();
    queue.push(i);
    return top;
  });
}
