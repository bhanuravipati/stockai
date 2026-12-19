"use client";

import { useRef, useState } from "react";
import useSWR from "swr";
import { FileTextIcon, UploadIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";

interface Docs {
  canUpload: boolean;
  files: { name: string; size: number; addedAt: string }[];
}

const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** PDFs for the next run: annual reports, investor presentations, call transcripts. Nothing is sent anywhere but this machine. */
export function DocumentsPanel({ symbol }: { symbol: string }) {
  const url = `/api/companies/${encodeURIComponent(symbol)}/research/documents`;
  const docs = useSWR<Docs>(url, fetcher);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function send(init: RequestInit, target = url) {
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(target, init);
      const body = await response.json().catch(() => null);
      if (!response.ok) setProblem(body?.error ?? "That did not work.");
      else await docs.mutate(body, { revalidate: false });
    } catch {
      setProblem("Could not reach the server.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  const upload = (files: FileList | null) => {
    if (!files?.length) return;
    const form = new FormData();
    [...files].forEach((f) => form.append("files", f));
    void send({ method: "POST", body: form });
  };

  if (docs.error) return <p className="text-sm text-red-500">{extractErrorMessage(docs.error, "Could not load documents")}</p>;
  if (!docs.data?.canUpload) return null;

  return (
    <section className="space-y-4 rounded-2xl border border-r-line bg-r-raised p-5 print:hidden" aria-label="Documents for the research">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-r-ink">Documents for {decodeURIComponent(symbol)} <span className="font-sans text-xs font-normal text-r-soft">optional</span></h2>
          <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-r-soft">
            Add this company&apos;s annual report, investor presentation or earnings-call transcript as PDFs. The research reads them along with Yahoo
            Finance. Only add documents about this company.
          </p>
        </div>
        <Button size="lg" variant="outline" className="h-9 gap-2 rounded-full border-r-line px-4" disabled={busy} onClick={() => input.current?.click()}>
          <UploadIcon className="size-4" aria-hidden /> {busy ? "Working…" : "Add PDFs"}
        </Button>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="sr-only"
          aria-label="Choose PDF documents"
          onChange={(e) => upload(e.target.files)}
        />
      </div>
      {problem && <p className="text-sm text-red-500">{problem}</p>}
      {docs.data.files.length > 0 ? (
        <ul className="divide-y divide-r-line rounded-xl border border-r-line bg-r-surface text-sm">
          {docs.data.files.map((file) => (
            <li key={file.name} className="flex items-center gap-2 px-3 py-2">
              <FileTextIcon className="size-4 shrink-0 text-r-accent" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="font-mono text-xs text-r-soft tabular-nums">{megabytes(file.size)}</span>
              <button
                type="button"
                disabled={busy}
                aria-label={`Remove ${file.name}`}
                className="rounded-full p-1 text-r-soft hover:bg-r-line hover:text-r-ink"
                onClick={() => send({ method: "DELETE" }, `${url}?name=${encodeURIComponent(file.name)}`)}
              >
                <XIcon className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-r-line px-4 py-5 text-center text-sm text-r-soft">No documents added. Without them the research uses Yahoo Finance data only.</p>
      )}
    </section>
  );
}
