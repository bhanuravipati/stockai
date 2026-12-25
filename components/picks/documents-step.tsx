"use client";

import { useState } from "react";
import useSWR from "swr";
import {
  AlertTriangleIcon, CheckCircle2Icon, CircleDashedIcon, ExternalLinkIcon, FileSearchIcon, Loader2Icon, Trash2Icon, UploadIcon, XCircleIcon,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { documentSlots, documentsReady, missingKinds, type AddedFile, type DocumentSlot } from "@/lib/picks/document-slots";
import type { DocumentKind, DocumentsReport } from "@/lib/picks/documents-view";
import { fetcher } from "@/lib/swr-fetcher";
import { cn } from "@/lib/utils";

/** The server allows two searches at once. */
const SEARCHES_AT_ONCE = 2;
const API = "/api/picks/documents";
const uploadUrl = (params: Record<string, string>) => `${API}/upload?${new URLSearchParams(params)}`;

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

/** The documents of the chosen companies: what the person added, and what our search found. */
export function useDocuments(symbols: string[]) {
  const key = symbols.length ? ["pick-uploads", ...symbols] : null;
  const { data, error, mutate } = useSWR<Record<string, AddedFile[]>>(
    key,
    async () => Object.fromEntries(await Promise.all(symbols.map(async (s) => [s, ((await fetcher(uploadUrl({ symbol: s }))) as { files: AddedFile[] }).files]))),
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const files = data ?? {};
  const [reports, setReports] = useState<Record<string, DocumentsReport>>({});
  const [skipped, setSkipped] = useState(false);
  /** Messages by "SYMBOL" for a search and "SYMBOL:kind" for a file. */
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
      const body = await send<{ files: AddedFile[]; document?: { reason: string } }>(`${API}/upload`, { method: "POST", body: form }, "This file could not be added.");
      await setFiles(symbol, body.files);
      const note = body.document?.reason.split("Note: ")[1];
      if (note) setNotes((n) => ({ ...n, [`${symbol}:${kind}`]: note }));
    });

  const remove = (symbol: string, file: AddedFile) =>
    during(`${symbol}:${file.kind}`, async () => {
      const body = await send<{ files: AddedFile[] }>(uploadUrl({ symbol, kind: file.kind, name: file.name }), { method: "DELETE" }, "This file could not be removed.");
      await setFiles(symbol, body.files);
      setReports((r) => without(r, symbol)); // our search left this place to the file that is now gone
    });

  /** Looks for what is still missing, company by company. Added files are never searched for. */
  async function search() {
    setErrors({});
    const queue = symbols.filter((s) => missingKinds(files[s] ?? [], reports[s] ?? null).length > 0);
    await Promise.all(Array.from({ length: SEARCHES_AT_ONCE }, async () => {
      for (let symbol = queue.shift(); symbol; symbol = queue.shift()) {
        const current = symbol;
        await during(current, async () => {
          const report = await send<DocumentsReport>(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol: current }) }, "The search failed. Try again.");
          setReports((r) => ({ ...r, [current]: report }));
        });
      }
    }));
  }

  const missing = symbols.reduce((sum, s) => sum + missingKinds(files[s] ?? [], reports[s] ?? null).length, 0);
  const [searching, setSearching] = useState(false);
  return {
    files, reports, errors, notes, busy, missing, skipped, searching,
    loaded: !!data,
    loadError: error ? words(error) : null,
    working: searching || busy.length > 0,
    ready: !!data && documentsReady(symbols, files, reports, skipped),
    skip: () => setSkipped(true),
    add, remove,
    search: async () => {
      setSearching(true);
      try { await search(); } finally { setSearching(false); }
    },
  };
}
type Documents = ReturnType<typeof useDocuments>;

const STATE_WORDS: Record<DocumentSlot["state"], string> = {
  yours: "Added by you",
  found: "Found by our search",
  asked: "Not added yet",
  not_found: "We could not find this one",
};

