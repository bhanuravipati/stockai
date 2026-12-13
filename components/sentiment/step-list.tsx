import { CheckIcon, CircleIcon, Loader2Icon, XIcon } from "lucide-react";
import { STEP_IDS, type StepId, type StepState } from "@/lib/sentiment/progress";
import { cn } from "@/lib/utils";

export const STEP_LABEL: Record<StepId, string> = {
  company: "Company",
  numbers: "Numbers",
  outlook: "Outlook",
  strengths: "Strengths",
  management: "Management",
  verdict: "Verdict",
};

const STATE = {
  waiting: { icon: CircleIcon, className: "text-muted-foreground", label: "waiting" },
  working: { icon: Loader2Icon, className: "animate-spin text-primary", label: "working" },
  done: { icon: CheckIcon, className: "text-primary", label: "done" },
  failed: { icon: XIcon, className: "text-red-500", label: "failed" },
} as const;

/** The six steps. With `linked`, each one jumps to its section of the walkthrough. */
export function StepList({ steps, linked }: { steps: Record<StepId, StepState>; linked?: boolean }) {
  return (
    <ol className="flex flex-wrap gap-x-4 gap-y-2 rounded-lg border bg-card p-4 text-sm lg:flex-col">
      {STEP_IDS.map((id) => {
        const { icon: Icon, className, label } = STATE[steps[id]];
        const body = (
          <>
            <Icon className={cn("size-4 shrink-0", className)} aria-hidden />
            <span className={steps[id] === "waiting" ? "text-muted-foreground" : "font-medium"}>{STEP_LABEL[id]}</span>
            {!linked && <span className="text-xs text-muted-foreground">{label}</span>}
          </>
        );
        return (
          <li key={id}>
            {linked ? (
              <a href={`#step-${id}`} className="flex items-center gap-2 hover:text-primary">
                {body}
              </a>
            ) : (
              <span className="flex items-center gap-2">{body}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
