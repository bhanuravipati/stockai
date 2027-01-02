"use client";

import { Suspense, use } from "react";
import { TechnicalView } from "@/components/technical/technical-view";

export default function TechnicalTab({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = use(params);
  return <Suspense><TechnicalView symbol={symbol} /></Suspense>;
}
