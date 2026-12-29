import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ReadyView } from "./ready-view";

function ReadyFallback() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-6">
      <Skeleton className="h-8 w-52" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-44 w-full" />
    </div>
  );
}

export default function ReadyToBuyPage() {
  return (
    <Suspense fallback={<ReadyFallback />}>
      <ReadyView />
    </Suspense>
  );
}
