"use client";

/** The user's companies. There are no accounts, so the list lives in this browser. */
import { useSyncExternalStore } from "react";
import { MAX_COMPANIES, isSymbol, portfolioSymbol } from "./symbols";

const KEY = "nebulion:portfolio";

export interface PortfolioCompany {
  symbol: string;
  name: string;
}

const EMPTY: PortfolioCompany[] = [];
const listeners = new Set<() => void>();
let cache: { raw: string | null; list: PortfolioCompany[] } = { raw: null, list: EMPTY };

function read(): PortfolioCompany[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw !== cache.raw) {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(parsed) ? parsed.filter((c): c is PortfolioCompany => isSymbol(c?.symbol) && typeof c.name === "string") : [];
      cache = { raw, list: list.slice(0, MAX_COMPANIES) };
    }
    return cache.list;
  } catch {
    return cache.list;
  }
}

function write(list: PortfolioCompany[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    cache = { raw: cache.raw, list }; // Storage is off: the list still works until the page is closed.
  }
  listeners.forEach((l) => l());
}

export function addCompany(symbol: string, name: string) {
  const clean = portfolioSymbol(symbol);
  const list = read();
  if (!isSymbol(clean) || list.length >= MAX_COMPANIES || list.some((c) => c.symbol === clean)) return;
  write([...list, { symbol: clean, name }]);
}

export const removeCompany = (symbol: string) => write(read().filter((c) => c.symbol !== symbol));

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Null until the browser's list can be read, so the page does not flash "empty". */
export const usePortfolio = (): PortfolioCompany[] | null => useSyncExternalStore<PortfolioCompany[] | null>(subscribe, read, () => null);
