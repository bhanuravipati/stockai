"use client";

import { useEffect, useRef } from "react";
import { useMotionAllowed } from "@/components/sentiment/use-motion";
import { makePoints, project } from "@/lib/visual/nebula";
import { cn } from "@/lib/utils";

const LINK = 0.42;
const SPIN = 0.00006;

/** A slowly turning 3D field of points and links. Decoration only: it shows no market data. */
export function NebulaCanvas({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const motion = useMotionAllowed();

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const points = makePoints(window.innerWidth < 640 ? 60 : 140, 11);
    const links: [number, number][] = [];
    points.forEach((a, i) =>
      points.slice(i + 1).forEach((b, j) => {
        if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < LINK) links.push([i, i + 1 + j]);
      })
    );

    const style = getComputedStyle(canvas);
    const colours = ["--chart-1", "--chart-5", "--chart-2"].map((name) => style.getPropertyValue(name).trim());

    let width = 0;
    let height = 0;
    let frame = 0;
    let onScreen = true;
    const cursor = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };

    function draw(time: number) {
      if (!context || width === 0 || height === 0) return;
      eased.x += (cursor.x - eased.x) * 0.04;
      eased.y += (cursor.y - eased.y) * 0.04;
      const shown = points.map((p) => project(p, time * SPIN + eased.x * 0.5, -0.25 + eased.y * 0.3, width, height));

      context.clearRect(0, 0, width, height);
      context.lineWidth = 1;
      context.strokeStyle = colours[0];
      for (const [a, b] of links) {
        context.globalAlpha = 0.04 + 0.22 * ((shown[a].depth + shown[b].depth) / 2) ** 2;
        context.beginPath();
        context.moveTo(shown[a].x, shown[a].y);
        context.lineTo(shown[b].x, shown[b].y);
        context.stroke();
      }
      shown.forEach((p, i) => {
        context.fillStyle = colours[i % colours.length];
        context.globalAlpha = 0.2 + 0.7 * p.depth;
        context.beginPath();
        context.arc(p.x, p.y, 0.8 + 2.4 * p.depth * p.depth, 0, Math.PI * 2);
        context.fill();
      });
      context.globalAlpha = 1;
    }

    function loop(time: number) {
      draw(time);
      frame = requestAnimationFrame(loop);
    }

    // Runs the loop only while it can be seen; with reduced motion it draws one still frame.
    function run() {
      cancelAnimationFrame(frame);
      if (!motion) draw(0);
      else if (onScreen && !document.hidden) frame = requestAnimationFrame(loop);
    }

    const resize = new ResizeObserver(() => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw(motion ? performance.now() : 0);
    });
    resize.observe(canvas);

    const visible = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      run();
    });
    visible.observe(canvas);

    // The colours are theme variables, so read them again when the theme class changes.
    const theme = new MutationObserver(() => {
      ["--chart-1", "--chart-5", "--chart-2"].forEach((name, i) => (colours[i] = style.getPropertyValue(name).trim()));
      if (!motion) draw(0);
    });
    theme.observe(document.documentElement, { attributeFilter: ["class"] });

    function point(event: globalThis.PointerEvent) {
      if (event.pointerType !== "mouse") return;
      cursor.x = event.clientX / window.innerWidth - 0.5;
      cursor.y = event.clientY / window.innerHeight - 0.5;
    }

    if (motion) window.addEventListener("pointermove", point);
    document.addEventListener("visibilitychange", run);
    run();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      visible.disconnect();
      theme.disconnect();
      window.removeEventListener("pointermove", point);
      document.removeEventListener("visibilitychange", run);
    };
  }, [motion]);

  return <canvas ref={ref} aria-hidden className={cn("pointer-events-none block h-full w-full", className)} />;
}
