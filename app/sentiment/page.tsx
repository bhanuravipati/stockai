import { Suspense } from "react";
import { SentimentView } from "@/components/sentiment/sentiment-view";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata = { title: "Sentiment" };

function Fallback() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 md:px-6">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-9 w-full max-w-sm" />
    </div>
  );
}

export default function SentimentToolPage() {
  return (
    <Suspense fallback={<Fallback />}>
      <SentimentView />
    </Suspense>
  );
}
