import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDownIcon, ArrowRightIcon } from "lucide-react";
import { StoryStage } from "@/components/home/story-stage";
import { buttonVariants } from "@/components/ui/button";
import { getViewer } from "@/lib/accounts/viewer";
import { ANALYSTS } from "@/lib/visual/facts";

/** The five analysts of a Ready to Buy run (agents/picks), in the colours the picture gives them. */
const JOBS: Record<(typeof ANALYSTS)[number], { asks: string; dot: string }> = {
  Business: { asks: "Is the profit real, and does management keep its word?", dot: "bg-chart-1" },
  Growth: { asks: "Where will new orders and sales come from?", dot: "bg-chart-5" },
  News: { asks: "What has happened lately: results, contracts, disputes?", dot: "bg-chart-3" },
  Economy: { asks: "How do policy, demand and competition reach this company?", dot: "bg-chart-2" },
  Crowd: { asks: "What do ordinary investors say, and what worries them?", dot: "bg-chart-7" },
};

/** The six models of the second scene, in its order. */
const READS = [
  ["Profit and loss", "What it sells, and what is left over"],
  ["Balance sheet", "What it owns, and what it owes"],
  ["Cash flow", "Whether the money really comes in"],
  ["Industry", "How it stands beside its rivals"],
  ["Economy", "Interest rates, prices and policy"],
  ["News", "Results, contracts and disputes"],
] as const;

/** A line that lights up while the picture shows it. */
const beat = "border-l-2 border-border pl-3 transition-colors duration-300 data-on:border-chart-1 data-on:text-foreground";

function Chapter({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} data-chapter className="mx-auto flex min-h-[130svh] max-w-7xl scroll-mt-0 items-end px-4 pb-[8svh] md:px-6 lg:items-center lg:pb-0">
      <div className="w-full space-y-4 rounded-2xl border bg-background/85 p-5 backdrop-blur-md sm:max-w-xl lg:max-w-md lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <h2 className="text-2xl font-semibold tracking-tight text-balance md:text-4xl">{title}</h2>
        <div className="space-y-4 text-pretty text-muted-foreground md:text-lg">{children}</div>
      </div>
    </section>
  );
}

const inline = "font-medium text-foreground underline underline-offset-4";

/** The landing page. Whoever is signed in goes on to the screener. */
export default async function HomePage() {
  if (await getViewer()) redirect("/screens");
  return (
    <div className="relative isolate overflow-clip">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-svh bg-[radial-gradient(ellipse_50%_55%_at_75%_25%,color-mix(in_oklab,var(--chart-5)_20%,transparent),transparent),radial-gradient(ellipse_45%_45%_at_10%_0%,color-mix(in_oklab,var(--chart-1)_16%,transparent),transparent)]"
      />
      <StoryStage />

      <section data-chapter className="relative z-10 mx-auto min-h-[calc(100svh-4rem)] max-w-7xl px-4 pt-[42svh] pb-10 md:px-6 lg:pt-[max(2rem,calc((100svh-34rem)/2))]">
        <div className="flex max-w-xl flex-col gap-5 lg:max-w-[34rem] lg:gap-6">
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-6xl">A research team for every NSE and BSE company</h1>
          <p className="text-pretty text-muted-foreground md:text-lg">
            Screen the whole market and open any company&apos;s figures. Or add an annual report, and AI agents read it, argue over it and check every claim.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/sign-up" className={buttonVariants({ className: "h-11 px-5" })}>Create your account</Link>
            <Link href="/our-research" className={buttonVariants({ variant: "outline", className: "h-11 px-5" })}>See how often it is right</Link>
          </div>
          <a href="#how" className="inline-flex w-fit items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
            See how a report is made <ArrowDownIcon aria-hidden className="size-4" />
          </a>
        </div>
      </section>

      <Chapter id="how" title="First, everything there is to know">
        <p>Follow one made-up company through a report. It starts with its figures, its industry and the world around it.</p>
        <ul className="grid grid-cols-2 gap-2.5 text-base lg:grid-cols-1">
          {READS.map(([name, about], i) => (
            <li key={name} data-beat={`1-${i}`} className={beat}>
              <span className="font-medium text-foreground">{name}</span>
              <span className="hidden lg:inline">. {about}</span>
            </li>
          ))}
        </ul>
        <p className="text-base">You add the annual report. Prices and past figures come in by themselves.</p>
      </Chapter>

      <Chapter title="An orchestrator shares out the work">
        <ol className="space-y-2.5 text-base">
          <li data-beat="2-0" className={beat}>It gives each of its five analysts their own questions.</li>
          <li data-beat="2-1" className={beat}>They work at the same time, using tools to open pages and search the web.</li>
          <li data-beat="2-2" className={beat}>Each one brings its findings back, with the source.</li>
        </ol>
        <ul className="hidden space-y-2.5 text-base lg:block">
          {ANALYSTS.map((name) => (
            <li key={name} className="flex gap-3">
              <span aria-hidden className={`mt-2 size-2.5 shrink-0 rounded-full ${JOBS[name].dot}`} />
              <span>
                <span className="font-medium text-foreground">{name}.</span> {JOBS[name].asks}
              </span>
            </li>
          ))}
        </ul>
      </Chapter>

      <Chapter title="Then a challenger argues back">
        <p>The findings go on the table, and another agent looks for the weak points: what could make this a poor purchase today?</p>
        <p>The objections that hold up go in your report, next to the strengths.</p>
      </Chapter>

      <Chapter title="Every claim is looked up">
        <p>A checker takes one claim at a time and opens the page it came from.</p>
        <p>If the page says so, the claim is kept. If it does not, the claim is taken out before you see it.</p>
      </Chapter>

      <Chapter title="Fixed rules give the score, not the AI">
        <p>The checked answers go through the same scoring rules for every company. You can open any point and see its source.</p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link href="/sign-up?next=/ready-to-buy" className={buttonVariants({ className: "h-11 gap-2 px-5" })}>
            Research a company <ArrowRightIcon aria-hidden />
          </Link>
        </div>
        <p className="text-sm md:text-sm">
          Smaller teams of agents work on sentiment, single-company reports and your portfolio. See <Link href="/our-research" className={inline}>how we test them</Link>. This is research, not investment advice.
        </p>
      </Chapter>
    </div>
  );
}
