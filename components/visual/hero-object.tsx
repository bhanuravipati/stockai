"use client";

import dynamic from "next/dynamic";

// Loaded after the page, in its own chunk, so three.js never delays the text or search.
const CrystalScene = dynamic(() => import("./crystal-scene"), { ssr: false });

export function HeroObject() {
  return <CrystalScene />;
}
