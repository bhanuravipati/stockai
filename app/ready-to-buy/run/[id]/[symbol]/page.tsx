import { ResearchView } from "./research-view";

export default async function CompanyResearchPage({
  params,
}: {
  params: Promise<{ id: string; symbol: string }>;
}) {
  const { id, symbol } = await params;
  return <ResearchView runId={id} symbol={symbol} />;
}
