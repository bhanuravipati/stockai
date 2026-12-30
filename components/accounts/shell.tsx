import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

/** The home page's glow and grid. Its parent needs `relative isolate`. */
export function Backdrop() {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_50%_55%_at_75%_25%,color-mix(in_oklab,var(--chart-5)_24%,transparent),transparent),radial-gradient(ellipse_45%_45%_at_10%_0%,color-mix(in_oklab,var(--chart-1)_20%,transparent),transparent)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] mask-[radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent)] bg-size-[56px_56px]"
      />
    </>
  );
}

/** One card on the home page's backdrop, with a line about the product beside it on wide screens. */
export function CardPage({ title, about, children, foot }: { title: string; about?: ReactNode; children?: ReactNode; foot?: ReactNode }) {
  return (
    <div className="relative isolate flex min-h-[calc(100svh-4rem)] justify-center overflow-clip px-4 py-8 sm:items-center sm:py-12 md:px-6">
      <Backdrop />
      <div className="grid w-full max-w-md items-center gap-16 lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_28rem]">
        <div className="hidden flex-col gap-5 lg:flex">
          <p className="max-w-xl bg-linear-to-br from-foreground via-foreground to-chart-5 bg-clip-text pb-1 text-5xl font-semibold tracking-tight text-balance text-transparent">
            Know the company before you buy the share
          </p>
          <p className="max-w-md text-lg text-pretty text-muted-foreground">
            Financials, SWOT, peers, ratios and cited research reports on NSE and BSE companies.
          </p>
        </div>
        {/* The card draws its edge with a ring, so `depth` is spelled out here as shadows that add to it. */}
        <Card className="glass w-full rounded-2xl bg-card/75 shadow-(--lift) inset-shadow-[0_1px_0_var(--edge)] [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
          <CardHeader className="gap-1.5">
            <CardTitle>
              <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
            </CardTitle>
            {about && <CardDescription className="text-pretty wrap-anywhere">{about}</CardDescription>}
          </CardHeader>
          {children && <CardContent className="flex flex-col gap-5">{children}</CardContent>}
          {foot && (
            <CardFooter className="flex-wrap justify-between gap-x-6 gap-y-2 py-4 text-sm text-muted-foreground [&_a]:rounded-sm [&_a]:font-medium [&_a]:text-foreground [&_a]:underline [&_a]:decoration-foreground/30 [&_a]:underline-offset-4 [&_a]:outline-none [&_a:focus-visible]:ring-3 [&_a:focus-visible]:ring-ring/50 [&_a:hover]:decoration-foreground">
              {foot}
            </CardFooter>
          )}
        </Card>
      </div>
    </div>
  );
}

export function PanelPage({ title, about, children }: { title: string; about: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 md:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{about}</p>
      </div>
      {children}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
