/** Exact words in the pages of a run: every match, no ranking and no AI. */

export interface WordHit { pageId: string; title: string; kind: string; before: string; match: string; after: string }
export interface WordResult { symbol: string; name: string; total: number; pages: number; hits: WordHit[] }

/** For each company; the total says how many there are in all. */
export const MOST_HITS = 40;
const AROUND = 110;

/** The words in this order, whatever stands between them: a PDF breaks lines and draws dashes its own way. Null without a word. */
export function wordsPattern(words: string): RegExp | null {
  const parts = words.match(/[\p{L}\p{N}]+/gu);
  return parts && new RegExp(`(?<![\\p{L}\\p{N}])${parts.join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])`, "giu");
}

const flat = (text: string) => text.replace(/\s+/g, " ");

export function findWords(pages: { id: string; title: string; kind: string; text: string }[], words: string): Omit<WordResult, "symbol" | "name"> {
  const pattern = wordsPattern(words);
  const hits: WordHit[] = [];
  let total = 0;
  const on = new Set<string>();
  for (const page of pattern ? pages : []) {
    for (const found of page.text.matchAll(pattern!)) {
      total += 1;
      on.add(page.id);
      if (hits.length >= MOST_HITS) continue;
      const end = found.index + found[0].length;
      hits.push({
        pageId: page.id, title: page.title, kind: page.kind,
        before: flat(page.text.slice(Math.max(0, found.index - AROUND), found.index)), match: flat(found[0]), after: flat(page.text.slice(end, end + AROUND)),
      });
    }
  }
  return { total, pages: on.size, hits };
}
