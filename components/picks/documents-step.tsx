"use client";

import { useState } from "react";
import useSWR from "swr";
import {
  AlertTriangleIcon, CheckCircle2Icon, CircleDashedIcon, Loader2Icon, Trash2Icon, UploadIcon, XCircleIcon,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { documentSlots, withoutRequired, type AddedFile, type DocumentSlot } from "@/lib/picks/document-slots";
import type { DocumentKind } from "@/lib/picks/documents-view";
import { fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";

const API = "/api/picks/documents/upload";
const uploadUrl = (params: Record<string, string>) => `${API}?${new URLSearchParams(params)}`;

async function send<T>(url: string, init: RequestInit, fallback: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error("Could not reach the server. Try again.");
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (!res.ok || !body) throw new Error(typeof body?.error === "string" && body.error ? body.error : fallback);
  return body;
}
const words = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Try again.");
const without = <T,>(record: Record<string, T>, key: string) => Object.fromEntries(Object.entries(record).filter(([k]) => k !== key));

/** The files the person has added for the chosen companies. */
export function useDocuments(symbols: string[]) {
  const key = symbols.length ? ["pick-uploads", ...symbols] : null;
  const { data, error, mutate } = useSWR<Record<string, AddedFile[]>>(
    key,
    async () => Object.fromEntries(await Promise.all(symbols.map(async (s) => [s, ((await fetcher(uploadUrl({ symbol: s }))) as { files: AddedFile[] }).files]))),
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const files = data ?? {};
  /** Messages by "SYMBOL:kind". */
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** What to know about a file that was accepted, by the same keys. */
  const [notes, setNotes] = useState<Record<string, string>>({});
  /** The same keys, while something is under way. */
  const [busy, setBusy] = useState<string[]>([]);

  async function during(id: string, work: () => Promise<void>) {
    setBusy((b) => [...b, id]);
    setErrors((e) => without(e, id));
    setNotes((n) => without(n, id));
    try {
      await work();
    } catch (e) {
      setErrors((all) => ({ ...all, [id]: words(e) }));
    } finally {
      setBusy((b) => b.filter((x) => x !== id));
    }
  }
  const setFiles = (symbol: string, next: AddedFile[]) => mutate((all) => ({ ...all, [symbol]: next }), { revalidate: false });

  const add = (symbol: string, kind: DocumentKind, file: File) =>
    during(`${symbol}:${kind}`, async () => {
      const form = new FormData();
      form.set("symbol", symbol);
      form.set("kind", kind);
      form.set("file", file);
      const body = await send<{ files: AddedFile[]; document?: { reason: string } }>(API, { method: "POST", body: form }, "This file could not be added.");
      await setFiles(symbol, body.files);
      const note = body.document?.reason.split("Note: ")[1];
      if (note) setNotes((n) => ({ ...n, [`${symbol}:${kind}`]: note }));
    });

  const remove = (symbol: string, file: AddedFile) =>
    during(`${symbol}:${file.kind}`, async () => {
      const body = await send<{ files: AddedFile[] }>(uploadUrl({ symbol, kind: file.kind, name: file.name }), { method: "DELETE" }, "This file could not be removed.");
      await setFiles(symbol, body.files);
    });

  /** Companies still without an annual report; empty until the saved files are known. */
  const lacking = data ? withoutRequired(symbols, files) : [];
  return {
    files, errors, notes, busy, lacking, add, remove,
    loaded: !!data,
    loadError: error ? words(error) : null,
    working: busy.length > 0,
    ready: !!data && lacking.length === 0,
  };
}
type Documents = ReturnType<typeof useDocuments>;


function SlotRow({ symbol, slot, documents }: { symbol: string; slot: DocumentSlot; documents: Documents }) {
  const id = `${symbol}:${slot.kind}`;
  const checking = documents.busy.includes(id);
  const locked = checking || !documents.loaded;
  const count = slot.files.length;
  const have = count > 0;
  const action = !have ? (slot.kind === "shareholding" ? "Add file" : slot.kind === "results_file" ? "Add XML" : "Add PDF") : count < slot.limit ? "Add another" : slot.limit > 1 ? "Replace oldest" : "Replace";
  return (
    <li className="space-y-1.5 py-2.5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          {have
            ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            : <CircleDashedIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium">
              {slot.label}
              <span className={cn("ml-1.5 text-xs font-normal", slot.required && !have ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>{slot.required ? "Required" : "Optional"}</span>
            </p>
            <p className="text-muted-foreground">{have ? "Added by you" : slot.hint}</p>
            {slot.files.map((file) => (
              <p key={file.name} className="flex flex-wrap items-center gap-x-2">
                <span className="break-all">{file.name}</span>
                <Button size="xs" variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={locked} onClick={() => documents.remove(symbol, file)} aria-label={`Remove ${file.name}`}>
                  <Trash2Icon aria-hidden="true" />Remove
                </Button>
              </p>
            ))}
          </div>
        </div>
        <label className={cn(buttonVariants({ variant: slot.required && !have ? "default" : "outline", size: "xs" }), "shrink-0 cursor-pointer focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50", locked && "pointer-events-none opacity-60")}>
          <input
            type="file"
            accept={slot.kind === "shareholding" ? ".xlsx,.csv,.pdf" : slot.kind === "results_file" ? ".xml" : "application/pdf,.pdf"}
            disabled={locked}
            className="sr-only"
            aria-label={`${action}: ${slot.label} of ${symbol}`}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = "";
              if (picked) void documents.add(symbol, slot.kind, picked);
            }}
          />
          {checking ? <><Loader2Icon className="animate-spin" aria-hidden="true" />Checking…</> : <><UploadIcon aria-hidden="true" />{action}</>}
        </label>
      </div>
      {documents.notes[id] && (
        <p role="status" className="flex items-start gap-1.5 text-muted-foreground">
          <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span className="break-words">Please check: {documents.notes[id]}</span>
        </p>
      )}
      {documents.errors[id] && (
        <p role="alert" className="flex items-start gap-1.5 text-destructive">
          <XCircleIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="break-words">{documents.errors[id]}</span>
        </p>
      )}
    </li>
  );
}

function CompanyDocuments({ symbol, name, documents }: { symbol: string; name: string; documents: Documents }) {
  return (
    <article className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold">{name} <span className="font-mono text-xs font-normal text-muted-foreground">{symbol}</span></h4>
        {documents.loaded && <p className="text-xs text-muted-foreground">{documents.lacking.includes(symbol) ? "Needs its annual report" : "Ready"}</p>}
      </div>
      <ul className="divide-y">{documentSlots(documents.files[symbol] ?? []).map((slot) => <SlotRow key={slot.kind} symbol={symbol} slot={slot} documents={documents} />)}</ul>
    </article>
  );
}

export function DocumentsStep({ companies, documents }: { companies: { symbol: string; name: string }[]; documents: Documents }) {
  return (
    <section aria-labelledby="documents-heading" className="space-y-3">
      <div className="space-y-1">
        <h3 id="documents-heading" className="text-base font-semibold">Add each company&apos;s documents</h3>
        <p className="text-sm text-muted-foreground">
          The annual report is required. The rest is optional, but a call transcript and a presentation give better answers about growth and orders.
        </p>
        <p className="text-xs text-muted-foreground">Files stay on this computer. When research runs, their text goes to the AI model.</p>
      </div>
      {documents.loadError && <p role="alert" className="text-sm text-destructive">Your saved files could not be read: {documents.loadError}</p>}
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {companies.map((c) => <CompanyDocuments key={c.symbol} {...c} documents={documents} />)}
      </div>
    </section>
  );
}
