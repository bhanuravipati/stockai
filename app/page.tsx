import { HeroSearch } from "@/components/search/hero-search";
import { Sparkles } from "lucide-react";
import { NebulaCanvas } from "@/components/visual/nebula-canvas";

export default function HomePage() {
  return (
    <div className="relative isolate overflow-clip">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,color-mix(in_oklab,var(--primary)_18%,transparent),transparent)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[640px] mask-[linear-gradient(to_bottom,black_60%,transparent)]"
      >
        <NebulaCanvas />
      </div>
      <section className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 pt-20 pb-14 text-center md:px-6 md:pt-28">
        <div className="inline-flex items-center gap-1.5 rounded-full glass depth border border-border px-3 py-1 text-xs font-medium text-muted-foreground">
          <Sparkles className="size-3.5 text-primary" />
          AI-powered SWOT &amp; financial insights
        </div>
        <h1 className="text-balance text-4xl font-semibold tracking-tight drop-shadow-[0_2px_18px_var(--background)] md:text-6xl">
          Research NSE &amp; BSE companies in seconds
        </h1>
        <p className="text-balance text-muted-foreground md:text-lg">
          Search any listed company for SWOT analysis, financial statements, peer
          comparison, ratios, and the latest news — all in one dashboard.
        </p>
        <div className="mt-2 w-full max-w-xl">
          <HeroSearch />
        </div>
      </section>
    </div>
  );
}
