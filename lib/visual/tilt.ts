/** How far a card leans for a cursor at (x, y) inside it, and where its highlight sits (percent). */
export function tiltFor(x: number, y: number, width: number, height: number, max: number) {
  const along = (value: number, size: number) => (size > 0 ? Math.min(1, Math.max(0, value / size)) : 0.5);
  const fx = along(x, width);
  const fy = along(y, height);
  // "+ 0" turns -0 into 0.
  return { rx: (0.5 - fy) * 2 * max + 0, ry: (fx - 0.5) * 2 * max + 0, gx: fx * 100, gy: fy * 100 };
}
