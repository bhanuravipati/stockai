/** The geometry of the home page's point field. No DOM here, so it can be tested. */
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

const CAMERA = 2.6;

/** Turns a point around the vertical then the horizontal axis and puts it on screen. Positive z is nearer. */
export function project(p: Point3, angleY: number, angleX: number, width: number, height: number) {
  const x = p.x * Math.cos(angleY) + p.z * Math.sin(angleY);
  const turned = p.z * Math.cos(angleY) - p.x * Math.sin(angleY);
  const y = p.y * Math.cos(angleX) - turned * Math.sin(angleX);
  const z = turned * Math.cos(angleX) + p.y * Math.sin(angleX);
  const scale = CAMERA / (CAMERA - z);
  return {
    x: width / 2 + x * scale * width * 0.42,
    y: height / 2 + y * scale * height * 0.55,
    depth: Math.min(1, Math.max(0, (z + 1) / 2)),
  };
}
