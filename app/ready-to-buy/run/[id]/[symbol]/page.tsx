import { Suspense } from "react";
import { ResearchView } from "./research-view";

export default async function CompanyResearchPage({
  params,
}: {
  params: Promise<{ id: string; symbol: string }>;
}) {
  const { id, symbol } = await params;
  // The holding time and risk are read from the link, which needs a Suspense boundary.
  return (
    <Suspense>
      <ResearchView runId={id} symbol={symbol} />
    </Suspense>
  );
}
