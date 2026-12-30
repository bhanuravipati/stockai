"use client";

import dynamic from "next/dynamic";

// Loaded after the page, in its own chunk, so three.js never delays the words or the search.
const StoryScene = dynamic(() => import("./story-scene"), { ssr: false });

/** Stays in place behind the chapters while they scroll over it. */
export const StoryStage = () => (
  <div className="pointer-events-none sticky top-16 -z-10 -mb-[calc(100svh-4rem)] h-[calc(100svh-4rem)]">
    <StoryScene chapters="[data-chapter]" />
  </div>
);
