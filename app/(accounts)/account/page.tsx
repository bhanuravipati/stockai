import type { Metadata } from "next";
import { ConnectGoogle, Problem, SignOutButton } from "@/components/accounts/auth-forms";
import { Backdrop, PanelPage, Section } from "@/components/accounts/shell";
import { UsageBar } from "@/components/accounts/usage-bar";
import { googleReady } from "@/lib/accounts/auth-config";
import { googleProblem } from "@/lib/accounts/google";
import { roleName } from "@/lib/accounts/roles";
import { spaceOf } from "@/lib/accounts/space";
import { monthStart, usageOf } from "@/lib/accounts/usage";
import { requireViewer } from "@/lib/accounts/viewer";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Account — Nebulion" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const viewer = await requireViewer("/account");
  const problem = googleProblem((await searchParams).error);
  const google = googleReady() ? await prisma.account.count({ where: { userId: viewer.id, providerId: "google" } }) : null;
  const { owner } = spaceOf(viewer);
  const [{ used, limit }, mine] = await Promise.all([
    usageOf(prisma, owner),
    prisma.usage.count({ where: { owner, madeBy: viewer.id, createdAt: { gte: monthStart() } } }),
  ]);
  const team = viewer.member && !viewer.personal ? viewer.member.organizationName : null;
  const rows = [
    ["Name", viewer.name],
    ["Email", viewer.email],
    ["Role", roleName(viewer)],
    ...(viewer.member ? [["Organization", viewer.member.organizationName]] : []),
    ...(google ? [["Google", "Connected"]] : []),
  ];
  return (
    <div className="relative isolate min-h-[calc(100svh-4rem)] overflow-clip">
      <Backdrop />
      <PanelPage title="Account" about="Who you are signed in as.">
        <Section title="Your details">
          <dl className="mb-4 divide-y border-y text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="grid gap-x-4 gap-y-0.5 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
          {problem && (
            <div className="mb-4">
              <Problem>{problem}</Problem>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 [&>button]:h-10">
            {google === 0 && <ConnectGoogle />}
            <SignOutButton />
          </div>
        </Section>
        {limit !== null && (
          <Section title="AI research this month">
            <p className="mb-2 text-sm"><span className="font-medium tabular-nums">{used} of {limit}</span> <span className="text-muted-foreground">companies used{team && ` by ${team}, ${mine} by you`}</span></p>
            <UsageBar used={used} limit={limit} label="Used this month" />
            <p className="mt-3 text-xs text-muted-foreground">It starts again on the 1st. Runs that fail do not count.</p>
          </Section>
        )}
      </PanelPage>
    </div>
  );
}
