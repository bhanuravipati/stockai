import type { ReactNode } from "react";

/** The control room's page and panels: flat and dense, so it is never taken for the customers' side. */
export function ControlPage({ title, about, action, children }: { title: string; about?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight wrap-anywhere">{title}</h1>
          {about && <p className="text-sm text-muted-foreground">{about}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

export function Panel({ title, action, flush = false, children }: { title: string; action?: ReactNode; flush?: boolean; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-md border bg-card">
      <div className="flex min-h-10 items-center justify-between gap-3 border-b px-4 py-1.5">
        <h2 className="text-sm font-medium">{title}</h2>
        {action}
      </div>
      <div className={flush ? "" : "p-4"}>{children}</div>
    </section>
  );
}

/** Numbers in one strip. */
export function Figures({ items }: { items: { label: string; value: ReactNode; note?: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border lg:grid-cols-4">
      {items.map((f) => (
        <div key={f.label} className="bg-card px-4 py-3">
          <dt className="text-xs text-muted-foreground">{f.label}</dt>
          <dd className="mt-0.5 font-mono text-2xl tabular-nums">{f.value}</dd>
          {f.note && <dd className="mt-1 text-xs text-muted-foreground">{f.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export const plainLink = "rounded-sm font-medium underline decoration-foreground/30 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-3 focus-visible:ring-ring/50";
