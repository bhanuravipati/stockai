"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useMotionAllowed } from "@/components/sentiment/use-motion";

/**
 * Raises its content into view once. The content renders visible and is only hidden when it starts
 * below the screen. It fades and does not move the wrapper, so links into it land where they should.
 */
export function Reveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const motion = useMotionAllowed();

  useEffect(() => {
    const element = ref.current;
    if (!element || !motion || element.getBoundingClientRect().top < window.innerHeight) return;
    element.dataset.reveal = "waiting";
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        element.dataset.reveal = "shown";
        observer.disconnect();
      },
      { threshold: 0 }
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      delete element.dataset.reveal;
    };
  }, [motion]);

  return <div ref={ref}>{children}</div>;
}
