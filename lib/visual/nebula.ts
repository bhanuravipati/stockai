/** The geometry of the home page's particles. No DOM here, so it can be tested. */
export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Points spread through a unit sphere; the same seed gives the same points. */
export function makePoints(count: number, seed: number): Point3[] {
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return Array.from({ length: count }, () => {
    const z = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const radius = Math.cbrt(random()) * 0.999;
    const flat = Math.sqrt(1 - z * z) * radius;
    return { x: Math.cos(angle) * flat, y: Math.sin(angle) * flat, z: z * radius };
  });
}