function SlotRow({ symbol, slot, documents }: { symbol: string; slot: DocumentSlot; documents: Documents }) {
  const id = `${symbol}:${slot.kind}`;
  const checking = documents.busy.includes(id);
  const locked = checking || documents.searching;
  const have = slot.state === "yours" || slot.state === "found";
  return (
    <li className="space-y-1.5 py-2.5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          {have
            ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            : <CircleDashedIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium">{slot.label}{slot.optional && <span className="ml-1.5 text-xs font-normal text-muted-foreground">Optional</span>}</p>
            <p className="text-muted-foreground">{STATE_WORDS[slot.state]}{!have && ` · ${slot.hint}`}</p>
            {slot.files.map((file) => (
              <p key={file.name} className="flex flex-wrap items-center gap-x-2">
                <span className="break-all">{file.name}</span>
                <Button size="xs" variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={locked} onClick={() => documents.remove(symbol, file)} aria-label={`Remove ${file.name}`}>
                  <Trash2Icon aria-hidden="true" />Remove
                </Button>
              </p>
            ))}
            {slot.found.map((doc, i) => (
              <p key={i} className="break-words">
                {doc.url && /^https?:\/\//i.test(doc.url)
                  ? <a href={doc.url} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">{doc.title} <ExternalLinkIcon className="inline size-3 text-muted-foreground" aria-hidden="true" /></a>
                  : doc.title}
                {doc.period && <span className="text-muted-foreground"> · {doc.period}</span>}
              </p>
            ))}
          </div>
        </div>
        <label className={cn(buttonVariants({ variant: "outline", size: "xs" }), "shrink-0 cursor-pointer focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50", locked && "pointer-events-none opacity-60")}>
          <input
            type="file"
            accept={slot.kind === "shareholding" ? ".xlsx,.csv,.pdf" : "application/pdf,.pdf"}
            disabled={locked}
            className="sr-only"
            aria-label={`Add ${slot.label} of ${symbol}`}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = "";
              if (picked) void documents.add(symbol, slot.kind, picked);
            }}
          />
          {checking ? <><Loader2Icon className="animate-spin" aria-hidden="true" />Checking…</> : <><UploadIcon aria-hidden="true" />{slot.state === "yours" ? (slot.kind === "transcript" && slot.files.length < 2 ? "Add another" : "Replace") : slot.kind === "shareholding" ? "Add file" : "Add PDF"}</>}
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
  const report = documents.reports[symbol] ?? null;
  const slots = documentSlots(documents.files[symbol] ?? [], report);
  const needed = slots.filter((s) => !s.optional);
  const have = needed.filter((s) => s.state === "yours" || s.state === "found").length;
  const refused = (report?.documents ?? []).filter((d) => d.status !== "used");
  return (
    <article className="rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold">{name} <span className="font-mono text-xs font-normal text-muted-foreground">{symbol}</span></h4>
        <p className="text-xs text-muted-foreground tabular-nums">{have} of {needed.length}</p>
      </div>
      <ul className="divide-y">{slots.map((slot) => <SlotRow key={slot.kind} symbol={symbol} slot={slot} documents={documents} />)}</ul>
      {documents.busy.includes(symbol) && (
        <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2Icon className="size-3.5 animate-spin" aria-hidden="true" />Searching for what is missing. This can take a few minutes.
        </p>
      )}
      {documents.errors[symbol] && (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
          <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{documents.errors[symbol]}
        </p>
      )}
      {report && (refused.length > 0 || report.notes.length > 0) && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">What our search refused, and why</summary>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {refused.map((d, i) => <li key={i} className="break-words"><span className="text-foreground">{d.title}</span>: {d.reason}</li>)}
            {report.notes.map((note) => <li key={note} className="break-words">{note}</li>)}
          </ul>
        </details>
      )}
    </article>
  );
}

export function DocumentsStep({ companies, documents }: { companies: { symbol: string; name: string }[]; documents: Documents }) {
  const searched = Object.keys(documents.reports).length > 0;
  return (
    <section aria-labelledby="documents-heading" className="space-y-3">
      <div className="space-y-1">
        <h3 id="documents-heading" className="text-base font-semibold">Add the documents you have</h3>
        <p className="text-sm text-muted-foreground">
          Your own files are the most reliable. Add what you have, then let us find the rest.
        </p>
        <p className="text-xs text-muted-foreground">Files stay on this computer. When research runs, their text goes to the AI model.</p>
      </div>
      {documents.loadError && <p role="alert" className="text-sm text-destructive">Your saved files could not be read: {documents.loadError}</p>}
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {companies.map((c) => <CompanyDocuments key={c.symbol} {...c} documents={documents} />)}
      </div>
      {documents.loaded && (documents.missing === 0 ? (
        <p className="flex items-center gap-2 text-sm"><CheckCircle2Icon className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />Every document we need is here.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={documents.ready ? "outline" : "default"} onClick={documents.search} disabled={documents.working}>
            {documents.searching ? <Loader2Icon className="animate-spin" /> : <FileSearchIcon />}
            {searched ? "Search again" : `Find the ${documents.missing} missing ${documents.missing === 1 ? "document" : "documents"}`}
          </Button>
          {!documents.ready && <Button size="sm" variant="ghost" onClick={documents.skip} disabled={documents.working}>Go on without this step</Button>}
          <p className="text-xs text-muted-foreground">
            {searched ? `${documents.missing} still missing. Add them if you have them, or go on with weaker evidence.` : "Searches the web and downloads public PDFs. Free, but can take a few minutes for each company."}
          </p>
        </div>
      ))}
    </section>
  );
}
