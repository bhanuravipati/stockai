"use client";

import { useEffect, useState } from "react";
import { signed as withSign } from "@/lib/sentiment/view";
import { useMotionAllowed } from "./use-motion";

const DURATION = 700;

/** A number that counts up from zero once. Shows the final value at once when motion is unwanted. */
export function CountUp({ value, signed }: { value: number; signed?: boolean }) {
  const motion = useMotionAllowed();
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!motion) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, motion]);

  const display = motion ? shown : value;
  return <span className="tabular-nums">{signed ? withSign(display) : display}</span>;
}
