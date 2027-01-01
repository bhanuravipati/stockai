import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AnalyseView } from "./analyse-view";

export const metadata = { title: "Analyse a screen" };

export default function AnalysePage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-8 md:px-6"><Skeleton className="h-96 w-full" /></div>}>
      <AnalyseView />
    </Suspense>
  );
}
