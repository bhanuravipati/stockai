"use client";

import { useEffect, useState } from "react";
import { CheckIcon, CircleIcon, Loader2Icon, XIcon } from "lucide-react";
import { STEP_IDS, stepState, type StepId, type StepState } from "@/lib/sentiment/progress";
import { cn } from "@/lib/utils";

export const STEP_LABEL: Record<StepId, string> = {
  company: "Company",
  numbers: "Numbers",
  outlook: "Outlook",
  strengths: "Strengths",
  management: "Management",
  valuation: "Price",
  verdict: "Verdict",
};

const STATE = {
  waiting: { icon: CircleIcon, className: "text-muted-foreground", label: "waiting" },
  working: { icon: Loader2Icon, className: "animate-spin text-primary", label: "working" },
  done: { icon: CheckIcon, className: "text-primary", label: "done" },
  failed: { icon: XIcon, className: "text-red-500", label: "failed" },
} as const;

/** The six steps. With `linked`, each one jumps to its section of the walkthrough. */
/** The step whose section is nearest the top of the screen. */
function useStepInView(enabled: boolean): StepId | null {
  const [current, setCurrent] = useState<StepId | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const shown = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (shown[0]) setCurrent(shown[0].target.id.replace("step-", "") as StepId);
      },
      { rootMargin: "-80px 0px -55% 0px" }
    );
    STEP_IDS.forEach((id) => {
      const section = document.getElementById(`step-${id}`);
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, [enabled]);
  return current;
}

export function StepList({ steps, linked }: { steps: Record<StepId, StepState>; linked?: boolean }) {
  const inView = useStepInView(!!linked);
  return (
    <ol className="glass depth flex flex-wrap gap-x-4 gap-y-1 rounded-2xl border p-3 text-sm lg:flex-col">
      {STEP_IDS.map((id) => {
        const { icon: Icon, className, label } = STATE[stepState(steps, id)];
        const body = (
          <>
            <Icon className={cn("size-4 shrink-0", className)} aria-hidden />
            <span className={stepState(steps, id) === "waiting" ? "text-muted-foreground" : "font-medium"}>{STEP_LABEL[id]}</span>
            {!linked && <span className="text-xs text-muted-foreground">{label}</span>}
          </>
        );
        return (
          <li key={id}>
            {linked ? (
              <a
                href={`#step-${id}`}
                aria-current={inView === id ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:text-primary",
                  inView === id && "bg-chart-1/15 text-chart-1 shadow-[inset_2px_0_0_var(--chart-1)]"
                )}
              >
                {body}
              </a>
            ) : (
              <span className="flex items-center gap-2 px-2 py-1.5">{body}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
