import type { Metadata } from "next";
import { ControlPage, Panel } from "@/components/accounts/control";
import { LimitsForm } from "@/components/accounts/manage";
import { UsageBar } from "@/components/accounts/usage-bar";
import { controlRoom } from "@/lib/accounts/dashboard";
import { readLimits } from "@/lib/accounts/usage";
import { requireSuper } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Limits — Control room" };

export default async function LimitsPage() {
  const viewer = await requireSuper();
  const [limits, { used }] = await Promise.all([readLimits(prisma), controlRoom(prisma, viewer)]);
  return (
    <ControlPage title="Limits" about="How many companies may be researched by AI in a month. It starts again on the 1st.">
      <Panel title="Everyone together">
        <p className="mb-2 font-mono text-sm tabular-nums">{used} of {limits.total} used</p>
        <UsageBar used={used} limit={limits.total} label="Used by everyone together" />
      </Panel>
      <Panel title="Monthly limits"><LimitsForm limits={limits} /></Panel>
      <p className="max-w-prose text-sm text-muted-foreground">
        Each company counts as one in Sentiment, Research, Portfolio check and Ready to Buy. A run that fails, or uses saved research again, does not count. Questions to documents are not counted yet. To give one organization its own limit, open its page.
      </p>
    </ControlPage>
  );
}
