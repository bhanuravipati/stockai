"use client";

import { use } from "react";
import { ResearchView } from "@/components/research/research-view";

export default function ResearchTab({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = use(params);
  return <ResearchView symbol={symbol} />;
}
