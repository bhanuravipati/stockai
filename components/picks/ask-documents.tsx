"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { FileTextIcon, Loader2Icon, SearchIcon, SendIcon, XIcon } from "lucide-react";
import { loadExchanges, saveExchanges } from "@/lib/picks/ask-store";
import {
  AskReply, history, markQuote, MAX_QUESTION, sourceLabel,
  type AskAccess, type AskPart, type AskQuote, type AskRequest, type DocumentPage, type Exchange,
} from "@/lib/picks/ask-types";
import type { WordResult } from "@/lib/picks/find-words";
import { extractErrorMessage, fetcher } from "@/lib/swr-fetcher";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const STARTERS = [
  "Who are its biggest customers, and how much does it depend on them?",
  "What does management expect for next year?",
  "How much debt does it have, and what does it cost?",
  "What are the main risks it names?",
];
const WITHOUT_ANSWER: Partial<Record<AskPart["status"], string>> = {
  none: "Not found in its documents.",
  quotes: "The wording could not be proved, so here are the printed lines only.",
  failed: "This could not be answered just now. It does not mean there is nothing.",
};
interface Opened { symbol: string; quote: AskQuote }
/** `symbol` null looks in every company. */
interface Finding { words: string; symbol: string | null }

function PageDialog({ runId, opened, onClose }: { runId: string; opened: Opened | null; onClose: () => void }) {
  const { data, error } = useSWR<DocumentPage>(
    opened && `/api/picks/run/${encodeURIComponent(runId)}/${encodeURIComponent(opened.symbol)}/pages/${encodeURIComponent(opened.quote.pageId)}`,
    fetcher,
    { revalidateOnFocus: false, shouldRetryOnError: false }
  );
  const parts = data && opened ? markQuote(data.text, opened.quote.text) : null;
  return (
    <Dialog open={opened !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] grid-rows-[auto_minmax(0,1fr)] sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="pr-8">{opened && `${opened.symbol}: ${sourceLabel(opened.quote)}`}</DialogTitle>
          <DialogDescription>The text as read from the file. Tables and columns may look different from the PDF.</DialogDescription>
        </DialogHeader>
        <div className="overflow-y-auto rounded-md border bg-muted/30 p-3 text-xs leading-relaxed break-words whitespace-pre-wrap" tabIndex={0}>
          {error ? extractErrorMessage(error, "The page could not be loaded.")
            : !data ? <Skeleton className="h-40 w-full" />
            : parts ? (
              <>
                {parts[0]}
                <mark ref={(node) => node?.scrollIntoView({ block: "center" })} className="rounded-sm bg-amber-300/40 text-foreground">{parts[1]}</mark>
                {parts[2]}
              </>
            ) : data.text}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Every place the exact words stand. Free. */
function WordResults({ runId, finding, onOpen, onClose }: { runId: string; finding: Finding; onOpen: (opened: Opened) => void; onClose: () => void }) {
  const query = new URLSearchParams({ words: finding.words, ...(finding.symbol && { symbol: finding.symbol }) });
  const { data, error } = useSWR<WordResult[]>(`/api/picks/run/${encodeURIComponent(runId)}/search?${query}`, fetcher, { revalidateOnFocus: false, shouldRetryOnError: false });
  return (
    <section aria-label={`Exact words: ${finding.words}`} className="space-y-3 rounded-md border p-3">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-sm font-semibold break-words">Exact words: “{finding.words}”</h3>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Close the exact search" onClick={onClose}><XIcon /></Button>
      </div>
      <div role="status" className="space-y-3">
        {error ? <p className="text-sm text-destructive">{extractErrorMessage(error, "The search did not work. Try again.")}</p>
          : !data ? <Skeleton className="h-20 w-full" />
          : data.map((company) => (
            <div key={company.symbol} className="space-y-1.5">
              <p className="text-xs">
                <span className="font-mono font-semibold">{company.symbol}</span>{" "}
                <span className="text-muted-foreground">
                  {company.total === 0 ? "These words are not in its documents. Try fewer words, or another way to say it."
                    : `${company.total} ${company.total === 1 ? "place" : "places"} on ${company.pages} ${company.pages === 1 ? "page" : "pages"}${company.total > company.hits.length ? `, the first ${company.hits.length} shown` : ""}`}
                </span>
              </p>
              {company.hits.length > 0 && (
                <ul className="max-h-72 divide-y overflow-y-auto rounded-md border text-xs" tabIndex={0} aria-label={`Places in ${company.name}`}>
                  {company.hits.map((hit, i) => (
                    <li key={i}>
                      <button type="button" className="w-full space-y-0.5 px-3 py-2 text-left hover:bg-muted" onClick={() => onOpen({ symbol: company.symbol, quote: { ...hit, text: hit.before + hit.match + hit.after } })}>
                        <span className="block font-medium">{sourceLabel(hit)}</span>
                        <span className="block break-words text-muted-foreground">…{hit.before}<mark className="rounded-sm bg-amber-300/40 text-foreground">{hit.match}</mark>{hit.after}…</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
      </div>
    </section>
  );
}

function PartView({ part, titled, onOpen, onFind }: { part: AskPart; titled: boolean; onOpen: (quote: AskQuote) => void; onFind: (words: string) => void }) {
  return (
    <div className="space-y-2">
      {titled && <p className="text-xs font-medium text-muted-foreground">{part.question}</p>}
      <p className={cn("text-sm break-words", !part.answer && "text-muted-foreground")}>{part.answer || WITHOUT_ANSWER[part.status]}</p>
      {part.missing && <p className="text-xs text-muted-foreground">Not found: {part.missing}</p>}
      {part.quotes.length > 0 && (
        <div className="space-y-1.5">
          {part.status === "none" && <p className="text-xs text-muted-foreground">Closest lines, which may be about something else:</p>}
          <ul className="space-y-1.5">
            {part.quotes.map((quote, i) => (
              <li key={i} className="border-l-2 pl-3 text-xs">
                <p className="break-words text-muted-foreground">“{quote.text}”</p>
                <button type="button" onClick={() => onOpen(quote)} className="mt-0.5 inline-flex items-center gap-1 text-left font-medium underline-offset-2 hover:underline">
                  <FileTextIcon className="size-3 shrink-0" aria-hidden="true" />
                  {sourceLabel(quote)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {part.status !== "answered" && part.words.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          Look for the exact words, free:
          {part.words.map((words) => (
            <button key={words} type="button" onClick={() => onFind(words)} className="rounded-full border px-2.5 py-0.5 hover:bg-muted hover:text-foreground">{words}</button>
          ))}
        </div>
      )}
      {part.notes.map((note) => <p key={note} className="text-xs text-muted-foreground">{note}</p>)}
    </div>
  );
}

function ExchangeView({ exchange, onOpen, onFind }: { exchange: Exchange; onOpen: (opened: Opened) => void; onFind: (finding: Finding) => void }) {
  const { question, reply } = exchange;
  return (
    <li className="space-y-3 py-4 first:pt-0">
      <p className="text-sm font-semibold break-words">{question}</p>
      {reply.message && <p className="text-sm text-muted-foreground">{reply.message}</p>}
      {reply.companies.length > 0 && (
        <div className={cn("grid gap-3", reply.companies.length > 1 && "md:grid-cols-2")}>
          {reply.companies.map((company) => (
            <section key={company.symbol} aria-label={company.name} className="min-w-0 space-y-3 rounded-md border p-3">
              <h3 className="text-xs"><span className="font-mono font-semibold">{company.symbol}</span> <span className="text-muted-foreground">{company.name}</span></h3>
              {company.parts.map((part, i) => (
                <PartView key={i} part={part} titled={company.parts.length > 1} onOpen={(quote) => onOpen({ symbol: company.symbol, quote })} onFind={(words) => onFind({ words, symbol: company.symbol })} />
              ))}
            </section>
          ))}
        </div>
      )}
      {reply.leftOut.length > 0 && <p className="text-xs text-muted-foreground">Too much for one question, so not looked up: {reply.leftOut.join(" ")}</p>}
    </li>
  );
}

/** Questions to the documents of a finished run. `symbol` sets it to one company. Hidden when no pages were saved. */
export function AskDocuments({ runId, symbol }: { runId: string; symbol?: string }) {
  const url = `/api/picks/run/${encodeURIComponent(runId)}/ask`;
  const { data } = useSWR<AskAccess>(url, fetcher, { revalidateOnFocus: false, shouldRetryOnError: false });
  const companies = (data?.companies ?? []).filter((c) => !symbol || c.symbol === symbol);
  if (!data || !companies.length) return null;
  return <Chat runId={runId} url={url} companies={companies} enabled={data.enabled} only={symbol} />;
}

function Chat({ runId, url, companies, enabled, only }: { runId: string; url: string; companies: AskAccess["companies"]; enabled: boolean; only?: string }) {
  // Shown only after the first load in the browser, so reading its storage here cannot differ from the server's page.
  const [exchanges, setExchanges] = useState(() => loadExchanges(runId));
  const [chosen, setChosen] = useState<string | null>(only ?? null);
  const [draft, setDraft] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [finding, setFinding] = useState<Finding | null>(null);

  const shown = only
    ? exchanges.flatMap((e) => {
        const mine = e.reply.companies.filter((c) => c.symbol === only);
        return mine.length || e.reply.message ? [{ ...e, reply: { ...e.reply, companies: mine } }] : [];
      })
    : exchanges;
  const asked = companies.filter((c) => !chosen || c.symbol === chosen);
  const keep = (next: Exchange[]) => { setExchanges(next); saveExchanges(runId, next); };

  async function send(question: string) {
    if (!question || asking) return;
    setAsking(question);
    setError(null);
    try {
      const body: AskRequest = { question, companies: asked.map((c) => c.symbol), history: history(shown) };
      const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const answer: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error((answer as { error?: string } | null)?.error);
      const reply = AskReply.parse(answer);
      keep([...loadExchanges(runId), { id: crypto.randomUUID(), question, reply }]);
      setDraft("");
    } catch (problem) {
      setDraft(question);
      setError(problem instanceof Error && problem.name === "Error" && problem.message ? problem.message : "The question could not be sent. Try again.");
    } finally {
      setAsking(null);
    }
  }

  const find = () => { if (draft.trim()) setFinding({ words: draft.trim(), symbol: chosen }); };
  const submit = (event: FormEvent) => { event.preventDefault(); if (enabled) void send(draft.trim()); else find(); };

  return (
    <section id="ask" aria-labelledby="ask-heading" className="scroll-mt-20 space-y-4 rounded-lg border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h2 id="ask-heading" className="text-base font-semibold">Ask the documents</h2>
          <p className="text-xs text-muted-foreground">
            Answers come only from the files you added, with the lines they stand on. It can miss things, so “not found” does not prove it is not there.
          </p>
        </div>
        {!only && exchanges.length > 0 && <Button variant="ghost" size="sm" disabled={asking !== null} onClick={() => keep([])}>Clear chat</Button>}
      </div>

      {shown.length > 0 && <ol className="divide-y">{shown.map((e) => <ExchangeView key={e.id} exchange={e} onOpen={setOpened} onFind={setFinding} />)}</ol>}

      <div role="status" className={cn(asking && "flex items-center gap-2 text-sm text-muted-foreground")}>
        {asking && (
          <>
            <Loader2Icon className="size-4 shrink-0 animate-spin" aria-hidden="true" />
            <span className="min-w-0 break-words">Searching the documents of {asked.map((c) => c.symbol).join(", ")}: {asking}</span>
          </>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {finding && <WordResults runId={runId} finding={finding} onOpen={setOpened} onClose={() => setFinding(null)} />}

      <div className="space-y-3">
          {companies.length > 1 && (
            <div role="group" aria-label="Whose documents to ask" className="flex flex-wrap gap-1.5">
              {[{ symbol: null, name: "Every company" }, ...companies].map((c) => (
                <Button key={c.symbol ?? "all"} type="button" size="sm" variant={chosen === c.symbol ? "default" : "outline"} aria-pressed={chosen === c.symbol} title={c.name} onClick={() => setChosen(c.symbol)}>
                  {c.symbol ?? "All"}
                </Button>
              ))}
            </div>
          )}
          {enabled && shown.length === 0 && !asking && (
            <div className="flex flex-wrap gap-1.5">
              {STARTERS.map((starter) => (
                <button key={starter} type="button" onClick={() => void send(starter)} className="rounded-full border px-3 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
                  {starter}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={submit} className="flex flex-wrap gap-2">
            <input
              value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={MAX_QUESTION} disabled={asking !== null}
              aria-label="Your question or the exact words" placeholder={enabled ? "Ask a question, or type exact words to find" : "Type exact words to find"}
              className="h-9 min-w-0 flex-1 basis-60 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            />
            {enabled && <Button type="submit" className="h-9" disabled={asking !== null || !draft.trim()}><SendIcon />Ask</Button>}
            <Button type={enabled ? "button" : "submit"} variant="outline" className="h-9" disabled={!draft.trim()} onClick={enabled ? find : undefined}><SearchIcon />Find exact words</Button>
          </form>
          <p className="text-xs text-muted-foreground">
            {enabled ? "Each question spends a little AI credit. Finding exact words is free. The chat is kept in this browser only."
              : "Finding exact words is free. Asking questions is switched off: set PICKS_RUN_ENABLED=true in .env and restart the app."}
          </p>
        </div>

      <PageDialog runId={runId} opened={opened} onClose={() => setOpened(null)} />
    </section>
  );
}
