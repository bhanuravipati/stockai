/** When the saved market figures are due again. Pure: everything is worked out from the time, in India. */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const IST = 330 * MINUTE;
const OPENS = 9 * 60 + 15;
/** Yahoo runs 15 minutes behind, so the last prices of the day arrive after the 15:30 close. */
const SETTLED = 16 * 60;
const QUOTES_EVERY = 15 * MINUTE;

/** Midnight in India as if it were UTC, and the minutes since then. */
function india(at: number) {
  const local = at + IST;
  const midnight = Math.floor(local / DAY) * DAY;
  return { midnight, minutes: (local - midnight) / MINUTE, weekday: new Date(midnight).getUTCDay() };
}
const isWeekday = (day: number) => day >= 1 && day <= 5;

/** The last time a trading day's prices were final. Holidays count as trading days: a spare refresh does no harm. */
export function lastClose(now: number): number {
  let { midnight } = india(now);
  while (!isWeekday(new Date(midnight).getUTCDay()) || midnight + SETTLED * MINUTE - IST > now) midnight -= DAY;
  return midnight + SETTLED * MINUTE - IST;
}

/** The day that figures read `now` belong to: the last one Yahoo saw any trading on, so a holiday is never a day. Settled once its close has passed. */
export function tradingDay(marketTimes: Date[], now: number): { day: string; settled: boolean } | null {
  const newest = marketTimes.reduce((max, t) => (t.getTime() <= now && t.getTime() > max ? t.getTime() : max), 0);
  if (!newest) return null;
  const { midnight } = india(newest);
  return { day: new Date(midnight).toISOString().slice(0, 10), settled: now >= midnight + SETTLED * MINUTE - IST };
}

/** Nothing saved since the last close. `grace`: how long after a close the older figures may still be used. */
export const closeMissed = (savedAt: Date | null, now: number, grace = 0): boolean => !savedAt || savedAt.getTime() < lastClose(now - grace);

export function quotesDue(savedAt: Date | null, now: number): boolean {
  const { minutes, weekday } = india(now);
  const open = isWeekday(weekday) && minutes >= OPENS && minutes < SETTLED;
  return open && (!savedAt || now - savedAt.getTime() >= QUOTES_EVERY);
}
