"use client";

import type { PointerEvent, ReactNode } from "react";
import { useMotionAllowed } from "@/components/sentiment/use-motion";
import { tiltFor } from "@/lib/visual/tilt";
import { cn } from "@/lib/utils";

/** A card that leans towards the mouse. Still on touch screens and with reduced motion. */
export function TiltCard({ children, className, max = 6 }: { children: ReactNode; className?: string; max?: number }) {
  const motion = useMotionAllowed();

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!motion || event.pointerType !== "mouse") return;
    const card = event.currentTarget;
    const box = card.getBoundingClientRect();
    const t = tiltFor(event.clientX - box.left, event.clientY - box.top, box.width, box.height, max);
    card.style.setProperty("--rx", `${t.rx}deg`);
    card.style.setProperty("--ry", `${t.ry}deg`);
    card.style.setProperty("--gx", `${t.gx}%`);
    card.style.setProperty("--gy", `${t.gy}%`);
  }

  function leave(event: PointerEvent<HTMLDivElement>) {
    for (const name of ["--rx", "--ry", "--gx", "--gy"]) event.currentTarget.style.removeProperty(name);
  }

  return (
    <div className={cn("tilt", className)} onPointerMove={move} onPointerLeave={leave}>
      {children}
    </div>
  );
}
