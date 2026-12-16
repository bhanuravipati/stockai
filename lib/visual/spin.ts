/** How the hero object turns. Speed is in radians per millisecond. */
export interface Spin {
  angle: number;
  speed: number;
}

export const IDLE_SPEED = 0.00025;

/** Moves on by dt milliseconds; a flick eases back to the idle speed. */
export function step({ angle, speed }: Spin, dt: number): Spin {
  const time = Math.min(dt, 100);
  const eased = IDLE_SPEED + (speed - IDLE_SPEED) * Math.exp(-time / 400);
  return { angle: angle + eased * time, speed: eased };
}
