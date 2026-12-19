import { Suspense } from "react";
import { ResearchTool } from "@/components/research/research-tool";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata = { title: "Research" };

export default function ResearchToolPage() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto mt-8 h-24 w-full max-w-sm" />}>
      <ResearchTool />
    </Suspense>
  );
}
