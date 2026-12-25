import { Suspense } from "react";
import { RunView } from "./run-view";

export default async function PickRunPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // The holding time and risk are read from the link, which needs a Suspense boundary.
  return (
    <Suspense>
      <RunView runId={id} />
    </Suspense>
  );
}
