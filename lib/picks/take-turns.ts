/** Runs at most `limit` pieces of work at once; the rest wait in order. The line is kept on globalThis by name, so
 * a dev-server reload does not forget what is running. */
const lines = ((globalThis as unknown as { pickTurns?: Map<string, { running: number; waiting: (() => void)[] }> }).pickTurns ??= new Map());

export function takeTurns(name: string, limit: number) {
  const line = lines.get(name) ?? { running: 0, waiting: [] };
  lines.set(name, line);
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (line.running < limit) line.running++;
    else await new Promise<void>((go) => line.waiting.push(go)); // whoever finishes hands over its place
    try {
      return await work();
    } finally {
      const next = line.waiting.shift();
      if (next) next();
      else line.running--;
    }
  };
}
