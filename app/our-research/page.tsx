import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { QuestionBoard } from "@/components/our-research/question-board";
import { buttonVariants } from "@/components/ui/button";
import asked from "@/agents/picks/evals/pages.json";
import before from "@/agents/picks/evals/pages_before.json";
import after from "@/agents/picks/evals/pages_result.json";
import { FAILED, questionsFrom, READER, REPORTS, share } from "@/lib/our-research";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Research — Nebulion",
  description: "How often Nebulion's AI research is right, how we test it, and what it still gets wrong.",
};

const QUESTIONS = questionsFrom(asked, before, after);
const found = QUESTIONS.filter((q) => q.now).length;
const [today, larger] = REPORTS;
const ANSWERS = today.right + today.flawed + today.wrong + today.blank;

/** Three separate tests, each asking more than the one before. */
const STEPS = [
  { name: "Find the page", about: "The search puts the right line in front of the reader.", right: found, of: QUESTIONS.length, unit: "questions" },
  { name: "Read it", about: "The reader gives the right figure from it.", right: READER.right, of: READER.of, unit: "questions" },
  { name: "Judge the company", about: "The finished answer is true, current and leaves out nothing that matters.", right: today.right, of: ANSWERS, unit: "answers" },
];

const MARKS = [
  ["right", "Right", "bg-chart-1"],
  ["flawed", "True, but old or incomplete", "bg-chart-1/35"],
  ["wrong", "Wrong", "bg-loss"],
  ["blank", "No answer", "border-2 border-foreground/50"],
] as const;

function Part({ title, about, children }: { title: string; about: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-8 border-t py-14 md:py-20">
      <div className="space-y-3">
        <h2 className="max-w-2xl text-2xl font-semibold tracking-tight text-balance md:text-4xl">{title}</h2>
        <p className="max-w-prose text-pretty text-muted-foreground md:text-lg">{about}</p>
      </div>
      {children}
    </section>
  );
}

export default function OurResearchPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 md:px-6">
      <header className="grid items-end gap-10 py-14 md:py-20 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
        <div className="space-y-5">
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-6xl">We test our research, and show the misses</h1>
          <p className="max-w-prose text-pretty text-muted-foreground md:text-lg">
            AI agents read company reports for you. Here is how often they are right, on real NSE companies, and where they still go wrong.
          </p>
        </div>
        <ol className="space-y-6">
          {STEPS.map((s) => (
            <li key={s.name} className="space-y-2">
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-lg font-medium">{s.name}</span>
                <span className="text-3xl font-semibold tracking-tight tabular-nums">{share(s.right, s.of)}%</span>
              </div>
              <div aria-hidden className="h-3 rounded-sm bg-muted">
                <div className="h-full rounded-sm bg-chart-1" style={{ width: `${share(s.right, s.of)}%` }} />
              </div>
              <p className="text-sm text-muted-foreground">{s.about} {s.right} of {s.of} {s.unit}.</p>
            </li>
          ))}
          <li className="text-sm text-muted-foreground">Three separate tests with their own questions, each harder than the one before.</li>
        </ol>
      </header>

      <Part title="Can it find the page?" about={<>{QUESTIONS.length} everyday questions about {new Set(QUESTIONS.map((q) => q.company)).size} companies, each with the line that answers it. Pages were drawn at random. Pick a square to read its question.</>}>
        <QuestionBoard questions={QUESTIONS} />
        <p className="max-w-prose text-sm text-muted-foreground">
          We improved the search while looking at some of these companies. On the ones kept apart it finds {share(QUESTIONS.filter((q) => q.unseen && q.now).length, QUESTIONS.filter((q) => q.unseen).length)}%, which is the fairer figure.
        </p>
      </Part>

      <Part title="Is the finished answer right?" about={`We graded ${ANSWERS} answers on three companies against the pages they cite, for two teams of AI models. Each square is one answer.`}>
        <div className="grid gap-10 md:grid-cols-2">
          {REPORTS.map((r) => (
            <figure key={r.name} className="space-y-4">
              <figcaption>
                <span className="block text-lg font-medium">{r.name}</span>
                <span className="text-sm text-muted-foreground">{r.note}. About ${r.cost.toFixed(2)} in AI costs a report.</span>
              </figcaption>
              <p className="text-4xl font-semibold tracking-tight tabular-nums">{r.right} of {ANSWERS}<span className="ml-2 text-base font-normal tracking-normal text-muted-foreground">right</span></p>
              <div aria-hidden className="grid max-w-md grid-cols-[repeat(18,minmax(0,1fr))] gap-1">
                {MARKS.flatMap(([key, , look]) => Array.from({ length: r[key] }, (_, i) => <span key={`${key}${i}`} className={cn("aspect-square rounded-[3px]", look)} />))}
              </div>
              <ul className="space-y-1 text-sm">
                {MARKS.slice(1).map(([key, says, look]) => (
                  <li key={key} className="flex items-center gap-2">
                    <span aria-hidden className={cn("size-3 rounded-[2px]", look)} />
                    <span className="w-5 text-right font-medium tabular-nums">{r[key]}</span>
                    <span className="text-muted-foreground">{says}</span>
                  </li>
                ))}
              </ul>
            </figure>
          ))}
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">
          One run each, with one grader, so a few answers either way could be luck. The larger model did better on all three companies: {larger.right} right against {today.right}.
        </p>
      </Part>

      <Part title="Most failures had the page in hand" about={`In ${FAILED.hadThePage} of ${FAILED.all} failed answers we could compare, the team had already collected the evidence. It was not used well enough.`}>
        <dl className="grid gap-8 md:grid-cols-3">
          {[
            ["The main point is missed", "An answer on governance covered the auditor but not whether the owners had pledged shares. It is now told what each answer must hold."],
            ["A promise is hard to check", "Whether management did what it said needs last year's call as well as this year's. Without both, the answer is often blank."],
            ["The search meets new words", "A report can call the electricity bill “Power and fuel”. We teach it the headings that Indian accounts must print."],
          ].map(([name, about]) => (
            <div key={name} className="space-y-2">
              <dt className="text-lg font-medium text-balance">{name}</dt>
              <dd className="text-pretty text-muted-foreground">{about}</dd>
            </div>
          ))}
        </dl>
      </Part>

      <section className="space-y-5 border-t py-14 md:py-20">
        <h2 className="max-w-2xl text-2xl font-semibold tracking-tight text-balance md:text-4xl">Every claim comes with its page, so you can check us</h2>
        <Link href="/sign-up" className={buttonVariants({ className: "h-11 px-5" })}>Create your account</Link>
        <p className="max-w-prose text-sm text-muted-foreground">
          Claude, an AI model, wrote the test questions and graded the answers. Tests were run in December 2026. This is research, not investment advice.
        </p>
      </section>
    </div>
  );
}
