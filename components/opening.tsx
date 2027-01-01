"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Loader2Icon } from "lucide-react";

const EVENT = "nebulion:opening";

/** For places that open a page with `router.push`; links are noticed by themselves. */
export const opening = (path: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: path }));

/** Shows that a click was heard until the next page is here: menus close at once, and a page can take seconds. */
export function Opening() {
  const pathname = usePathname();
  const [from, setFrom] = useState<string | null>(null);
  if (from !== null && from !== pathname) setFrom(null); // arrived

  useEffect(() => {
    const start = (path: string) => path !== window.location.pathname && setFrom(window.location.pathname);
    const clicked = (e: MouseEvent) => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download") || link.origin !== window.location.origin || link.pathname.startsWith("/api/")) return;
      start(link.pathname);
    };
    const told = (e: Event) => start((e as CustomEvent<string>).detail);
    document.addEventListener("click", clicked, true);
    window.addEventListener(EVENT, told);
    return () => {
      document.removeEventListener("click", clicked, true);
      window.removeEventListener(EVENT, told);
    };
  }, []);

  useEffect(() => {
    if (from === null) return;
    const giveUp = setTimeout(() => setFrom(null), 60_000);
    return () => clearTimeout(giveUp);
  }, [from]);

  if (from === null || from !== pathname) return null;
  return (
    <div role="status" className="opening pointer-events-none fixed inset-x-0 top-0 z-60 print:hidden">
      <div className="h-0.5 overflow-hidden bg-primary/20">
        <div className="run-comet h-full w-2/5 bg-primary" />
      </div>
      <p className="mx-auto mt-18 flex w-fit items-center gap-2 rounded-full border border-border bg-popover px-3 py-1.5 text-sm text-popover-foreground shadow-md">
        <Loader2Icon className="size-4 animate-spin" aria-hidden />
        Opening the page…
      </p>
    </div>
  );
}
