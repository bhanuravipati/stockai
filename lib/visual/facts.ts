/**
 * The home page's 900 blocks, and where each one stands in the six scenes. They follow one company, made up for this:
 * its share price, its figures, the work of the agents, their argument, the check of each claim, and the score.
 * No DOM or three.js here, so it can be tested.
 */
export const FACTS = 900;
export const SCENES = ["price", "numbers", "team", "argue", "check", "score"] as const;
export const ANALYSTS = ["Business", "Growth", "News", "Economy", "Crowd"] as const;
/** The score in the last scene. An example, and the page says so. */
export const EXAMPLE_SCORE = 74;

/** Colours by number; the scene fills them in from the theme. The first five are the analysts'. */
export const COLOUR = { ink: 5, quiet: 6, gain: 7, loss: 8, against: 9 } as const;

export interface Block {
  x: number; y: number; z: number;
  sx: number; sy: number; sz: number;
  /** Colour `from`, mixed by `mix` with colour `to`. */
  from: number; to: number; mix: number;
}
export const newBlock = (): Block => ({ x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1, from: 0, to: 0, mix: 0 });

/** The same "random" number from 0 to 1 for the same input, every time. */
export function chance(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

// Scene 1: candles, four blocks a layer.
const CANDLES = 18;
const STEP = 0.29;
const LAYER = 0.105;
interface Spot { candle: number; y: number; corner: number; wick: boolean }

export const candles = (() => {
  let price = -1.05;
  const raw = Array.from({ length: CANDLES }, (_, i) => {
    const open = price;
    const move = 0.46 * Math.sin(i * 0.95 + 0.6) + 0.12 + (chance(i) - 0.5) * 0.34;
    price = open + move;
    return { x: (i - (CANDLES - 1) / 2) * STEP, low: Math.min(open, price), high: Math.max(open, price), up: price >= open };
  });
  // Fitted to the height of the picture.
  const [bottom, top] = [Math.min(...raw.map((c) => c.low)), Math.max(...raw.map((c) => c.high))];
  const fit = (y: number) => -1.2 + ((y - bottom) / (top - bottom)) * 2.9;
  return raw.map((c) => ({ ...c, low: fit(c.low), high: fit(c.high) }));
})();

const spots: Spot[] = (() => {
  const out: Spot[] = [];
  candles.forEach(({ low, high }, candle) => {
    for (let y = low; y <= high + 0.001 || y === low; y += LAYER) for (let corner = 0; corner < 4; corner++) out.push({ candle, y, corner, wick: false });
    const reach = 0.16 + chance(candle + 40) * 0.3;
    for (let d = LAYER; d < reach; d += LAYER) out.push({ candle, y: high + d, corner: 0, wick: true }, { candle, y: low - d, corner: 0, wick: true });
  });
  return out;
})();

/** Which candle an analyst is reading, moving on every few seconds. */
export function reading(analyst: number, seconds: number): number {
  return Math.floor(chance(analyst * 31 + Math.floor(seconds / 2.6 + analyst * 0.2) * 7) * CANDLES);
}

function price(i: number, t: number, b: Block) {
  // What is left over lies under the chart as volume.
  const spot = spots[i];
  if (!spot) {
    const n = i - spots.length;
    const candle = n % CANDLES;
    const row = Math.floor(n / CANDLES);
    const tall = 0.08 + chance(candle + 9) * 0.3;
    b.x = candles[candle].x; b.y = -2 + tall / 2; b.z = ((row % 8) - 3.5) * 0.09;
    b.sx = 0.12; b.sy = row < 8 ? tall : 0; b.sz = 0.07;
    b.from = b.to = COLOUR.quiet; b.mix = 0;
    return;
  }
  const c = candles[spot.candle];
  const across = spot.wick ? 0 : 0.052;
  b.x = c.x + (spot.corner % 2 ? across : -across);
  b.y = spot.y;
  b.z = spot.corner > 1 ? across : -across;
  b.sx = b.sz = spot.wick ? 0.03 : 0.094;
  b.sy = 0.094;
  b.from = c.up ? COLOUR.gain : COLOUR.loss;
  b.to = b.from; b.mix = 0;
  for (let a = 0; a < ANALYSTS.length; a++) {
    if (reading(a, t) !== spot.candle) continue;
    const into = (t / 2.6 + a * 0.2) % 1;
    b.to = a; b.mix = smooth(into * 5) * smooth((1 - into) * 5);
  }
}

// Scene 2: six small models of what there is to know about a company.
export const SOURCES = [
  { name: "Profit and loss", says: "Profit up 18% in a year" },
  { name: "Balance sheet", says: "Owns more than it owes" },
  { name: "Cash flow", says: "Cash fell in two quarters" },
  { name: "Industry", says: "Third largest of six" },
  { name: "Economy", says: "Interest rates still high" },
  { name: "News", says: "New contract in March" },
] as const;
const LOOK = 2.6;
/** The model being looked at. */
export const lookingAt = (t: number) => Math.floor(t / LOOK) % SOURCES.length;
/** Where a model stands: the middle of its floor. */
export const sourceAt = (k: number) => ({ x: ((k % 3) - 1) * 1.85, y: k < 3 ? 0.35 : -1.75, z: 0 });

const SALES = [0.42, 0.52, 0.6, 0.78, 0.95];
const PROFIT = [0.14, 0.2, 0.19, 0.3, 0.4];
const CASH = [0.3, 0.42, 0.36, -0.2, 0.28, 0.46, 0.5, -0.28, 0.38, 0.55];
const PEERS = [0.95, 0.8, 0.66, 0.5, 0.36, 0.28];

function numbers(i: number, t: number, b: Block) {
  const k = i % 6;
  const n = Math.floor(i / 6); // 0 to 149
  const at = sourceAt(k);
  const on = lookingAt(t) === k;
  const into = t % LOOK;
  const lift = on ? smooth(into * 2) * smooth((LOOK - into) * 2) : 0;
  const grown = smooth(t * 1.1 - k * 0.22);
  const bar = (x: number, tall: number, part: number, parts: number, wide: number) => {
    const h = tall * 1.15 * grown * (0.92 + 0.08 * lift);
    b.x = at.x + x; b.y = at.y + (h * (part + 0.5)) / parts; b.z = at.z;
    b.sx = wide; b.sy = Math.abs(h / parts) * 0.84; b.sz = 0.2;
  };
  if (k === 0) {
    const year = Math.floor(n / 30);
    const own = n % 30 < 15;
    bar((year - 2) * 0.27 + (own ? -0.055 : 0.055), own ? SALES[year] : PROFIT[year], n % 15, 15, 0.1);
    b.from = own ? 0 : COLOUR.gain;
  } else if (k === 1) {
    const right = n >= 75;
    const row = Math.floor((n % 75) / 5);
    bar((right ? 0.32 : -0.32) + ((n % 5) - 2) * 0.095, 0.9, row, 15, 0.088);
    b.from = right ? (row < 5 ? COLOUR.against : COLOUR.gain) : row < 7 ? 0 : row < 11 ? 1 : 2;
  } else if (k === 2) {
    const quarter = Math.floor(n / 15);
    bar((quarter - 4.5) * 0.135, CASH[quarter] * 0.9, n % 15, 15, 0.105);
    b.y += 0.4;
    b.from = CASH[quarter] > 0 ? COLOUR.gain : COLOUR.loss;
  } else if (k === 3) {
    const peer = Math.floor(n / 25);
    bar((peer - 2.5) * 0.225, PEERS[peer], n % 25, 25, 0.17);
    b.from = peer === 2 ? 0 : COLOUR.quiet;
  } else if (k === 4) {
    const [col, row] = [n % 15, Math.floor(n / 15)];
    const h = 0.42 + 0.2 * Math.sin(col * 0.55 - t * 1.3) + 0.13 * Math.sin(row * 0.8 + t * 0.9);
    b.x = at.x + (col - 7) * 0.092; b.y = at.y + h * grown; b.z = at.z + (row - 4.5) * 0.092;
    b.sx = b.sz = 0.075; b.sy = 0.05;
    b.from = 3;
  } else {
    // Headlines going up, the newest in colour.
    const [word, line] = [n % 15, Math.floor(n / 15)];
    const y = ((line + t * 0.55) % 10) / 10;
    const age = Math.floor((line + t * 0.55) / 10) * 10 + line;
    const there = word < 7 + Math.floor(chance(age + 3) * 8);
    b.x = at.x + (word - 7) * 0.092; b.y = at.y + y * 1.15; b.z = at.z;
    const seen = there ? grown * smooth(y * 7) * smooth((1 - y) * 7) : 0;
    b.sx = 0.084 * seen; b.sy = 0.05 * seen; b.sz = 0.03 * seen;
    b.from = y < 0.32 ? 2 : COLOUR.ink;
  }
  b.y += lift * 0.1; b.z += lift * 0.45;
  b.to = COLOUR.quiet; b.mix = on || t < LOOK ? 0 : 0.45;
}

// Scene 3: the orchestrator above, its analysts below, and the work going between them.
export const ORCHESTRATOR = { x: 0, y: 1.55, z: 0 };
export const analystAt = (a: number) => ({ x: (a - 2) * 1.2, y: -0.35 - (2 - Math.abs(a - 2)) * 0.16, z: (2 - Math.abs(a - 2)) * 0.3 });
/** Tasks go out, the analysts look things up, and findings come back. Seconds of each round. */
export const ROUND = { tasks: 3, work: 7.5, back: 11, all: 12.5 };

function team(i: number, t: number, b: Block) {
  const a = i % 5;
  const n = Math.floor(i / 5); // 0 to 179
  const at = analystAt(a);
  const now = t % ROUND.all;
  const during = (from: number, to: number) => smooth((now - from) * 2) * smooth((to - now) * 2);
  const r = chance(i + 13);
  let seen: number;
  if (n < 90) {
    // Up from the sources to the analyst: what its tools bring in.
    const u = (r + t * 0.3) % 1;
    b.x = at.x + (chance(i) - 0.5) * 0.62 * (1 - u * 0.75);
    b.y = -2.35 + u * (at.y + 1.85); b.z = at.z + (chance(i + 1) - 0.5) * 0.4 * (1 - u);
    seen = during(ROUND.tasks - 0.4, ROUND.work + 0.6) * smooth(u * 6) * smooth((1 - u) * 6);
  } else {
    // Between the orchestrator and the analyst: the task down, the findings up.
    const down = now < ROUND.tasks + 0.6;
    const u = (r * (down ? 0.35 : 1) + (down ? now * 0.34 : t * 0.34)) % 1;
    const along = down ? 1 - u : u;
    const [x, y, z] = [at.x, at.y + 0.42, at.z];
    b.x = x + (ORCHESTRATOR.x - x) * along + (chance(i) - 0.5) * 0.1;
    b.y = y + (ORCHESTRATOR.y - 0.42 - y) * along + (chance(i + 1) - 0.5) * 0.1;
    b.z = z + (ORCHESTRATOR.z - z) * along;
    seen = (down ? during(0.3, ROUND.tasks + 0.5) : during(ROUND.work - 0.3, ROUND.back + 0.6)) * smooth(u * 7) * smooth((1 - u) * 7);
    if (down && n > 125) seen = 0;
  }
  b.sx = b.sy = b.sz = (0.045 + chance(n) * 0.035) * seen;
  b.from = b.to = a; b.mix = 0;
}

// Scene 4: a round table. Each speaker sends a wave across it.
/** Who sits where: the five analysts, the orchestrator, the challenger. */
export const SEATS = [
  { x: -1.75, y: -0.1, z: -1.05 }, { x: -2.2, y: -0.1, z: 0.35 }, { x: -1.15, y: -0.1, z: 1.55 },
  { x: 1.75, y: -0.1, z: -1.05 }, { x: 2.2, y: -0.1, z: 0.35 }, { x: 0, y: 0.1, z: -1.75 }, { x: 1.0, y: -0.1, z: 1.6 },
];
export const CHALLENGER = 6;
export const TALK: { who: number; says: string }[] = [
  { who: 0, says: "Profit rose 18% last year." },
  { who: CHALLENGER, says: "But cash fell in two quarters. Is that profit real?" },
  { who: 0, says: "Customers paid late. The money came in April." },
  { who: 1, says: "Orders cover two years of sales." },
  { who: CHALLENGER, says: "Half of them are from one customer." },
  { who: 3, says: "High interest rates could slow new orders too." },
  { who: 2, says: "A second big customer signed in March." },
  { who: 4, says: "Investors worry about that customer as well." },
  { who: 5, says: "Then both sides go in the report." },
];
export const SAY = 3;
export const speaking = (t: number) => Math.floor(t / SAY) % TALK.length;

function argue(i: number, t: number, b: Block) {
  const far = 1.5 * Math.sqrt((i + 0.5) / FACTS);
  const angle = i * 2.39996;
  b.x = Math.cos(angle) * far; b.z = Math.sin(angle) * far;
  const { who } = TALK[speaking(t)];
  const into = t % SAY;
  const d = Math.hypot(b.x - SEATS[who].x, b.z - SEATS[who].z);
  const reach = smooth((into * 2.6 - d) * 2 + 1) * smooth((SAY - into) * 2.5);
  b.y = -0.85 + 0.13 * Math.sin(d * 5 - into * 7) * reach * Math.exp(-into * 0.5);
  b.sx = b.sz = 0.078; b.sy = 0.07;
  b.from = COLOUR.quiet; b.to = who < 5 ? who : who === CHALLENGER ? COLOUR.against : COLOUR.ink;
  b.mix = reach * Math.exp(-d * 0.42) * 0.95;
}

// Scene 5: one claim at a time is looked for on its page.
const ROWS = 25;
const WORDS = 36;
export const SHEET = { x: 0.75, y: 0, width: 2.5, height: 3.1 };
export const CLAIMS: { says: string; page: number; row: number | null; finds: string }[] = [
  { says: "Profit rose 18% last year", page: 84, row: 9, finds: "Profit after tax: ₹59 Cr, was ₹50 Cr" },
  { says: "Best margins in the industry", page: 31, row: null, finds: "The page does not say this" },
  { says: "Orders cover two years of sales", page: 12, row: 14, finds: "Order book: ₹1,180 Cr. Sales: ₹590 Cr" },
];
/** Seconds for one claim, and when the reading starts and ends. */
export const CLAIM = { all: 6.5, read: 1.1, done: 3.4 };
export const checking = (t: number) => Math.floor(t / CLAIM.all) % CLAIMS.length;
export const rowY = (row: number) => SHEET.y + ((ROWS - 1) / 2 - row) * 0.112;

function check(i: number, t: number, b: Block) {
  const row = Math.floor(i / WORDS);
  const word = i % WORDS;
  const now = checking(t);
  const claim = CLAIMS[now];
  const into = t % CLAIM.all;
  const words = row === claim.row ? WORDS : row % 6 === 5 ? 0 : 20 + Math.floor(chance(now * 60 + row) * 16);
  const turn = smooth(into * 3 - row * 0.03) * smooth((CLAIM.all - into) * 3);
  const there = word < words ? turn : 0;
  b.x = SHEET.x + (word - (WORDS - 1) / 2) * 0.062; b.y = rowY(row); b.z = 0.03;
  b.sx = 0.064 * there; b.sy = (row === 0 ? 0.075 : 0.034) * there; b.sz = 0.012 * there;
  b.from = COLOUR.ink; b.to = 0;
  // The reading goes down the page, and stops where the claim is found.
  const stop = claim.row ?? ROWS;
  const head = Math.min(stop, ((into - CLAIM.read) / (CLAIM.done - CLAIM.read)) * stop);
  b.mix = into > CLAIM.read && row <= head ? smooth(1 - (head - row) / 4) * smooth((CLAIM.done + 0.6 - into) * 3) : 0;
  if (row === claim.row && into > CLAIM.done) {
    b.to = COLOUR.gain; b.mix = 1;
    b.z += 0.12 * smooth((into - CLAIM.done) * 3); b.sy *= 1.7;
  }
}

// Scene 6: a hundred marks, nine blocks each.
export const markOf = (i: number) => Math.floor(i / 9);

function score(i: number, t: number, b: Block) {
  const mark = markOf(i);
  const n = i % 9;
  const angle = Math.PI / 2 - ((mark + 0.5) / 100) * Math.PI * 2;
  const lit = mark < EXAMPLE_SCORE;
  const wave = lit ? 0.05 * Math.sin(t * 1.4 - mark * 0.16) : 0;
  const far = 1.75 + (n % 3) * 0.13 + wave;
  b.x = Math.cos(angle) * far; b.y = Math.sin(angle) * far; b.z = (Math.floor(n / 3) - 1) * 0.13;
  b.sx = b.sy = b.sz = lit ? 0.082 : 0.045;
  b.from = lit ? COLOUR.gain : COLOUR.quiet; b.to = 0; b.mix = lit ? 0.75 * (1 - mark / EXAMPLE_SCORE) : 0;
}

const PLACE = [price, numbers, team, argue, check, score];

/** Puts block `i` where it stands in a scene, `t` seconds in. Writes into `b`, so that a frame makes no garbage. */
export function place(scene: number, i: number, t: number, b: Block): Block {
  PLACE[scene](i, t, b);
  return b;
}

/** Where the page is between two scenes. Each scene holds for a while, and then the blocks move on. */
export function between(progress: number): { scene: number; t: number } {
  const p = Math.max(0, Math.min(SCENES.length - 1, progress));
  const scene = Math.min(SCENES.length - 2, Math.floor(p));
  return { scene, t: Math.max(0, Math.min(1, (p - scene - 0.22) / 0.56)) };
}
