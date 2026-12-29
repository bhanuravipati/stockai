import { Sparkles } from "lucide-react";
import { HeroSearch } from "@/components/search/hero-search";
import { HeroObject } from "@/components/visual/hero-object";

export default function HomePage() {
  return (
    <div className="relative isolate min-h-[calc(100svh-4rem)] overflow-clip">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_50%_55%_at_75%_25%,color-mix(in_oklab,var(--chart-5)_24%,transparent),transparent),radial-gradient(ellipse_45%_45%_at_10%_0%,color-mix(in_oklab,var(--chart-1)_20%,transparent),transparent)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] mask-[radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent)] bg-size-[56px_56px]"
      />

      {/* Centred with padding, not alignment, so the search bar stays put when its results open. */}
      <section className="mx-auto grid max-w-7xl gap-6 px-4 pt-6 pb-16 md:px-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-start lg:pt-[max(1.5rem,calc((100svh-38rem)/2))]">
        <div className="order-last flex flex-col items-center gap-6 text-center lg:order-first lg:items-start lg:pt-14 lg:text-left">
          <div className="glass depth inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground">
            <Sparkles className="size-3.5 text-chart-5" />
            AI-powered SWOT &amp; financial insights
          </div>
          <h1 className="bg-linear-to-br from-foreground via-foreground to-chart-5 bg-clip-text pb-1 text-4xl font-semibold tracking-tight text-balance text-transparent md:text-6xl">
            Research NSE &amp; BSE companies in seconds
          </h1>
          <p className="max-w-xl text-balance text-muted-foreground md:text-lg">
            Search any listed company for SWOT analysis, financial statements, peer comparison, ratios, and the latest
            news — all in one dashboard.
          </p>
          <div className="w-full max-w-xl">
            <HeroSearch />
          </div>
        </div>
        <div className="h-56 sm:h-96 lg:h-[34rem]">
          <HeroObject />
        </div>
      </section>
    </div>
  );
}
