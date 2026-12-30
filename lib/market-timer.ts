/** Keeps the saved market fresh while the server runs: asks every minute whether anything is due. Server only. */
const FIRST_LOOK_MS = 20 * 1000;
const EVERY_MS = 60 * 1000;

export function startMarketTimer(): void {
  const once = globalThis as unknown as { marketTimer?: true };
  if (once.marketTimer) return;
  once.marketTimer = true;
  const look = async () => {
    // Loaded here so that starting the server does not wait for it.
    const { refreshIfDue } = await import("./screener-universe");
    await refreshIfDue();
    setTimeout(look, EVERY_MS).unref();
  };
  setTimeout(look, FIRST_LOOK_MS).unref();
}
